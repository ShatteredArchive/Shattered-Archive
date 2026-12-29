import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import { __resetSharedMineForTests } from '../mine/shared';
import {
  MAX_NAMED_ROUTES,
  ROUTE_KEY_PREFIX,
  ROUTE_STORAGE_WARNING,
  __resetSharedNamedRoutesForTests,
  createNamedRouteStore,
  sharedNamedRoutes,
  type NamedRouteSpec,
} from './namedRoutes';

const spec = (extra: Partial<NamedRouteSpec> = {}): NamedRouteSpec => ({ name: ' Home run ', rooms: ['r1', 'r2'], waypoints: [], areaIds: ['a1'], ...extra });
let n = 0;
const random = () => ((n += 0.0137) % 1);
const failing = (part: 'get' | 'set'): KvStore => {
  const kv = memoryKvStore();
  return { ...kv, [part]: async () => Promise.reject(new Error('no')) };
};
let warn: jest.SpyInstance;
beforeEach(() => (warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)));
afterEach(() => warn.mockRestore());

describe('the named route store', () => {
  it('adds, changes and removes, trimmed, per world, telling listeners', async () => {
    const store = createNamedRouteStore(memoryKvStore(), random);
    const heard: string[] = [];
    const off = store.subscribe((w) => heard.push(w));
    const added = await store.add('dsl', spec());
    if (!added.ok) throw new Error(added.reason);
    expect(added.route.name).toBe('Home run');
    expect(await store.list('sandbox')).toEqual([]);
    const changed = await store.update('dsl', added.route.id, spec({ name: 'Other', waypoints: ['r2'] }));
    expect(changed).toMatchObject({ ok: true, route: { id: added.route.id, name: 'Other', waypoints: ['r2'] } });
    expect(await store.remove('dsl', added.route.id)).toBe(true);
    expect(await store.remove('dsl', added.route.id)).toBe(true);
    expect(await store.list('dsl')).toEqual([]);
    expect(heard).toEqual(['dsl', 'dsl', 'dsl']);
    off();
  });

  it('refuses a bad route, a second name, a missing one and more than it holds', async () => {
    const store = createNamedRouteStore(memoryKvStore(), random);
    await store.add('dsl', spec());
    expect(await store.add('dsl', spec({ name: 'HOME RUN' }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(await store.add('dsl', spec({ name: 'x', rooms: ['r1'] }))).toEqual({ ok: false, reason: 'invalid' });
    expect(await store.update('dsl', 'gone', spec())).toEqual({ ok: false, reason: 'missing' });
    for (let i = 1; i < MAX_NAMED_ROUTES; i += 1) await store.add('dsl', spec({ name: `r ${i}` }));
    expect(await store.add('dsl', spec({ name: 'one more' }))).toEqual({ ok: false, reason: 'full' });
  });

  it('reads a damaged record as empty and keeps a copy', async () => {
    const kv = memoryKvStore();
    await kv.set(`${ROUTE_KEY_PREFIX}dsl`, [{ id: 'x' }]);
    expect(await createNamedRouteStore(kv).list('dsl')).toEqual([]);
    expect(await kv.get(`${ROUTE_KEY_PREFIX}dsl|unreadable`)).toEqual([{ id: 'x' }]);
    expect(warn).toHaveBeenCalledWith(ROUTE_STORAGE_WARNING);
  });

  it('refuses, and says nothing changed, when the browser fails', async () => {
    const unread = createNamedRouteStore(failing('get'));
    expect(await unread.list('dsl')).toEqual([]);
    expect(await unread.add('dsl', spec())).toEqual({ ok: false, reason: 'storage' });
    expect(await unread.remove('dsl', 'x')).toBe(false);
    const unwritten = createNamedRouteStore(failing('set'));
    expect(await unwritten.add('dsl', spec())).toEqual({ ok: false, reason: 'storage' });
    expect(await unwritten.list('dsl')).toEqual([]);
  });

  it('has one store for the page', () => {
    __resetSharedNamedRoutesForTests();
    __resetSharedMineForTests();
    expect(sharedNamedRoutes()).toBe(sharedNamedRoutes());
  });
});
