// The destination: one per world, in memory, validated, announced only when it changes.
import {
  __resetSharedDestinationsForTests,
  createDestinationStore,
  MAX_DESTINATION_ROOMS,
  sharedDestination,
  type Destination,
} from './destination';

const dest = (extra: Partial<Destination> = {}): Destination => ({
  roomIds: ['r1'],
  label: 'The Inn',
  source: 'map',
  ...extra,
});

afterEach(__resetSharedDestinationsForTests);

describe('createDestinationStore', () => {
  it('holds the destination it was given, tells its listeners, and forgets it on clear', () => {
    const store = createDestinationStore();
    const listener = jest.fn();
    store.subscribe(listener);
    expect(store.get()).toBeNull();
    expect(store.set(dest({ areaId: 'town' }))).toBe(true);
    expect(store.get()).toEqual({ roomIds: ['r1'], areaId: 'town', label: 'The Inn', source: 'map' });
    store.clear();
    expect(store.get()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('does not tell anyone when the same destination is set again, or when there was none to clear', () => {
    const store = createDestinationStore();
    const listener = jest.fn();
    store.subscribe(listener);
    store.clear();
    store.set(dest());
    store.set(dest());
    expect(listener).toHaveBeenCalledTimes(1);
    store.set(dest({ label: 'The Smithy' }));
    store.set(dest({ label: 'The Smithy', roomIds: ['r1', 'r2'] }));
    store.set(dest({ label: 'The Smithy', roomIds: ['r1', 'r2'], source: 'search' }));
    store.set(dest({ label: 'The Smithy', roomIds: ['r1', 'r2'], source: 'search', areaId: 'a' }));
    expect(listener).toHaveBeenCalledTimes(5);
  });

  it.each([
    ['no room', { roomIds: [] }],
    ['a room that is not an id', { roomIds: ['r1', ''] }],
    ['a room that is not a string', { roomIds: [7 as unknown as string] }],
    ['rooms that are not a list', { roomIds: 'r1' as unknown as string[] }],
    ['an unknown source', { source: 'dream' as unknown as Destination['source'] }],
  ])('refuses a destination with %s and keeps the one it had', (_what, patch) => {
    const store = createDestinationStore();
    store.set(dest());
    expect(store.set(dest(patch))).toBe(false);
    expect(store.get()).toEqual(dest());
  });

  it('takes a continent with no room, and tells one continent from another', () => {
    const store = createDestinationStore();
    const listener = jest.fn();
    store.subscribe(listener);
    expect(store.set(dest({ roomIds: [], continentId: 'c1', source: 'area' }))).toBe(true);
    expect(store.get()).toEqual({ roomIds: [], continentId: 'c1', label: 'The Inn', source: 'area' });
    store.set(dest({ roomIds: [], continentId: 'c1', source: 'area' }));
    store.set(dest({ roomIds: [], continentId: 'c2', source: 'area' }));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a continent that also names rooms', { continentId: 'c1' }],
    ['an empty continent id and no room', { roomIds: [], continentId: '' }],
    ['a continent id that is not a string and no room', { roomIds: [], continentId: 4 as unknown as string }],
  ])('refuses %s', (_what, patch) => {
    const store = createDestinationStore();
    store.set(dest());
    expect(store.set(dest(patch))).toBe(false);
    expect(store.get()).toEqual(dest());
  });

  it('lists a room once, caps the rooms, trims and caps the label, and names a nameless one', () => {
    const store = createDestinationStore();
    const many = Array.from({ length: MAX_DESTINATION_ROOMS + 10 }, (_v, i) => `r${i}`);
    store.set(dest({ roomIds: ['r1', 'r2', 'r1'], label: `  ${'x'.repeat(200)}  ` }));
    expect(store.get()?.roomIds).toEqual(['r1', 'r2']);
    expect(store.get()?.label).toBe('x'.repeat(120));
    store.set(dest({ roomIds: many, label: '   ' }));
    expect(store.get()?.roomIds).toHaveLength(MAX_DESTINATION_ROOMS);
    expect(store.get()?.label).toBe('Destination');
    store.set(dest({ label: 7 as unknown as string, roomIds: ['r9'] }));
    expect(store.get()?.label).toBe('Destination');
  });

  it('ignores an area id that is not text', () => {
    const store = createDestinationStore();
    store.set(dest({ areaId: 7 as unknown as string }));
    expect(store.get()).toEqual(dest());
    store.set(dest({ areaId: '' }));
    expect(store.get()).toEqual(dest());
  });

  it('lets a listener leave', () => {
    const store = createDestinationStore();
    const listener = jest.fn();
    const stop = store.subscribe(listener);
    stop();
    store.set(dest());
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('sharedDestination', () => {
  it('is one store per world, so a world’s goal never reaches another world', () => {
    const dsl = sharedDestination('dsl');
    expect(sharedDestination('dsl')).toBe(dsl);
    dsl.set(dest());
    expect(sharedDestination('sandbox').get()).toBeNull();
  });
});

describe('the quest master source', () => {
  it('is accepted for the way back to a task master, and kept apart from the way to the quest', () => {
    const store = createDestinationStore();
    expect(store.set(dest({ label: 'Quest master', roomIds: ['m1', 'm2'], source: 'quest-master' }))).toBe(true);
    expect(store.get()?.source).toBe('quest-master');
    expect(store.set(dest({ source: 'quest' }))).toBe(true);
    expect(store.get()?.source).toBe('quest');
  });
});
