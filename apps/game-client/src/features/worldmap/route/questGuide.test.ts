// apps/game-client/src/features/worldmap/route/questGuide.test.ts
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { WorldMapApi } from '../api';
import { createDestinationStore, type DestinationStore } from './destination';
import { createQuestGuide, type QuestGuide } from './questGuide';
import { DEFAULT_ROUTE_SETTINGS } from './routeSettings';

const index = {
  areas: [
    { id: 'a-algoron', name: 'Algoron', continentId: 'c', rooms: 3 },
    { id: 'a-hall', name: 'The Hall for the Lost', continentId: 'c', rooms: 1 },
    { id: 'a-empty', name: 'Nowhere', continentId: 'c', rooms: 0 },
  ],
};
const loaded = (id: string, rooms: { id: string; title: string }[]) => ({
  id,
  name: index.areas.find((a) => a.id === id)!.name,
  map: { continents: [{ areas: [{ subzones: [{ rooms }] }] }] },
});
const AREAS: Record<string, ReturnType<typeof loaded>> = {
  'a-algoron': loaded('a-algoron', [
    { id: 'r1', title: 'A Hallway' },
    { id: 'r2', title: 'a hallway' },
    { id: 'r3', title: 'The Bank' },
  ]),
  'a-hall': loaded('a-hall', [{ id: 'h1', title: 'A Crypt' }]),
  'a-empty': loaded('a-empty', []),
};

let guideOn: boolean;
let destination: DestinationStore;
let shown: number;
let echoed: string[];
let guide: QuestGuide;
let release: () => void;
let api: { checkFresh: jest.Mock; getIndex: jest.Mock; getArea: jest.Mock };

const line = (area: string, room: string, who = 'The Royal Taskmaster of Verminasia'): string =>
  `${who} says 'Look in the general vicinity of ${area} for ${room}!'\r\n`;
const heard = async (text: string, extra: object = {}): Promise<void> => {
  DispatchEvent('shatteredarchive:raw-data', { text, ...extra });
  await guide.whenSettled();
};

beforeEach(() => {
  guideOn = true;
  shown = 0;
  echoed = [];
  destination = createDestinationStore();
  api = {
    checkFresh: jest.fn(async () => undefined),
    getIndex: jest.fn(async () => ({ ok: true, value: index })),
    getArea: jest.fn(async (id: string) => ({ ok: true, value: AREAS[id] })),
  };
  guide = createQuestGuide({
    api: () => api as unknown as WorldMapApi,
    settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideQuests: guideOn }) }),
    destination: () => destination,
    show: () => void (shown += 1),
    echo: (text) => void echoed.push(text),
  });
  release = guide.bind();
});
afterEach(() => release());

