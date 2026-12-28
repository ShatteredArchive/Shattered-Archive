// apps/game-client/src/features/worldmap/route/questGuide.test.ts
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { RouteEdge, RouteGraph } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapApi } from '../api';
import { createDestinationStore, type DestinationStore } from './destination';
import { createQuestGuide, type QuestGuide } from './questGuide';
import type { TaskMasterSources } from './questMaster';
import { DEFAULT_ROUTE_SETTINGS } from './routeSettings';

const index = {
  areas: [
    { id: 'a-algoron', name: 'Algoron', continentId: 'c', rooms: 3 },
    { id: 'a-hall', name: 'The Hall for the Lost', continentId: 'c', rooms: 1 },
    { id: 'a-empty', name: 'Nowhere', continentId: 'c', rooms: 0 },
    { id: 'a-verm', name: 'Verminasia', continentId: 'c', rooms: 4 },
    { id: 'a-forest', name: 'The Venerable Forest', continentId: 'c', rooms: 3 },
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
  'a-forest': loaded('a-forest', [
    { id: 'f1', title: 'An Ice Crystal Cavern' },
    { id: 'f2', title: 'An Ice Crystal Cavern' },
    { id: 'f3', title: 'Icey Passage' },
  ]),
  'a-verm': loaded('a-verm', [
    { id: 'v1', title: 'Room of Holy Ceremony' },
    { id: 'v2', title: 'Lost in the Woods' },
    { id: 'v3', title: 'The Woods' },
    { id: 'v4', title: 'The Hills' },
  ]),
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

describe('walking to a named room (routeToPlace)', () => {
  it('shows the room as the destination and answers true', async () => {
    await expect(guide.routeToPlace('verminasia', 'The Woods')).resolves.toBe(true);
    expect(destination.get()).toMatchObject({ roomIds: ['v3'], source: 'quest', label: 'The Woods (Verminasia)' });
  });

  it('does not take a room whose title only contains the one asked for', async () => {
    await expect(guide.routeToPlace('verminasia', 'Woods')).resolves.toBe(false);
    expect(destination.get()).toBeNull();
  });

  it('answers false and clears a destination when the area has no room of that title', async () => {
    await expect(guide.routeToPlace('algoron', 'The Attic')).resolves.toBe(false);
    expect(destination.get()).toBeNull();
  });

  it('answers false and says so when the area is not on the map', async () => {
    await expect(guide.routeToPlace('atlantis', 'The Woods')).resolves.toBe(false);
    expect(echoed.join('\n')).toContain('"atlantis" is not on the map');
    expect(destination.get()).toBeNull();
  });

  it('answers false and says so when the map cannot be read', async () => {
    api.getIndex.mockResolvedValue({ ok: false });
    await expect(guide.routeToPlace('verminasia', 'The Woods')).resolves.toBe(false);
    expect(echoed.join('\n')).toContain('could not be read');
  });

  it('finds the room whatever the case of the title and of the area it was asked with', async () => {
    await expect(guide.routeToPlace('VERMINASIA', 'room of holy ceremony')).resolves.toBe(true);
    expect(destination.get()).toMatchObject({ roomIds: ['v1'], source: 'quest' });
  });

  it('sends nothing to the game: it only sets the destination', async () => {
    const sent = jest.fn();
    const off = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::place-sent' });
    await guide.routeToPlace('verminasia', 'The Hills');
    expect(sent).not.toHaveBeenCalled();
    off();
  });

  it('answers false and says so when reading the map throws', async () => {
    api.getIndex.mockRejectedValue(new Error('offline'));
    await expect(guide.routeToPlace('verminasia', 'The Woods')).resolves.toBe(false);
    expect(echoed.join('\n')).toContain('no route was set');
  });

  it('replaces the destination the guide had set before', async () => {
    await heard(line('algoron', 'The Bank'));
    expect(destination.get()?.roomIds).toEqual(['r3']);
    await expect(guide.routeToPlace('verminasia', 'The Hills')).resolves.toBe(true);
    expect(destination.get()?.roomIds).toEqual(['v4']);
  });

  it('answers false when a newer request replaced this one', async () => {
    const first = guide.routeToPlace('verminasia', 'The Woods');
    const second = guide.routeToPlace('verminasia', 'The Hills');
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(true);
    expect(destination.get()?.roomIds).toEqual(['v4']);
  });
});

describe('ending the quest route', () => {
  const stolen = (item: string): string =>
    `The Royal Taskmaster of Verminasia says 'Vile thieves have stolen ${item} from the royal treasury!'\r\n`;

  it('clears a quest destination when the quest item is picked up, and sends nothing', async () => {
    const sent = jest.fn();
    const off = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::sent-end' });
    await heard(line('Algoron', 'A Hallway'));
    expect(destination.get()?.source).toBe('quest');
    await heard('You get the Crown Jewels.\r\n');
    expect(destination.get()).toBeNull();
    expect(sent).not.toHaveBeenCalled();
    off();
  });

  it('learns an item it does not know from the quest master, and clears when that is picked up', async () => {
    await heard(stolen('a Jade idol'));
    await heard(line('Algoron', 'A Hallway'));
    await heard('You get a rusty dagger.\r\n');
    expect(destination.get()?.source).toBe('quest');
    await heard('You get a Jade idol.\r\n');
    expect(destination.get()).toBeNull();
  });

  it('clears a quest destination when the item is handed in, or the quest master congratulates', async () => {
    await heard(line('Algoron', 'A Hallway'));
    await heard('You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n');
    expect(destination.get()).toBeNull();
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()?.source).toBe('quest');
    await heard("The Royal Taskmaster of Verminasia says 'Congratulations on completing the quest!'\r\n");
    expect(destination.get()).toBeNull();
  });

  it('leaves a destination the player chose alone, and clears a quest one even with guidance off', async () => {
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard('You get the Crown Jewels.\r\n');
    expect(destination.get()?.source).toBe('map');

    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'quest' });
    guideOn = false;
    await heard('You get the Crown Jewels.\r\n');
    expect(destination.get()).toBeNull();
  });

  it('drops a lookup still in flight when the item is picked up, so a late answer sets nothing', async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.getIndex.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    DispatchEvent('shatteredarchive:raw-data', { text: line('Algoron', 'A Hallway') });
    DispatchEvent('shatteredarchive:raw-data', { text: 'You get the Crown Jewels.\r\n' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish({ ok: true, value: index });
    await guide.whenSettled();
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);
  });

  it('forgets the item when the connection drops, so the next quest starts clean', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    await heard(stolen('a Jade idol'));
    DispatchEvent('game:remote-server:close', {});
    await heard(line('Algoron', 'A Hallway'));
    await heard('You get a Jade idol.\r\n');
    expect(destination.get()?.source).toBe('quest');
    stopGate();
  });
});

