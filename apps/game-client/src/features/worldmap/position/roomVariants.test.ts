// apps/game-client/src/features/worldmap/position/roomVariants.test.ts
//
// The store of the other exit lists rooms have shown: round trip, one world only, damaged rows, a store that fails, and forgetting.

import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { createRoomVariants, VARIANT_PREFIX } from './roomVariants';

const row = (mask: number, days: string[]) => ({ mask, n: days.length, days, last: days[days.length - 1] });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createRoomVariants', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it('keeps what was seen for the next page, weighed by the day asked about', async () => {
    const kv = memoryKvStore();
    const first = createRoomVariants(kv, 'dsl');
    await first.load();
    expect(first.get('r1', '2026-03-02')).toBeUndefined();
    first.see('r1', 4, '2026-03-01');
    first.see('r1', 4, '2026-03-02');
    await settle();

    const again = createRoomVariants(kv, 'dsl');
    await again.load();
    expect(again.get('r1', '2026-03-02')).toEqual([{ mask: 4, weight: 2 }]);
    expect(again.get('r1', '2026-06-01')).toEqual([{ mask: 4, weight: 0.5 }]);
    const other = createRoomVariants(kv, 'sandbox');
    await other.load();
    expect(other.get('r1', '2026-03-02')).toBeUndefined();
  });

  it('drops the damaged parts of a stored row and keeps a field it does not know', async () => {
    const kv = memoryKvStore();
    await kv.set(`${VARIANT_PREFIX}dsl|bad`, 'text');
    await kv.set(`${VARIANT_PREFIX}dsl|empty`, { v: 1, exits: [{ mask: 'x' }, null] });
    await kv.set(`${VARIANT_PREFIX}dsl|part`, {
      v: 1,
      note: 'later',
      exits: [row(4, ['2026-03-01']), { mask: 1, n: 1, days: ['yesterday'], last: '2026-03-01' }],
    });
    const store = createRoomVariants(kv, 'dsl');
    await store.load();
    expect(store.get('bad', '2026-03-01')).toBeUndefined();
    expect(store.get('empty', '2026-03-01')).toBeUndefined();
    expect(store.get('part', '2026-03-01')).toEqual([{ mask: 4, weight: 1 }]);
    store.see('part', 4, '2026-03-02');
    await settle();
    expect(await kv.get(`${VARIANT_PREFIX}dsl|part`)).toMatchObject({ note: 'later', exits: [{ mask: 4, n: 2 }] });
  });

  it('adds what was seen before the read finished to what is stored, and writes nothing until then', async () => {
    const kv = memoryKvStore();
    await kv.set(`${VARIANT_PREFIX}dsl|r1`, { v: 1, exits: [row(4, ['2026-03-01'])] });
    const store = createRoomVariants(kv, 'dsl');
    store.see('r1', 4, '2026-03-02');
    await settle();
    expect(await kv.get(`${VARIANT_PREFIX}dsl|r1`)).toMatchObject({ exits: [{ n: 1 }] });
    await store.load();
    expect(store.get('r1', '2026-03-02')).toEqual([{ mask: 4, weight: 2 }]);
  });

  it('goes on in memory when the store cannot be read or written, warning once each', async () => {
    const broken: KvStore = {
      ...memoryKvStore(),
      keys: jest.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue([]),
      set: () => Promise.reject(new Error('full')),
    };
    const store = createRoomVariants(broken, 'dsl');
    await store.load();
    store.see('r1', 4, '2026-03-01');
    expect(store.get('r1', '2026-03-01')).toEqual([{ mask: 4, weight: 1 }]);
    await store.load(); // tried again, and now it works
    store.see('r1', 4, '2026-03-02');
    store.see('r2', 4, '2026-03-02');
    await settle();
    expect(store.get('r1', '2026-03-02')).toEqual([{ mask: 4, weight: 2 }]);
    expect(warn.mock.calls).toEqual([
      ['[worldMap] what rooms have shown could not be read'],
      ['[worldMap] what rooms have shown could not be saved'],
    ]);
  });

  it('forgets its own world only, and says so when the store will not', async () => {
    const kv = memoryKvStore();
    const store = createRoomVariants(kv, 'dsl');
    await store.load();
    store.see('r1', 4, '2026-03-01');
    await kv.set(`${VARIANT_PREFIX}sandbox|r1`, { v: 1, exits: [row(4, ['2026-03-01'])] });
    await settle();
    await store.forget();
    expect(store.get('r1', '2026-03-01')).toBeUndefined();
    expect(await kv.keys()).toEqual([`${VARIANT_PREFIX}sandbox|r1`]);

    const stuck = createRoomVariants({ ...kv, keys: () => Promise.reject(new Error('no')) }, 'dsl');
    await stuck.forget();
    expect(warn).toHaveBeenCalledWith('[worldMap] what rooms have shown could not be removed');
  });
});

describe('createRoomVariants: descriptions', () => {
  it('counts a printed description like an exit list, per room, and keeps both in one row', async () => {
    const kv = memoryKvStore();
    const store = createRoomVariants(kv, 'dsl');
    await store.load();
    expect(store.texts('r1', '2026-03-01')).toBeUndefined();
    store.seeText('r1', 777, '2026-03-01');
    store.see('r1', 4, '2026-03-01');
    store.seeText('r1', 777, '2026-03-02');
    await settle();
    expect(store.texts('r1', '2026-03-02')).toEqual([{ hash: 777, weight: 2 }]);
    expect(store.texts('r1', '2026-06-01')).toEqual([{ hash: 777, weight: 0.5 }]);
    expect(store.get('r1', '2026-03-02')).toEqual([{ mask: 4, weight: 1 }]);

    const again = createRoomVariants(kv, 'dsl');
    await again.load();
    expect(again.texts('r1', '2026-03-02')).toEqual([{ hash: 777, weight: 2 }]);
  });

  it('reads a row that has only descriptions, adds early sightings to stored ones, and keeps five at most', async () => {
    const kv = memoryKvStore();
    await kv.set(`${VARIANT_PREFIX}dsl|r1`, { v: 1, texts: [row(9, ['2026-03-01'])] });
    await kv.set(`${VARIANT_PREFIX}dsl|r2`, { v: 1, texts: [{ mask: 'x' }] });
    const store = createRoomVariants(kv, 'dsl');
    store.seeText('r1', 9, '2026-03-02');
    await store.load();
    expect(store.texts('r1', '2026-03-02')).toEqual([{ hash: 9, weight: 2 }]);
    expect(store.get('r1', '2026-03-02')).toEqual([]);
    expect(store.texts('r2', '2026-03-02')).toBeUndefined();
    for (let hash = 100; hash < 108; hash += 1) store.seeText('r3', hash, '2026-03-02');
    expect(store.texts('r3', '2026-03-02')).toHaveLength(5);
  });
});

describe('createRoomVariants: counts made before the read finished', () => {
  it('adds a description or exit list seen early to the stored, fuller ones', async () => {
    const kv = memoryKvStore();
    await kv.set(`${VARIANT_PREFIX}dsl|r1`, { v: 1, exits: [row(3, ['2026-03-01'])], texts: [row(9, ['2026-03-01'])] });
    const store = createRoomVariants(kv, 'dsl');
    store.seeText('r1', 9, '2026-03-02');
    store.see('r1', 3, '2026-03-02');
    await store.load();
    expect(store.texts('r1', '2026-03-02')).toEqual([{ hash: 9, weight: 2 }]);
    expect(store.get('r1', '2026-03-02')).toEqual([{ mask: 3, weight: 2 }]);
  });
});