describe('guiding to a quest', () => {
  it('makes every room of the title in the area the destination and shows the route window, sending nothing', async () => {
    const sent = jest.fn();
    const off = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::sent' });
    await heard(line('algoron', 'A Hallway'));
    expect(destination.get()).toEqual({
      roomIds: ['r1', 'r2'],
      areaId: 'a-algoron',
      label: 'A Hallway (Algoron)',
      source: 'quest',
    });
    expect(shown).toBe(1);
    expect(echoed).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
    off();
  });

  it('reads a line that arrives in pieces, once it is whole', async () => {
    const whole = line('Algoron', 'The Bank');
    await heard(whole.slice(0, 30));
    expect(destination.get()).toBeNull();
    await heard(whole.slice(30));
    expect(destination.get()?.roomIds).toEqual(['r3']);
  });

  it('picks the reading whose area is on the map', async () => {
    await heard(line('the Hall for the Lost', 'A Crypt'));
    expect(destination.get()?.roomIds).toEqual(['h1']);
  });

  it.each([
    ['The Coven', 'Coven, The'],
    ['A Blazing Aurora', 'Blazing Aurora, A'],
    ['The Roving Gypsies', 'Roving Gypsies'],
    ['Old Ofcol', 'The Old Ofcol'],
  ])('finds the area the quest master calls "%s" when the map calls it "%s"', async (said, mapped) => {
    api.getIndex.mockResolvedValue({ ok: true, value: { areas: [{ id: 'a-x', name: mapped }] } });
    api.getArea.mockResolvedValue({
      ok: true,
      value: {
        id: 'a-x',
        name: mapped,
        map: { continents: [{ areas: [{ subzones: [{ rooms: [{ id: 'x1', title: 'A Room' }] }] }] }] },
      },
    });
    await heard(line(said, 'A Room'));
    expect(destination.get()).toMatchObject({ roomIds: ['x1'], label: `A Room (${mapped})` });
  });

  it('does nothing with the option off, or for a line a script wrote', async () => {
    guideOn = false;
    await heard(line('Algoron', 'The Bank'));
    guideOn = true;
    await heard(line('Algoron', 'The Bank'), { fromUserScript: true });
    await heard('The wind blows.\r\n');
    await heard(undefined as unknown as string);
    expect(destination.get()).toBeNull();
    expect(api.getIndex).not.toHaveBeenCalled();
    expect(shown).toBe(0);
  });

  it('sets nothing for an area the map does not have, and says so', async () => {
    await heard(line('Atlantis', 'A Hallway'));
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);
    expect(echoed).toEqual(['The quest area "Atlantis" is not on the map, so no route was set.']);
  });

  it('leads to the area when it has no room of that title, saying so', async () => {
    await heard(line('Algoron', 'A Hidden Vault'));
    expect(destination.get()).toEqual({
      roomIds: ['r1', 'r2', 'r3'],
      areaId: 'a-algoron',
      label: 'Algoron',
      source: 'quest',
    });
    expect(echoed).toEqual(['No room called "A Hidden Vault" on the map: showing the way to Algoron.']);
    expect(shown).toBe(1);
  });

  it('sets nothing for an area with no rooms at all', async () => {
    await heard(line('Nowhere', 'A Hidden Vault'));
    expect(destination.get()).toBeNull();
    expect(echoed).toEqual(['The map has no rooms for "Nowhere", so no route was set.']);
  });

  it.each<[string, () => void]>([
    ['the list of areas', () => api.getIndex.mockResolvedValue({ ok: false, error: { kind: 'offline' } })],
    ['the area', () => api.getArea.mockResolvedValue({ ok: false, error: { kind: 'offline' } })],
    ['anything at all', () => api.checkFresh.mockRejectedValue(new Error('boom'))],
  ])('says so when %s cannot be read', async (_, breakIt) => {
    breakIt();
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()).toBeNull();
    expect(echoed).toEqual(['The map could not be read, so no quest route was set.']);
  });

  it.each(['getIndex', 'getArea'] as const)(
    'keeps only the newest quest line when %s is still being read',
    async (slow) => {
      let answer: () => void = () => undefined;
      const real = api[slow].getMockImplementation() as (id: string) => Promise<unknown>;
      api[slow].mockImplementationOnce((id: string) => new Promise((resolve) => (answer = () => resolve(real(id)))));
      DispatchEvent('shatteredarchive:raw-data', { text: line('Algoron', 'The Bank') });
      await Promise.resolve();
      await Promise.resolve();
      const first = guide.whenSettled();
      await heard(line('The Hall for the Lost', 'A Crypt'));
      answer();
      await first;
      expect(destination.get()?.roomIds).toEqual(['h1']);
      expect(shown).toBe(1);
      expect(echoed).toEqual([]);
    },
  );

  it('drops a half line and a lookup when the connection drops, and stays quiet about it', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    // the lookup is still being read when the connection goes
    api.checkFresh.mockImplementationOnce(
      (signal: AbortSignal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    );
    DispatchEvent('shatteredarchive:raw-data', { text: line('Algoron', 'The Bank') });
    DispatchEvent('shatteredarchive:raw-data', { text: 'The Royal Taskmaster of Verminasia says ' });
    DispatchEvent('game:remote-server:close', {});
    await guide.whenSettled();
    await heard("'Look in the general vicinity of Algoron for The Bank!'\r\n");
    expect(destination.get()).toBeNull();
    expect(echoed).toEqual([]);
    stopGate();
  });

  it('stops listening when released, and writes to the terminal by default', async () => {
    release();
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()).toBeNull();

    const written: string[] = [];
    const off = ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => written.push(p.rawText), {
      key: 'test::write',
    });
    guide = createQuestGuide({
      api: () => api as unknown as WorldMapApi,
      settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideQuests: true }) }),
      destination: () => destination,
      show: () => undefined,
    });
    release = guide.bind();
    await heard(line('Atlantis', 'A Hallway'));
    expect(written.join('')).toContain('[route]');
    expect(written.join('')).toContain('"Atlantis" is not on the map');
    off();
  });
});