describe('a quest given up or given', () => {
  const stolen = (item: string): string =>
    `The Royal Taskmaster of Verminasia says 'Vile thieves have stolen ${item} from the royal treasury!'\r\n`;

  it('clears the route of a quest given up with pq clear, with guidance off too, and forgets its item', async () => {
    await heard(stolen('a Jade idol') + line('Algoron', 'A Hallway'));
    expect(destination.get()?.source).toBe('quest');
    await heard('Quest cleared.\r\n');
    expect(destination.get()).toBeNull();

    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'quest' });
    guideOn = false;
    await heard('Quest cleared.\r\n');
    expect(destination.get()).toBeNull();

    // the cleared quest's item is no longer the one to wait for
    guideOn = true;
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'quest' });
    await heard('You get a Jade idol.\r\n');
    expect(destination.get()?.source).toBe('quest');
  });

  it('clears the way back to a task master too, and leaves a destination the player chose', async () => {
    destination.set({ roomIds: ['m3'], label: 'Quest master', source: 'quest-master' });
    await heard('Quest cleared.\r\n');
    expect(destination.get()).toBeNull();
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard('Quest cleared.\r\n');
    expect(destination.get()?.source).toBe('map');
  });

  it('ends the route of the last quest when the quest master gives an Elite one that names no place', async () => {
    await heard(line('Algoron', 'A Hallway'));
    expect(destination.get()?.source).toBe('quest');
    await heard('Quest cleared.\r\n');
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()?.source).toBe('quest');
    // no clear: the next quest is simply given, and names no place
    await heard(stolen('a valuable painting') + 'Elite Find - 200 to 300 QP, plus any daily bonus.\r\n');
    expect(destination.get()).toBeNull();
  });

  it('ends the way back of a finished quest at the next quest, with guidance off, and leaves a chosen destination', async () => {
    destination.set({ roomIds: ['m3'], label: 'Quest master', source: 'quest-master' });
    guideOn = false;
    await heard(stolen('a valuable painting'));
    expect(destination.get()).toBeNull();
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard(stolen('the crown jewels'));
    expect(destination.get()?.source).toBe('map');
  });

  it('a Normal quest is given in two lines: the new place replaces the old route', async () => {
    await heard(line('Algoron', 'A Hallway'));
    await heard(stolen('the crown jewels') + line('Algoron', 'The Bank'));
    expect(destination.get()).toMatchObject({ roomIds: ['r3'], source: 'quest' });
  });
});

