import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { LEARNED_EXIT_DAYS, MAX_LEARNED_EXITS, createLearnedExits } from './learnedExits';

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-25T12:00:00Z');

describe('the refused exits kept between sessions', () => {
  it('gives back what was added, lower case, in a later session', async () => {
    const store = memoryKvStore();
    await createLearnedExits(store, 'dsl', () => T0).add('az1', 'N');
    await createLearnedExits(store, 'dsl', () => T0).add('az1', 'e');
    await createLearnedExits(store, 'dsl', () => T0).add('az2', 'u');
    const loaded = await createLearnedExits(store, 'dsl', () => T0 + DAY).load();
    expect([...loaded].map(([room, dirs]) => [room, [...dirs].sort()])).toEqual([
      ['az1', ['e', 'n']],
      ['az2', ['u']],
    ]);
  });

  it('reads the clock when none is given', async () => {
    const learned = createLearnedExits(memoryKvStore(), 'dsl');
    await learned.add('az1', 'n');
    expect([...(await learned.load()).keys()]).toEqual(['az1']);
  });

  it('keeps each world apart', async () => {
    const store = memoryKvStore();
    await createLearnedExits(store, 'dsl', () => T0).add('az1', 'n');
    expect((await createLearnedExits(store, 'sandbox', () => T0).load()).size).toBe(0);
  });

  it('lets an entry fade after the days it is believed for, and renews one seen again', async () => {
    const store = memoryKvStore();
    await createLearnedExits(store, 'dsl', () => T0).add('az1', 'n');
    await createLearnedExits(store, 'dsl', () => T0).add('az2', 'n');
    const almost = T0 + (LEARNED_EXIT_DAYS - 1) * DAY;
    await createLearnedExits(store, 'dsl', () => almost).add('az2', 'n'); // renewed
    const after = createLearnedExits(store, 'dsl', () => T0 + (LEARNED_EXIT_DAYS + 1) * DAY);
    expect([...(await after.load()).keys()]).toEqual(['az2']);
  });

  it('keeps no more than the limit, the oldest dropped first', async () => {
    const store = memoryKvStore();
    let at = T0;
    const learned = createLearnedExits(store, 'dsl', () => (at += 1));
    for (let n = 0; n < MAX_LEARNED_EXITS + 5; n += 1) await learned.add(`az${n}`, 'n');
    const loaded = await learned.load();
    expect(loaded.size).toBe(MAX_LEARNED_EXITS);
    expect(loaded.has('az0')).toBe(false);
    expect(loaded.has(`az${MAX_LEARNED_EXITS + 4}`)).toBe(true);
  });

  it('ignores a blank room or direction, and a record it does not understand', async () => {
    const store = memoryKvStore();
    const learned = createLearnedExits(store, 'dsl', () => T0);
    await learned.add('', 'n');
    await learned.add('az1', '  ');
    expect(await store.keys()).toEqual([]);
    for (const bad of [{ v: 2, items: [] }, { v: 1, items: 'x' }, 'text', { v: 1, items: [{ room: 1 }, { room: 'az1', dir: 'n', at: 'x' }, { room: 'az1', dir: 'n', at: Infinity }, null, 'text'] }]) {
      await store.set('blocked|dsl', bad);
      expect((await learned.load()).size).toBe(0);
    }
  });

  it('never throws when the store cannot be read or written: the map goes on', async () => {
    const broken: KvStore = {
      ...memoryKvStore(),
      get: async () => Promise.reject(new Error('idb gone')),
      set: async () => Promise.reject(new Error('idb gone')),
    };
    const learned = createLearnedExits(broken, 'dsl', () => T0);
    await expect(learned.add('az1', 'n')).resolves.toBeUndefined();
    expect((await learned.load()).size).toBe(0);
  });
});
