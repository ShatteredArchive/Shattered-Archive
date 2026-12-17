// apps/game-client/src/features/worldmap/route/taleGuide.test.ts
// Following a tale: each step's place becomes the destination, an arrival counts once, and nothing is guessed or sent.
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import type { WorldMapApi } from '../api';
import type { Location } from '../session';
import { createDestinationStore, type DestinationStore } from './destination';
import type { Tale } from './mappedTales';
import { DEFAULT_ROUTE_SETTINGS } from './routeSettings';
import { createTaleGuide, type TaleGuide } from './taleGuide';

const index = {
  areas: [
    { id: 'a-town', name: 'Old Town, The', continentId: 'c', rooms: 3 },
    { id: 'a-wood', name: 'Deep Wood', continentId: 'c', rooms: 2 },
    { id: 'a-void', name: 'Void', continentId: 'c', rooms: 0 },
  ],
};
const loaded = (id: string, rooms: { id: string; title: string }[]) => ({
  id,
  name: index.areas.find((a) => a.id === id)!.name,
  map: { continents: [{ areas: [{ subzones: [{ rooms }] }] }] },
});
const AREAS: Record<string, ReturnType<typeof loaded>> = {
  'a-town': loaded('a-town', [
    { id: 't1', title: 'The Gate' },
    { id: 't2', title: 'The Inn' },
    { id: 't3', title: 'The Inn' },
  ]),
  'a-wood': loaded('a-wood', [
    { id: 'w1', title: 'A Path' },
    { id: 'w2', title: 'A Glade' },
  ]),
  'a-void': loaded('a-void', []),
};

const TALES: Tale[] = [
  {
    id: 'inn',
    title: 'The Innkeeper',
    status: 'mapped',
    steps: [
      { label: 'Ask at the inn', areaName: 'The Old Town', roomTitle: 'the inn' },
      { label: 'Search the wood', areaName: 'Deep Wood' },
    ],
  },
  {
    id: 'lost',
    title: 'The Lost Place',
    status: 'partial',
    steps: [
      { label: 'Go nowhere', areaName: 'Atlantis' },
      { label: 'Go to the gate', areaName: 'Old Town', roomTitle: 'The Gate' },
      { label: 'Go to the void', areaName: 'Void' },
    ],
  },
  {
    id: 'vague',
    title: 'Vague',
    status: 'mapped',
    steps: [{ label: 'Find it', areaName: 'Deep Wood', roomTitle: 'A Cave' }],
  },
  { id: 'unmapped', title: 'Unmapped', status: 'not-mapped', steps: [] },
];

let world: string;
let auto: boolean;
let destination: DestinationStore;
let shown: number;
let echoed: string[];
let placed: ((location: Location) => void)[];
let worldListeners: (() => void)[];
let guide: TaleGuide;
let release: () => void;
let api: { checkFresh: jest.Mock; getIndex: jest.Mock; getArea: jest.Mock };

const arrive = async (roomId: string, sure = true): Promise<void> => {
  placed.forEach((listener) => listener({ status: 'located', roomIds: [roomId], sure } as unknown as Location));
  await guide.whenSettled();
};
const follow = async (id: string): Promise<boolean> => {
  const ok = guide.start(id);
  await guide.whenSettled();
  return ok;
};
const next = async (): Promise<void> => {
  guide.next();
  await guide.whenSettled();
};
const following = () => {
  const state = guide.get();
  if (state.phase !== 'following') throw new Error(`not following: ${state.phase}`);
  return state;
};