describe('the way back to the quest master', () => {
  const exit = (dir: RouteEdge['dir'], to: string): RouteEdge => ({ to, dir, kind: 'exit' });
  /** rc -N-> m1 -N-> m2 -E-> m3 */
  const MAP: Record<string, RouteEdge[]> = {
    rc: [exit('N', 'm1')],
    m1: [exit('N', 'm2')],
    m2: [exit('E', 'm3')],
    m3: [],
  };
  const graph: RouteGraph = {
    expand: async (id) =>
      MAP[id] ? { ok: true, node: { id, areaId: 'a', edges: MAP[id] } } : { ok: false, reason: 'unmapped' },
  };
  const PICKUP = 'You get the Crown Jewels.\r\n';
  let sources: TaskMasterSources;
  let asked: jest.Mock;
  let sent: jest.Mock;
  let stopSent: () => void;

  const rebuild = (): void => {
    release();
    guide = createQuestGuide({
      api: () => api as unknown as WorldMapApi,
      settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideQuests: guideOn }) }),
      destination: () => destination,
      show: () => void (shown += 1),
      echo: (text) => void echoed.push(text),
      taskMasters: () => {
        asked();
        return sources;
      },
    });
    release = guide.bind();
  };

  beforeEach(() => {
    asked = jest.fn();
    sources = {
      path: () => ({ home: 'Wargar', directions: ['n', 'n', 'e'] }),
      recallRoomId: () => 'rc',
      givers: async () => ['g1'],
      graph: async () => graph,
    };
    sent = jest.fn();
    stopSent = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::sent-master' });
    rebuild();
  });
  afterEach(() => stopSent());

  it('sets one destination holding every known task master, shows the route window and sends nothing (E10, E7)', async () => {
    await heard(PICKUP);
    expect(destination.get()).toEqual({ roomIds: ['g1', 'm3'], label: 'Quest master', source: 'quest-master' });
    expect(shown).toBe(1);
    expect(echoed).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
  });

  it('sets nothing when the hand-in comes while the task masters are still being looked up', async () => {
    let finish: (value: string[]) => void = () => undefined;
    sources.givers = () => new Promise<string[]>((resolve) => (finish = resolve));
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    await new Promise((resolve) => setTimeout(resolve, 0));
    DispatchEvent('shatteredarchive:raw-data', {
      text: 'You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n',
    });
    finish(['g1']);
    await guide.whenSettled();
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);
    expect(echoed).toEqual([]);
  });

  it('says nothing about a lookup that failed after the quest had ended', async () => {
    let fail: (reason: Error) => void = () => undefined;
    sources.givers = () => new Promise<string[]>((_resolve, reject) => (fail = reject));
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    await new Promise((resolve) => setTimeout(resolve, 0));
    DispatchEvent('shatteredarchive:raw-data', { text: 'Quest cleared.\r\n' });
    fail(new Error('offline'));
    await guide.whenSettled();
    expect(echoed).toEqual([]);
    expect(destination.get()).toBeNull();
  });

  it('replaces the way to the quest item at the pickup', async () => {
    await heard(line('Algoron', 'A Hallway'));
    expect(destination.get()?.source).toBe('quest');
    await heard(PICKUP);
    expect(destination.get()?.source).toBe('quest-master');
  });

  it('uses the path room alone when no quest was given anywhere yet', async () => {
    sources.givers = async () => [];
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(['m3']);
  });

  it('uses the learned rooms alone when the plugin has no path (E4), or the path does not lead anywhere on the map (E2)', async () => {
    sources.path = () => null;
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(['g1']);
    destination.clear();
    sources.path = () => ({ home: 'Wargar', directions: ['w'] });
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(['g1']);
    expect(echoed).toEqual([]);
  });

  it('says how to get a room when none is known and the recall room is not: type recall once, and the path in words (E3)', async () => {
    sources.givers = async () => [];
    sources.recallRoomId = () => null;
    await heard(PICKUP);
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);
    expect(echoed).toHaveLength(1);
    expect(echoed[0]).toContain('Type recall once');
    expect(echoed[0]).toContain('n, n, e');
    expect(sent).not.toHaveBeenCalled();
  });

  it('says the path leads nowhere on the map when it was followed and nothing else is known', async () => {
    sources.givers = async () => [];
    sources.path = () => ({ home: 'Wargar', directions: ['w', 'w'] });
    await heard(PICKUP);
    expect(destination.get()).toBeNull();
    expect(echoed).toHaveLength(1);
    expect(echoed[0]).toContain('w, w');
    expect(echoed[0]).toContain('does not lead anywhere on the map');
  });

  it('says a room is learned from a quest when there is no path and no room (E3, E4)', async () => {
    sources.givers = async () => [];
    sources.path = () => null;
    await heard(PICKUP);
    expect(destination.get()).toBeNull();
    expect(echoed).toHaveLength(1);
    expect(echoed[0]).toContain('learns one when a quest master gives you a quest');
  });

  it('sets nothing with the option off, asking nothing, but still clears the way to the quest item (E8)', async () => {
    guideOn = false;
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'quest' });
    await heard(PICKUP);
    expect(destination.get()).toBeNull();
    expect(asked).not.toHaveBeenCalled();
    expect(echoed).toEqual([]);
  });

  it('leaves alone a destination the player chose', async () => {
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard(PICKUP);
    expect(destination.get()?.source).toBe('map');
    expect(shown).toBe(0);
  });

  it('does nothing when the app gave it no way to find the task masters', async () => {
    release();
    guide = createQuestGuide({
      api: () => api as unknown as WorldMapApi,
      settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideQuests: true }) }),
      destination: () => destination,
      show: () => void (shown += 1),
      echo: (text) => void echoed.push(text),
    });
    release = guide.bind();
    await heard(PICKUP);
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);
    expect(echoed).toEqual([]);
  });

  it('ends at the hand-in or the congratulation, and a new quest line replaces it (E11)', async () => {
    await heard(PICKUP);
    await heard('You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n');
    expect(destination.get()).toBeNull();
    await heard(PICKUP);
    await heard("The Royal Taskmaster of Verminasia says 'Congratulations on completing the quest!'\r\n");
    expect(destination.get()).toBeNull();
    await heard(PICKUP);
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()).toMatchObject({ source: 'quest', roomIds: ['r3'] });
  });

  it('drops the way back when a new quest line arrives with the option off', async () => {
    await heard(PICKUP);
    guideOn = false;
    await heard(line('Algoron', 'The Bank'));
    expect(destination.get()).toBeNull();
  });

  it('sets nothing when the hand-in, a new quest or the connection came before the answer (E11)', async () => {
    let finish: (rooms: readonly string[]) => void = () => undefined;
    sources.givers = () => new Promise((resolve) => (finish = resolve));
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    DispatchEvent('shatteredarchive:raw-data', {
      text: 'You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n',
    });
    finish(['g1']);
    await guide.whenSettled();
    expect(destination.get()).toBeNull();
    expect(shown).toBe(0);

    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    sources.givers = () => new Promise((resolve) => (finish = resolve));
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    DispatchEvent('game:remote-server:close', {});
    finish(['g1']);
    await guide.whenSettled();
    expect(destination.get()).toBeNull();
    stopGate();
  });

  it('says the map could not be read when the lookup fails, and stays quiet when it was dropped anyway', async () => {
    sources.givers = async () => {
      throw new Error('storage');
    };
    await heard(PICKUP);
    expect(echoed).toEqual(['The map could not be read, so no route to the quest master was set.']);

    echoed.length = 0;
    let fail: (reason: Error) => void = () => undefined;
    sources.givers = () => new Promise((_, reject) => (fail = reject));
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    DispatchEvent('shatteredarchive:raw-data', {
      text: 'You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n',
    });
    fail(new Error('storage'));
    await guide.whenSettled();
    expect(echoed).toEqual([]);
  });
});

