// The player's own portals: kept per world (a memory store here), only sendable commands stored, damaged data and storage failures never thrown.
import { memoryKvStore, type KvStore } from '../../autoleveling/autoleveling-idb';
import {
  createPortalStore,
  portalCommand,
  PORTAL_KEY_PREFIX,
  PORTAL_STORAGE_WARNING,
  PORTAL_UNREADABLE_SUFFIX,
  type OwnPortalSpec,
} from './portalStore';

const spec = (extra: Partial<OwnPortalSpec> = {}): OwnPortalSpec => ({
  keyword: 'tempest',
  from: 'r:dock',
  to: 'r:isle',
  fromTitle: 'Dock',
  fromAreaId: 'a:harbour',
  toTitle: 'Isle',
  toAreaId: 'a:isles',
  at: '2026-12-28',
  ...extra,
});

function counter(): () => number {
  let n = 0;
  return () => ((n += 1) * 0.0371) % 1;
}

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('portalCommand', () => {
  it('puts `enter` before the keyword once, in lower case with single spaces', () => {
    expect(portalCommand('tempest')).toBe('enter tempest');
    expect(portalCommand('enter tempest')).toBe('enter tempest');
    expect(portalCommand('  Enter   Black  Mirror ')).toBe('enter black mirror');
  });

  it('refuses anything that could send more than one plain command', () => {
    for (const bad of ['', '   ', 'enter', 'mirror;quit', 'mirror\nquit', 'mirror\n', 'mirror\tquit', '-mirror"', 'a'.repeat(75)]) {
      expect(portalCommand(bad)).toBeNull();
    }
    expect(portalCommand('a'.repeat(74))).toHaveLength(80);
  });
});

