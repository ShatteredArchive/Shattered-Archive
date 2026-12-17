// apps/game-client/src/features/worldmap/route/gateRecords.test.ts
import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import type { Scope } from '../fog/identity';
import { createGateStore, type GateRecord } from './gateRecords';

const scope: Scope = { world: 'dsl', account: 'local', character: '<character>' };
const record = (patch: Partial<GateRecord> = {}): GateRecord => ({
  spell: 'gate',
  command: 'cast gate keeper',
  gatepostName: 'tower keeper',
  areaId: 'a-tower',
  landingRoomIds: ['t1'],
  at: 100,
  ...patch,
});

describe('gate records', () => {
  it('keeps a record per character and world, and tells its listeners', async () => {
    const store = createGateStore(memoryKvStore());
    const heard = jest.fn();
    const off = store.subscribe(heard);
    await store.save(scope, record());
    expect(await store.list(scope)).toEqual([record()]);
    expect(await store.list({ ...scope, character: '<other>' })).toEqual([]);
    expect(await store.list({ ...scope, world: 'sandbox' })).toEqual([]);
    expect(heard).toHaveBeenCalledTimes(1);
    off();
    await store.save(scope, record({ at: 101 }));
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('keeps one record per spell and creature, the newer replacing the older, with both of two saved at once', async () => {
    const store = createGateStore(memoryKvStore());
    await Promise.all([
      store.save(scope, record()),
      store.save(scope, record({ spell: 'portal', command: 'cast portal keeper', enter: 'enter portal' })),
    ]);
    await store.save(scope, record({ command: 'c gate keeper', at: 200 }));
    const kept = await store.list(scope);
    expect(kept.map((r) => [r.spell, r.command])).toEqual([
      ['portal', 'cast portal keeper'],
      ['gate', 'c gate keeper'],
    ]);
  });

  it('forgets one record and leaves the rest', async () => {
    const store = createGateStore(memoryKvStore());
    await store.save(scope, record());
    await store.save(scope, record({ gatepostName: 'bog witch' }));
    await store.forget(scope, record());
    expect((await store.list(scope)).map((r) => r.gatepostName)).toEqual(['bog witch']);
  });

  it('keeps nothing for a character the game has not named', async () => {
    const kv = memoryKvStore();
    const store = createGateStore(kv);
    await store.save({ ...scope, character: '' }, record());
    expect(await kv.keys()).toEqual([]);
    expect(await store.list({ ...scope, character: '' })).toEqual([]);
  });

  it('leaves damaged rows out and keeps a field a later build added', async () => {
    const kv = memoryKvStore();
    const later = { ...record(), uses: 3 };
    await kv.set('gate-records:v1:dsl:<character>', [
      later,
      null,
      'x',
      record({ spell: 'teleport' as never }),
      record({ command: 'cast gate keeper\nquit' }),
      record({ command: ' ' }),
      record({ spell: 'nexus' }),
      record({ enter: 'a\nb' }),
      record({ recommendedLevel: 'ten' as never }),
      record({ areaId: 3 as never }),
      record({ landingRoomIds: [] }),
      record({ landingRoomIds: [''] }),
      record({ gatepostName: 7 as never }),
      record({ at: Number.NaN }),
    ]);
    const store = createGateStore(kv);
    expect(await store.list(scope)).toEqual([later]);
    await store.save(scope, record({ at: 300 }));
    expect(await store.list(scope)).toEqual([{ ...later, at: 300 }]);
  });

  it('reads nothing from a stored value that is not a list', async () => {
    const kv = memoryKvStore();
    await kv.set('gate-records:v1:dsl:<character>', { broken: true });
    expect(await createGateStore(kv).list(scope)).toEqual([]);
  });

  it('goes on writing after a write the browser refused', async () => {
    const kv = memoryKvStore();
    const set = jest.spyOn(kv, 'set').mockRejectedValueOnce(new Error('quota'));
    const store = createGateStore(kv);
    await expect(store.save(scope, record())).rejects.toThrow('quota');
    await store.save(scope, record());
    expect(set).toHaveBeenCalledTimes(2);
    expect(await store.list(scope)).toHaveLength(1);
  });
});