describe('the game’s Return to line', () => {
  const RETURN = 'Return to The Royal Taskmaster of Verminasia in Room of Holy Ceremony (Verminasia).\r\n';
  const PICKUP = 'You get the Crown Jewels.\r\n';
  const stolen = (item: string): string =>
    `The Royal Taskmaster of Verminasia says 'Vile thieves have stolen ${item} from the royal treasury!'\r\n`;
  let remembered: jest.Mock;
  let asked: jest.Mock;

  beforeEach(() => {
    remembered = jest.fn();
    asked = jest.fn();
    release();
    guide = createQuestGuide({
      api: () => api as unknown as WorldMapApi,
      settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideQuests: guideOn }) }),
      destination: () => destination,
      show: () => void (shown += 1),
      echo: (text) => void echoed.push(text),
      rememberTaskMaster: remembered,
      taskMasters: () => {
        asked();
        return {
          path: () => null,
          recallRoomId: () => null,
          givers: async () => ['g1'],
          graph: async () => null,
        };
      },
    });
    release = guide.bind();
  });

  it('sends the way back to the task master the game named, alone, and keeps the room (E25)', async () => {
    await heard(RETURN);
    expect(remembered).toHaveBeenCalledTimes(1);
    expect(remembered).toHaveBeenCalledWith(['v1']);
    await heard(PICKUP);
    expect(destination.get()).toEqual({ roomIds: ['v1'], label: 'Quest master', source: 'quest-master' });
    expect(shown).toBe(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it('looks the room up once however many times pq info is typed (E28)', async () => {
    await heard(RETURN);
    await heard(RETURN);
    await heard(`${RETURN}${RETURN}`);
    expect(remembered).toHaveBeenCalledTimes(1);
    expect(api.getIndex).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the first reading of a title holding "in"', 'Return to The Warden in Lost in the Woods (Verminasia).', ['v2']],
    [
      'a later reading when the first is not on the map',
      'Return to The Warden in Hall in The Hills (Verminasia).',
      ['v4'],
    ],
  ])('finds %s (E25)', async (_name, text, ids) => {
    await heard(`${text}\r\n`);
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(ids);
    expect(remembered).toHaveBeenCalledWith(ids);
  });

  it.each([
    ['an area the map does not have', 'Return to The Warden in A Hall (Nowhere Land).'],
    ['a room the area does not have', 'Return to The Warden in A Cellar (Verminasia).'],
  ])('keeps nothing for %s and the other sources are used (E26)', async (_name, text) => {
    await heard(`${text}\r\n`);
    await heard(PICKUP);
    expect(remembered).not.toHaveBeenCalled();
    expect(asked).toHaveBeenCalled();
    expect(destination.get()?.roomIds).toEqual(['g1']);
    expect(echoed).toEqual([]);
  });

  it.each([
    ['the index cannot be read', () => api.getIndex.mockResolvedValueOnce({ ok: false })],
    ['the area cannot be read', () => api.getArea.mockResolvedValueOnce({ ok: false })],
    ['the map check fails', () => api.checkFresh.mockRejectedValueOnce(new Error('offline'))],
  ])('says nothing when %s, and asks the map again at the next pq info (E26)', async (_name, fail) => {
    fail();
    await heard(RETURN);
    expect(remembered).not.toHaveBeenCalled();
    expect(echoed).toEqual([]);
    await heard(RETURN);
    expect(remembered).toHaveBeenCalledWith(['v1']);
  });

  it.each([
    ['a new quest is given', () => stolen('a valuable painting')],
    ['the quest is given up', () => 'Quest cleared.\r\n'],
    ['the item is handed in', () => 'You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n'],
  ])('forgets the task master when %s, so the next quest does not return there (E27)', async (_name, text) => {
    await heard(RETURN);
    await heard(text());
    await heard(PICKUP);
    expect(asked).toHaveBeenCalled();
    expect(destination.get()?.roomIds).toEqual(['g1']);
  });

  it('forgets the task master when the connection drops (E27)', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    await heard(RETURN);
    DispatchEvent('game:remote-server:close', {});
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(['g1']);
    stopGate();
  });

  it('looks nothing up and keeps nothing with guidance off', async () => {
    guideOn = false;
    await heard(RETURN);
    expect(api.getIndex).not.toHaveBeenCalled();
    expect(remembered).not.toHaveBeenCalled();
  });

  it('leaves a destination the player chose alone at the pickup', async () => {
    await heard(RETURN);
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard(PICKUP);
    expect(destination.get()?.source).toBe('map');
    expect(shown).toBe(0);
  });

  it('waits for a lookup still under way when the item is picked up', async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.getIndex.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    DispatchEvent('shatteredarchive:raw-data', { text: RETURN });
    DispatchEvent('shatteredarchive:raw-data', { text: PICKUP });
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish({ ok: true, value: index });
    await guide.whenSettled();
    expect(destination.get()?.roomIds).toEqual(['v1']);
  });

  it('drops a lookup that the quest ending overtook, so a late answer keeps nothing', async () => {
    let finish: (value: unknown) => void = () => undefined;
    api.getIndex.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    DispatchEvent('shatteredarchive:raw-data', { text: RETURN });
    DispatchEvent('shatteredarchive:raw-data', { text: 'Quest cleared.\r\n' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    finish({ ok: true, value: index });
    await guide.whenSettled();
    expect(remembered).not.toHaveBeenCalled();
    await heard(PICKUP);
    expect(destination.get()?.roomIds).toEqual(['g1']);
  });
});

describe('the steps of an Elite quest', () => {
  const ESC = String.fromCharCode(27);
  const step = (npc: string, room: string, area: string): string => `Question the ${npc} at ${room} in ${area}.\r\n`;
  const hintLine = (command: string): string =>
    `A nervous beggar beckons you closer. ${ESC}[1;33m${command}${ESC}[0m\r\n`;
  const AT = 'You are at the quest spot. Type: ';
  let sent: jest.Mock;
  let stopSent: () => void;

  beforeEach(() => {
    sent = jest.fn();
    stopSent = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::sent-steps' });
  });
  afterEach(() => stopSent());

  it('makes every room of the step’s title the destination and moves on to the next step, sending nothing (E30)', async () => {
    await heard(step('tinker', 'An Ice Crystal Cavern', 'The Venerable Forest'));
    expect(destination.get()).toMatchObject({ roomIds: ['f1', 'f2'], source: 'quest' });
    expect(shown).toBe(1);
    await heard('Look for the cache at Icey Passage in The Venerable Forest.\r\n');
    expect(destination.get()).toMatchObject({ roomIds: ['f3'], source: 'quest' });
    expect(sent).not.toHaveBeenCalled();
  });

  it('reads a room title that holds the word in (E29)', async () => {
    await heard(step('courier', 'Lost in the Woods', 'Verminasia'));
    expect(destination.get()).toMatchObject({ roomIds: ['v2'], source: 'quest' });
  });

  it('tells the hint’s command once per step and shows it in the destination’s name (E31)', async () => {
    await heard(step('beggar', 'An Ice Crystal Cavern', 'The Venerable Forest'));
    await heard(hintLine('PQ question beggar'));
    await heard(hintLine('PQ question beggar'));
    expect(echoed).toEqual([`${AT}pq question beggar`]);
    expect(destination.get()?.label).toBe('An Ice Crystal Cavern (The Venerable Forest) - pq question beggar');
    // another command at the same destination replaces the one shown, it does not pile up
    await heard(hintLine('PQ lift plank'));
    expect(echoed).toEqual([`${AT}pq question beggar`, `${AT}pq lift plank`]);
    expect(destination.get()?.label).toBe('An Ice Crystal Cavern (The Venerable Forest) - pq lift plank');
    expect(sent).not.toHaveBeenCalled();
  });

  it('tells the same command again at the next step', async () => {
    await heard(step('tinker', 'An Ice Crystal Cavern', 'The Venerable Forest'));
    await heard(hintLine('PQ question tinker'));
    await heard(step('tinker', 'Icey Passage', 'The Venerable Forest'));
    await heard(hintLine('PQ question tinker'));
    expect(echoed).toEqual([`${AT}pq question tinker`, `${AT}pq question tinker`]);
    expect(destination.get()?.label).toBe('Icey Passage (The Venerable Forest) - pq question tinker');
  });

  it('tells the command with no route set, and leaves a destination the player chose alone', async () => {
    await heard(hintLine('PQ dig'));
    expect(echoed).toEqual([`${AT}pq dig`]);
    expect(destination.get()).toBeNull();
    destination.set({ roomIds: ['r3'], label: 'The Bank', source: 'map' });
    await heard(hintLine('PQ search sack'));
    expect(destination.get()).toMatchObject({ label: 'The Bank', source: 'map' });
  });

  it('says nothing and sets nothing with guidance off (E33)', async () => {
    guideOn = false;
    await heard(step('tinker', 'An Ice Crystal Cavern', 'The Venerable Forest'));
    await heard(hintLine('PQ question tinker'));
    expect(destination.get()).toBeNull();
    expect(echoed).toEqual([]);
    expect(shown).toBe(0);
  });

  it('does not take the game’s help text for a hint (E32)', async () => {
    await heard('For example, PQ QUESTION COURIER, PQ MOVE STONES or PQ FREE DELLA.\r\n');
    expect(echoed).toEqual([]);
  });

  it.each([
    [
      'a new quest is given',
      "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a Jade idol from the royal treasury!'\r\n",
    ],
    ['the quest is given up', 'Quest cleared.\r\n'],
    ['the item is picked up', 'You get the Crown Jewels.\r\n'],
    ['the item is handed in', 'You hand the Crown Jewels to The Royal Taskmaster of Verminasia.\r\n'],
  ])('tells the same command again once %s', async (_name, text) => {
    await heard(hintLine('PQ dig'));
    await heard(text);
    await heard(hintLine('PQ dig'));
    expect(echoed).toEqual([`${AT}pq dig`, `${AT}pq dig`]);
  });

  it('tells the same command again after the connection drops', async () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    await heard(hintLine('PQ dig'));
    DispatchEvent('game:remote-server:close', {});
    await heard(hintLine('PQ dig'));
    expect(echoed).toEqual([`${AT}pq dig`, `${AT}pq dig`]);
    stopGate();
  });
});