describe('createPortalStore', () => {
  it('stores a portal, tells subscribers which world changed, and a new store over the same data reads it', async () => {
    const kv = memoryKvStore();
    const store = createPortalStore(kv, counter());
    const heard: string[] = [];
    const off = store.subscribe((w) => heard.push(w));
    expect(await store.list('dsl')).toEqual([]);
    expect(store.version('dsl')).toBe(0);

    const added = await store.add('dsl', spec());
    expect(added).toMatchObject({ ok: true, portal: { command: 'enter tempest', from: 'r:dock', to: 'r:isle' } });
    expect(heard).toEqual(['dsl']);
    expect(store.version('dsl')).toBe(1);
    expect(await kv.keys()).toEqual([`${PORTAL_KEY_PREFIX}dsl`]);
    expect(await createPortalStore(kv).list('dsl')).toEqual(await store.list('dsl'));

    off();
    await store.add('dsl', spec({ keyword: 'mirror' }));
    expect(heard).toEqual(['dsl']); // unsubscribed
  });

  it('refuses a bad keyword, a missing room, its own room and the same room and command twice, storing nothing', async () => {
    const store = createPortalStore(memoryKvStore(), counter());
    await store.add('dsl', spec());
    expect(await store.add('dsl', spec({ keyword: 'a;b' }))).toEqual({ ok: false, reason: 'keyword' });
    expect(await store.add('dsl', spec({ from: '' }))).toEqual({ ok: false, reason: 'room' });
    expect(await store.add('dsl', spec({ to: '' }))).toEqual({ ok: false, reason: 'room' });
    expect(await store.add('dsl', spec({ to: 'r:dock' }))).toEqual({ ok: false, reason: 'same-room' });
    expect(await store.add('dsl', spec({ keyword: 'enter tempest', to: 'r:other' }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(await store.list('dsl')).toHaveLength(1);
    expect(store.version('dsl')).toBe(1);
  });

  it('never carries a portal from one world to another', async () => {
    const store = createPortalStore(memoryKvStore(), counter());
    await store.add('dsl', spec());
    expect(await store.list('sandbox')).toEqual([]);
    expect(store.version('sandbox')).toBe(0);
    expect((await store.add('sandbox', spec())).ok).toBe(true);
  });

  it('keeps both of two adds made at once', async () => {
    const store = createPortalStore(memoryKvStore(), counter());
    await Promise.all([store.add('dsl', spec()), store.add('dsl', spec({ keyword: 'mirror' }))]);
    expect((await store.list('dsl')).map((p) => p.command)).toEqual(['enter tempest', 'enter mirror']);
  });

  it('changes a saved portal in place, under the same rules as adding, and not one that is gone', async () => {
    const store = createPortalStore(memoryKvStore(), counter());
    const first = await store.add('dsl', spec());
    await store.add('dsl', spec({ keyword: 'mirror' }));
    if (!first.ok) throw new Error('not added');
    const id = first.portal.id;

    expect(await store.update('dsl', id, spec({ to: 'r:cave', toTitle: 'Cave' }))).toMatchObject({ ok: true, portal: { id, to: 'r:cave' } });
    expect((await store.list('dsl')).map((p) => [p.command, p.to])).toEqual([['enter tempest', 'r:cave'], ['enter mirror', 'r:isle']]);
    expect(await store.update('dsl', id, spec({ keyword: 'mirror' }))).toEqual({ ok: false, reason: 'duplicate' });
    expect(await store.update('dsl', id, spec({ keyword: 'a;b' }))).toEqual({ ok: false, reason: 'keyword' });
    expect(await store.update('dsl', 'l:gone', spec())).toEqual({ ok: false, reason: 'missing' });
    expect(store.version('dsl')).toBe(3);
  });

  it('keeps taking changes after one of them fails outright', async () => {
    // a random source stuck on one value: the first id is free, the second can never be minted
    const store = createPortalStore(memoryKvStore(), () => 0);
    await store.add('dsl', spec());
    await expect(store.add('dsl', spec({ keyword: 'mirror' }))).rejects.toThrow('could not mint a free id');
    expect(await store.removeTouching('dsl', 'r:dock')).toBe(true);
    expect(await store.list('dsl')).toEqual([]);
  });

  it('removes one portal, or every portal touching a room, and changes nothing when there is none', async () => {
    const store = createPortalStore(memoryKvStore(), counter());
    const first = await store.add('dsl', spec());
    await store.add('dsl', spec({ from: 'r:isle', to: 'r:cave' }));
    await store.add('dsl', spec({ from: 'r:cave', to: 'r:hall' }));
    if (!first.ok) throw new Error('not added');

    expect(await store.remove('dsl', 'l:none')).toBe(true);
    expect(await store.removeTouching('dsl', 'r:none')).toBe(true);
    expect(store.version('dsl')).toBe(3);

    expect(await store.remove('dsl', first.portal.id)).toBe(true);
    expect(await store.list('dsl')).toHaveLength(2);
    await store.add('dsl', spec());
    expect(await store.removeTouching('dsl', 'r:isle')).toBe(true); // one ends there, one starts there
    expect((await store.list('dsl')).map((p) => p.from)).toEqual(['r:cave']);
  });

  it.each([
    ['not a list', { portals: [] }],
    ['an entry with a field missing', [{ id: 'l:1' }]],
    ['an entry that is not an object', [null]],
    ['a stored command that may not be sent', [{ ...spec(), id: 'l:1', command: 'enter a;quit' }]],
  ])('reads a damaged record (%s) as empty, keeps a copy and warns once', async (_name, damaged) => {
    const kv = memoryKvStore();
    await kv.set(`${PORTAL_KEY_PREFIX}dsl`, damaged);
    const store = createPortalStore(kv, counter());
    expect(await store.list('dsl')).toEqual([]);
    expect(await store.list('dsl')).toEqual([]);
    expect(await kv.get(`${PORTAL_KEY_PREFIX}dsl${PORTAL_UNREADABLE_SUFFIX}`)).toEqual(damaged);
    expect(warn.mock.calls).toEqual([[PORTAL_STORAGE_WARNING]]);
  });

  it('refuses to change anything while storage cannot be read, and tries again next time', async () => {
    const inner = memoryKvStore();
    let broken = true;
    const kv: KvStore = {
      ...inner,
      get: async <T>(key: string) => {
        if (broken) throw new Error('blocked');
        return inner.get<T>(key);
      },
    };
    const store = createPortalStore(kv, counter());
    expect(await store.list('dsl')).toEqual([]);
    expect(await store.add('dsl', spec())).toEqual({ ok: false, reason: 'storage' });
    expect(await store.remove('dsl', 'l:1')).toBe(false);
    broken = false;
    expect((await store.add('dsl', spec())).ok).toBe(true);
  });

  it('keeps what it had when a change cannot be saved', async () => {
    const inner = memoryKvStore();
    let broken = false;
    const kv: KvStore = {
      ...inner,
      set: async (key, value) => {
        if (broken) throw new Error('quota');
        return inner.set(key, value);
      },
    };
    const store = createPortalStore(kv, counter());
    await store.add('dsl', spec());
    broken = true;
    expect(await store.add('dsl', spec({ keyword: 'mirror' }))).toEqual({ ok: false, reason: 'storage' });
    expect(await store.removeTouching('dsl', 'r:dock')).toBe(false);
    expect(await store.list('dsl')).toHaveLength(1);
    expect(store.version('dsl')).toBe(1);
  });
});
