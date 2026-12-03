// The rooms visited, per world, account and character: written once on the first visit, read once, two levels from the same records.
import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import type { Scope } from './identity';
import { createVisitStore, TENTATIVE_PREFIX, VISIT_PREFIX } from './visits';

const scope = (character: string, extra: Partial<Scope> = {}): Scope => ({ world: 'dsl', account: 'acct-1', character, ...extra });

describe('createVisitStore', () => {
  it('records a visit once, writes only the first, and says whether it was new', async () => {
    const kv = memoryKvStore();
    const set = jest.spyOn(kv, 'set');
    const store = createVisitStore(kv);
    expect(await store.record(scope('Aldric-M'), 'r1')).toBe(true);
    expect(await store.record(scope('Aldric-M'), 'r1')).toBe(false);
    expect(set).toHaveBeenCalledTimes(1);
    expect(await kv.keys()).toEqual([`${VISIT_PREFIX}dsl|acct-1|Aldric-M|r1`]);
  });

  it('answers the character level for one character and the user level for all characters of the account', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1');
    await store.record(scope('Aldric-M'), 'r2');
    await store.record(scope('Mira-F'), 'r2');
    await store.record(scope('Mira-F'), 'r3');
    expect([...store.visited(scope('Aldric-M'), 'character').keys()].sort()).toEqual(['r1', 'r2']);
    expect([...store.visited(scope('Mira-F'), 'character').keys()].sort()).toEqual(['r2', 'r3']);
    expect([...store.visited(scope('Mira-F'), 'user').keys()].sort()).toEqual(['r1', 'r2', 'r3']);
    expect(store.visited(scope('Nobody-U'), 'character').size).toBe(0);
  });

  it('keeps worlds and accounts apart', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1');
    await store.record(scope('Aldric-M', { world: 'sandbox' }), 'r5');
    await store.record(scope('Aldric-M', { account: 'acct-2' }), 'r6');
    expect([...store.visited(scope('Aldric-M'), 'user').keys()]).toEqual(['r1']);
    expect([...store.visited(scope('Aldric-M', { world: 'sandbox' }), 'user').keys()]).toEqual(['r5']);
    expect([...store.visited(scope('Aldric-M', { account: 'acct-2' }), 'user').keys()]).toEqual(['r6']);
  });

  it('counts a visit with no character name for the account level only', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope(''), 'r1');
    await store.record(scope('Aldric-M'), 'r2');
    expect([...store.visited(scope('Aldric-M'), 'character').keys()]).toEqual(['r2']);
    expect([...store.visited(scope('Aldric-M'), 'user').keys()].sort()).toEqual(['r1', 'r2']);
  });

  it('reads what an earlier page stored, once, and ignores keys that are not visits', async () => {
    const kv = memoryKvStore({
      [`${VISIT_PREFIX}dsl|acct-1|Aldric-M|r1`]: 1,
      [`${VISIT_PREFIX}dsl|acct-1|Aldric-M|r2`]: 1,
      [`${VISIT_PREFIX}dsl|acct-1|Mira-F|r9`]: 1,
      [`${VISIT_PREFIX}dsl|acct-2|Mira-F|rX`]: 1, // another account
      [`${VISIT_PREFIX}dsl|acct-1|Mira-F|Bad Id!`]: 1, // not a room id
      [`${VISIT_PREFIX}dsl|acct-1|%E0%A4%A|r4`]: 1, // not valid text
      [`${VISIT_PREFIX}dsl|acct-1|Mira-F|r5|extra`]: 1, // not this shape
      [`${VISIT_PREFIX}dsl|acct-1|only`]: 1, // not this shape
      'layer|dsl': { version: 1 },
      'trail|dsl|hall': {},
    });
    const keys = jest.spyOn(kv, 'keys');
    const store = createVisitStore(kv);
    expect(store.visited(scope('Aldric-M'), 'user').size).toBe(0); // nothing is known before it is loaded
    await store.load(scope('Aldric-M'));
    await store.load(scope('Mira-F'));
    expect(keys).toHaveBeenCalledTimes(1);
    expect([...store.visited(scope('Aldric-M'), 'user').keys()].sort()).toEqual(['r1', 'r2', 'r9']);
    const again = createVisitStore(kv);
    expect(await again.record(scope('Aldric-M'), 'r1')).toBe(false); // already stored
  });

  it('refuses a room id that is not an id, and writes nothing', async () => {
    const kv = memoryKvStore();
    const store = createVisitStore(kv);
    expect(await store.record(scope('Aldric-M'), 'Not An Id')).toBe(false);
    expect(await store.record(scope('Aldric-M'), '')).toBe(false);
    expect(await kv.keys()).toEqual([]);
  });

  it('tells listeners after a load and after a new visit, not after a repeat, and stops when unsubscribed', async () => {
    const store = createVisitStore(memoryKvStore());
    const heard = jest.fn();
    const off = store.subscribe(heard);
    await store.record(scope('Aldric-M'), 'r1'); // the load, then the visit
    expect(heard).toHaveBeenCalledTimes(2);
    await store.record(scope('Aldric-M'), 'r1');
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    await store.record(scope('Aldric-M'), 'r2');
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('keeps two quick visits of one new room to a single write', async () => {
    const kv = memoryKvStore();
    const set = jest.spyOn(kv, 'set');
    const store = createVisitStore(kv);
    const results = await Promise.all([store.record(scope('Aldric-M'), 'r1'), store.record(scope('Aldric-M'), 'r1')]);
    expect(results.sort()).toEqual([false, true]);
    expect(set).toHaveBeenCalledTimes(1);
  });

  it('returns copies: changing what was returned does not change the store', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1');
    (store.visited(scope('Aldric-M'), 'character') as Map<string, number>).set('hack', 1);
    (store.visited(scope('Aldric-M'), 'user') as Map<string, number>).set('hack', 1);
    expect([...store.visited(scope('Aldric-M'), 'user').keys()]).toEqual(['r1']);
  });

  describe('the backup: byCharacter and addMany', () => {
    it('lists every character sorted, as copies, and nothing for an unknown account', async () => {
      const store = createVisitStore(memoryKvStore());
      await store.record(scope('Aldric-M'), 'r2');
      await store.record(scope('Aldric-M'), 'r1');
      await store.record(scope('Mira-F'), 'r3');
      const listed = store.byCharacter(scope('Aldric-M'));
      expect(listed).toEqual({ 'Aldric-M': ['r1', 'r2'], 'Mira-F': ['r3'] });
      listed['Aldric-M']!.push('hack');
      expect(store.byCharacter(scope('Aldric-M'))['Aldric-M']).toEqual(['r1', 'r2']);
      expect(store.byCharacter(scope('x', { account: 'other' }))).toEqual({});
    });

    it('adds rooms visited elsewhere, writes only the new ones and reports how many were new', async () => {
      const kv = memoryKvStore();
      const store = createVisitStore(kv);
      await store.record(scope('Aldric-M'), 'r1');
      const set = jest.spyOn(kv, 'set');
      const added = await store.addMany(scope('Aldric-M'), { 'Aldric-M': ['r1', 'r2'], 'Mira-F': ['r2', 'r3'] });
      expect(added).toBe(3);
      expect(set).toHaveBeenCalledTimes(3);
      expect(store.byCharacter(scope('Aldric-M'))).toEqual({ 'Aldric-M': ['r1', 'r2'], 'Mira-F': ['r2', 'r3'] });
      expect((await kv.keys()).sort()).toEqual(
        ['r1', 'r2'].map((r) => `${VISIT_PREFIX}dsl|acct-1|Aldric-M|${r}`).concat(['r2', 'r3'].map((r) => `${VISIT_PREFIX}dsl|acct-1|Mira-F|${r}`)).sort(),
      );
    });

    it('skips ids that are not room ids, keeps an empty character name, and stays quiet when nothing was new', async () => {
      const store = createVisitStore(memoryKvStore());
      await store.load(scope('x'));
      const listener = jest.fn();
      store.subscribe(listener);
      expect(await store.addMany(scope('x'), { '': ['r9', 'Not An Id', '../x'] })).toBe(1);
      expect(store.byCharacter(scope('x'))).toEqual({ '': ['r9'] });
      expect(listener).toHaveBeenCalledTimes(1);
      expect(await store.addMany(scope('x'), { '': ['r9'] })).toBe(0);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('writes a large backup in groups and survives a reload from the stored keys', async () => {
      const kv = memoryKvStore();
      const ids = Array.from({ length: 1234 }, (_, i) => `room-${i}`);
      expect(await createVisitStore(kv).addMany(scope('Aldric-M'), { 'Aldric-M': ids })).toBe(1234);
      const reloaded = createVisitStore(kv);
      await reloaded.load(scope('Aldric-M'));
      expect(reloaded.visited(scope('Aldric-M'), 'user').size).toBe(1234);
    });
  });
});

describe('less sure visits', () => {
  const prefix = (character: string, room: string) => `dsl|acct-1|${character}|${room}`;

  it('keeps how sure a visit is, only ever raising it', async () => {
    const kv = memoryKvStore();
    const store = createVisitStore(kv);
    expect(await store.record(scope('Aldric-M'), 'r1', 0.3)).toBe(true);
    expect(await store.record(scope('Aldric-M'), 'r1', 0.2)).toBe(false);
    expect(await store.record(scope('Aldric-M'), 'r1', 0.6)).toBe(true);
    expect(store.visited(scope('Aldric-M'), 'user').get('r1')).toBe(0.6);
    expect(await kv.get(TENTATIVE_PREFIX + prefix('Aldric-M', 'r1'))).toBe(0.6);
    expect(store.byCharacter(scope('Aldric-M'))).toEqual({});
    expect(store.tentativeByCharacter(scope('Aldric-M'))).toEqual({ 'Aldric-M': { r1: 0.6 } });
    expect(store.tentativeByCharacter(scope('Aldric-M', { account: 'never-read' }))).toEqual({});
  });

  it('turns into a sure visit, and the less sure record goes', async () => {
    const kv = memoryKvStore();
    const store = createVisitStore(kv);
    await store.record(scope('Aldric-M'), 'r1', 0.4);
    expect(await store.record(scope('Aldric-M'), 'r1')).toBe(true);
    expect(await kv.keys()).toEqual([VISIT_PREFIX + prefix('Aldric-M', 'r1')]);
    expect(await store.record(scope('Aldric-M'), 'r1', 0.9)).toBe(false);
    expect(store.tentativeByCharacter(scope('Aldric-M'))).toEqual({});
  });

  it('never writes a less sure visit as sure, and takes nothing for no confidence or a bad id', async () => {
    const store = createVisitStore(memoryKvStore());
    expect(await store.record(scope('Aldric-M'), 'r1', 0.999)).toBe(true);
    expect(store.visited(scope('Aldric-M'), 'user').get('r1')).toBe(0.99);
    expect(await store.record(scope('Aldric-M'), 'r2', 0)).toBe(false);
    expect(await store.record(scope('Aldric-M'), 'r3', Number.NaN)).toBe(false);
    expect(await store.record(scope('Aldric-M'), 'Not An Id', 0.5)).toBe(false);
  });

  it('writes several at once with one notice, and answers which changed', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1');
    const told = jest.fn();
    store.subscribe(told);
    expect(
      await store.recordMany(scope('Aldric-M'), [
        ['r1', 0.5],
        ['r2', 0.5],
        ['r3', 0.2],
      ]),
    ).toEqual(['r2', 'r3']);
    expect(told).toHaveBeenCalledTimes(1);
    expect(await store.recordMany(scope('Aldric-M'), [['r2', 0.1]])).toEqual([]);
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('reads them back, with old records still sure, and a sure record winning over a leftover less sure one', async () => {
    const kv = memoryKvStore();
    await kv.set(VISIT_PREFIX + prefix('Aldric-M', 'old'), 1);
    await kv.set(TENTATIVE_PREFIX + prefix('Aldric-M', 'faint'), 0.25);
    await kv.set(TENTATIVE_PREFIX + prefix('Aldric-M', 'old'), 0.5);
    await kv.set(TENTATIVE_PREFIX + prefix('Aldric-M', 'broken'), 'lots');
    await kv.set(TENTATIVE_PREFIX + prefix('Aldric-M', 'toosure'), 3);
    await kv.set(`${TENTATIVE_PREFIX}dsl|acct-1|Aldric-M`, 0.5);
    const set = jest.spyOn(kv, 'set');
    const store = createVisitStore(kv);
    await store.load(scope('Aldric-M'));
    expect([...store.visited(scope('Aldric-M'), 'user')].sort()).toEqual([
      ['faint', 0.25],
      ['old', 1],
    ]);
    expect(set).not.toHaveBeenCalled();
  });

  it('gives the user level the surest any character is', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1', 0.3);
    await store.record(scope('Mira-F'), 'r1', 0.8);
    expect(store.visited(scope('Aldric-M'), 'user').get('r1')).toBe(0.8);
    expect(store.visited(scope('Aldric-M'), 'character').get('r1')).toBe(0.3);
  });

  it('merges what comes back by the higher figure, and counts only rooms newly sure', async () => {
    const store = createVisitStore(memoryKvStore());
    await store.record(scope('Aldric-M'), 'r1', 0.7);
    await store.record(scope('Aldric-M'), 'r2');
    const fresh = await store.addMany(
      scope('Aldric-M'),
      { 'Aldric-M': ['r3'] },
      { 'Aldric-M': { r1: 0.4, r2: 0.5, r4: 0.6, r5: 1 }, 'Mira-F': { r6: 0.2 } },
    );
    expect(fresh).toBe(1);
    expect([...store.visited(scope('Aldric-M'), 'character')].sort()).toEqual([
      ['r1', 0.7],
      ['r2', 1],
      ['r3', 1],
      ['r4', 0.6],
    ]);
    expect(store.visited({ ...scope('Mira-F') }, 'character').get('r6')).toBe(0.2);
  });
});