beforeEach(() => {
  world = 'dsl';
  auto = false;
  shown = 0;
  echoed = [];
  placed = [];
  worldListeners = [];
  destination = createDestinationStore();
  api = {
    checkFresh: jest.fn(async () => undefined),
    getIndex: jest.fn(async () => ({ ok: true, value: index })),
    getArea: jest.fn(async (id: string) => ({ ok: true, value: AREAS[id] })),
  };
  guide = createTaleGuide({
    tales: TALES,
    world: () => world,
    watchWorld: (listener) => {
      worldListeners.push(listener);
      return () => void (worldListeners = worldListeners.filter((l) => l !== listener));
    },
    api: () => api as unknown as WorldMapApi,
    settings: () => ({ get: () => ({ ...DEFAULT_ROUTE_SETTINGS, guideTales: auto }) }),
    destination: () => destination,
    position: {
      onPlaced: (listener) => {
        const own = (location: Location) => listener(location, undefined);
        placed.push(own);
        return () => void (placed = placed.filter((l) => l !== own));
      },
    },
    show: () => void (shown += 1),
    echo: (line) => void echoed.push(line),
  });
  release = guide.bind();
});
afterEach(() => release());

describe('following a tale', () => {
  it('makes the first step the destination, every room of its title, and shows the route window, sending nothing', async () => {
    const sent = jest.fn();
    const off = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::tale-sent' });
    expect(await follow('inn')).toBe(true);
    expect(destination.get()).toEqual({
      roomIds: ['t2', 't3'],
      areaId: 'a-town',
      label: 'the inn (Old Town, The)',
      source: 'tale',
    });
    expect(following()).toEqual({
      phase: 'following',
      taleId: 'inn',
      title: 'The Innkeeper',
      step: 0,
      total: 2,
      label: 'Ask at the inn',
      reached: false,
    });
    expect(shown).toBe(1);
    expect(sent).not.toHaveBeenCalled();
    off();
  });

  it('marks a step reached only when the character is surely in one of its rooms, and waits for Next step', async () => {
    await follow('inn');
    await arrive('t1');
    await arrive('t2', false);
    placed.forEach((listener) => listener({ status: 'unmapped' }));
    expect(following().reached).toBe(false);
    await arrive('t3');
    expect(following()).toMatchObject({ step: 0, reached: true });
    expect(destination.get()?.roomIds).toEqual(['t2', 't3']);
    await next();
    expect(following()).toMatchObject({ step: 1, label: 'Search the wood', reached: false });
    expect(destination.get()).toMatchObject({ roomIds: ['w1', 'w2'], label: 'Deep Wood', source: 'tale' });
  });

  it('goes on by itself when the option is on, once per arrival, and ends cleanly after the last step', async () => {
    auto = true;
    await follow('inn');
    placed.forEach((listener) => listener({ status: 'located', roomIds: ['t2'], sure: true } as unknown as Location));
    // a second room of the same step before the next one is looked up: no second advance
    await arrive('t3');
    expect(following()).toMatchObject({ step: 1, reached: false });
    // the route service clears a destination it reached
    destination.clear();
    await arrive('w1');
    expect(guide.get()).toEqual({
      phase: 'ended',
      title: 'The Innkeeper',
      notice: '"The Innkeeper" has no more steps.',
    });
    expect(destination.get()).toBeNull();
    await arrive('w2');
    expect(guide.get().phase).toBe('ended');
  });

  it('finishes by Next step on the last step and takes its destination away', async () => {
    await follow('inn');
    await next();
    await next();
    expect(guide.get().phase).toBe('ended');
    expect(destination.get()).toBeNull();
    guide.next();
    expect(guide.get().phase).toBe('ended');
  });

  it('skips a step whose area is not on the map, saying so, and ends where the rest has no rooms', async () => {
    await follow('lost');
    expect(following()).toMatchObject({ step: 1, notice: 'Step 1 was skipped: "Atlantis" is not on the map.' });
    expect(echoed).toEqual(['Step 1 was skipped: "Atlantis" is not on the map.']);
    expect(destination.get()?.roomIds).toEqual(['t1']);
    await next();
    expect(guide.get()).toEqual({
      phase: 'ended',
      title: 'The Lost Place',
      notice: 'Step 3 was skipped: "Void" is not on the map. "The Lost Place" has no more steps.',
    });
    expect(destination.get()).toBeNull();
  });

  it('leads to the area when the map has no room of that title, and never counts it reached by itself', async () => {
    auto = true;
    await follow('vague');
    expect(destination.get()?.roomIds).toEqual(['w1', 'w2']);
    expect(following().notice).toBe(
      'No room called "A Cave" on the map: showing the way to Deep Wood. Press Next step when done.',
    );
    await arrive('w1');
    expect(following()).toMatchObject({ step: 0, reached: false });
  });

  it.each<[string, () => void]>([
    ['the list of areas', () => api.getIndex.mockResolvedValueOnce({ ok: false, error: { kind: 'offline' } })],
    ['the area', () => api.getArea.mockResolvedValueOnce({ ok: false, error: { kind: 'offline' } })],
    ['anything', () => api.checkFresh.mockRejectedValueOnce(new Error('boom'))],
  ])('says it could not read %s, sets nothing, and retries when followed again', async (_name, fail) => {
    fail();
    await follow('inn');
    expect(following().notice).toMatch(/could not be read/);
    expect(destination.get()).toBeNull();
    await follow('inn');
    expect(following().notice).toBeUndefined();
    expect(destination.get()?.roomIds).toEqual(['t2', 't3']);
  });

  it('shows the way to the current step again, not from the start, when the followed tale is chosen again', async () => {
    await follow('inn');
    await next();
    destination.clear();
    await follow('inn');
    expect(following().step).toBe(1);
    expect(destination.get()?.roomIds).toEqual(['w1', 'w2']);
  });

  it('changes tale, leaving only the new one watching', async () => {
    await follow('inn');
    await follow('lost');
    expect(following().taleId).toBe('lost');
    await arrive('t2');
    expect(following().reached).toBe(false);
  });

  it('does not follow a tale with no steps or one it does not know', async () => {
    expect(await follow('unmapped')).toBe(false);
    expect(await follow('nope')).toBe(false);
    expect(guide.get()).toEqual({ phase: 'idle' });
    expect(destination.get()).toBeNull();
  });

  it('stops following when the player chooses another destination, and leaves that one alone', async () => {
    await follow('inn');
    destination.set({ roomIds: ['x'], label: 'X', source: 'map' });
    expect(guide.get()).toEqual({ phase: 'idle' });
    expect(destination.get()?.roomIds).toEqual(['x']);
  });

  it('keeps following when the destination is only cleared', async () => {
    await follow('inn');
    destination.clear();
    expect(following().step).toBe(0);
  });

  it('stops by Stop following, taking its own destination with it', async () => {
    await follow('inn');
    guide.stop();
    expect(guide.get()).toEqual({ phase: 'idle' });
    expect(destination.get()).toBeNull();
    guide.stop();
    expect(guide.get()).toEqual({ phase: 'idle' });
  });

  it('stops when another world is shown, and ignores arrivals of another world before that', async () => {
    await follow('inn');
    worldListeners.forEach((listener) => listener());
    expect(following().step).toBe(0);
    world = 'sandbox';
    await arrive('t2');
    expect(following().reached).toBe(false);
    worldListeners.forEach((listener) => listener());
    expect(guide.get()).toEqual({ phase: 'idle' });
  });

  it('drops a lookup that a newer one replaced', async () => {
    let give: (value: unknown) => void = () => undefined;
    api.getArea.mockImplementationOnce(() => new Promise((resolve) => (give = resolve)));
    guide.start('inn');
    const first = guide.whenSettled();
    await Promise.resolve();
    await Promise.resolve();
    guide.stop();
    give({ ok: true, value: AREAS['a-town'] });
    await first;
    expect(guide.get()).toEqual({ phase: 'idle' });
    expect(destination.get()).toBeNull();
  });

  it('tells its listeners of each change until they leave', async () => {
    const heard = jest.fn(() => guide.get().phase);
    const off = guide.subscribe(heard);
    await follow('inn');
    expect(heard).toHaveBeenCalled();
    off();
    heard.mockClear();
    guide.stop();
    expect(heard).not.toHaveBeenCalled();
  });

  it('stops listening when released', async () => {
    await follow('inn');
    release();
    expect(placed).toEqual([]);
    expect(worldListeners).toEqual([]);
  });
});
