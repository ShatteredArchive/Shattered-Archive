// apps/game-client/src/features/worldmap/route/routeSkeleton.test.ts

import type { Link, MapFile } from '@shatteredarchive/shattered-maps-core';
import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import type { ApiResult, LoadedArea, WorldMapApi, WorldMapIndex } from '../api';
import { indexArea, nodeOf, withoutBlocked } from './routeNodes';
import { createRouteSkeleton, warmOrder, SKELETON_KEY_PREFIX } from './routeSkeleton';

interface Spec {
  rooms: string[];
  /** from room, direction, to room */
  exits: [string, Link['dir'], string][];
  /** rooms of other areas the exits lead to: room id to the name of its area */
  beyond?: Record<string, string>;
}

function page(id: string, spec: Spec, versionId = 'v1'): LoadedArea {
  const own = new Set(spec.rooms);
  const map: MapFile = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'World',
        areas: [
          {
            id,
            name: `Area ${id}`,
            placement: null,
            subzones: [
              {
                id: `${id}-main`,
                name: 'Main',
                kind: 'consistent',
                rooms: spec.rooms.map((r) => ({
                  id: r,
                  title: `Title of ${r}`,
                  exits: {},
                  sources: [{ kind: 'walked' as const }],
                  ...(r === 'a1' ? { sector: 'forest' } : {}),
                })),
              },
            ],
          },
        ],
      },
    ],
    links: spec.exits.map(([from, dir, to]) => ({
      id: `${from}-${dir}`,
      from,
      dir,
      to,
      state: 'confirmed' as const,
      confidence: 1,
      offPage: !own.has(to),
      traversals: 0,
      reverse: false,
    })),
  } as unknown as MapFile;
  return {
    id,
    name: `Area ${id}`,
    continentId: 'c1',
    versionId,
    credits: [],
    map,
    beyond: Object.entries(spec.beyond ?? {}).map(([room, areaName]) => ({ id: room, areaName })) as LoadedArea['beyond'],
  };
}

const WORLD: Record<string, Spec> = {
  a: { rooms: ['a1', 'a2'], exits: [['a1', 'E', 'a2'], ['a2', 'E', 'b1']], beyond: { b1: 'Area b' } },
  b: { rooms: ['b1', 'b2'], exits: [['b1', 'E', 'b2'], ['b1', 'W', 'a2'], ['b2', 'E', 'c1']], beyond: { c1: 'Area c', a2: 'Area a' } },
  c: { rooms: ['c1'], exits: [['c1', 'W', 'b2']], beyond: { b2: 'Area b' } },
  z: { rooms: ['z1'], exits: [] },
};

function indexOf(versionId = 'v1', extra: Partial<WorldMapIndex> = {}): WorldMapIndex {
  return {
    available: true,
    versionId,
    credits: [],
    continents: [{ id: 'c1', name: 'World', areas: 4, rooms: 6 }],
    areas: Object.keys(WORLD).map((id) => ({ id, name: `Area ${id}`, continentId: 'c1', rooms: WORLD[id].rooms.length })),
    areaLinks: [
      { from: 'a', to: 'b', dir: 'E', count: 1 },
      { from: 'b', to: 'c', dir: 'E', count: 1 },
    ],
    ...extra,
  };
}

const byName = (index: WorldMapIndex) => (name: string) => index.areas.find((a) => a.name === name)?.id;

function fakeApi(options: { versionId?: string; failOn?: string } = {}) {
  const asked: { id: string; keep: boolean | undefined }[] = [];
  const api = {
    getArea: async (id: string, _signal: AbortSignal, o?: { keep?: boolean }): Promise<ApiResult<LoadedArea>> => {
      asked.push({ id, keep: o?.keep });
      if (id === options.failOn) return { ok: false, error: { kind: 'offline' } };
      return WORLD[id] ? { ok: true, value: page(id, WORLD[id], options.versionId) } : { ok: false, error: { kind: 'http', status: 404, message: 'none' } };
    },
  } as unknown as WorldMapApi;
  return { api, asked };
}

describe('the route skeleton keeps what a search reads of an area', () => {
  it('serves every room of an absorbed area with its exits, sector, area and subzone kind, and nothing before', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    expect(skeleton.node('a1')).toBeUndefined();
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(skeleton.node('a1')).toEqual({
      id: 'a1',
      areaId: 'a',
      edges: [{ to: 'a2', dir: 'E', kind: 'exit', state: 'confirmed' }],
      sector: 'forest',
      subzoneKind: 'consistent',
    });
    expect(skeleton.has('a')).toBe(true);
    expect(skeleton.has('b')).toBe(false);
    expect(skeleton.stats()).toEqual({ areas: 1, rooms: 2 });
  });

  it('names the area of a room past an exit of an area it holds, though it holds nothing of that area yet', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(skeleton.areaOf('b1')).toBe('b');
    expect(skeleton.node('b1')).toBeUndefined();
    expect(skeleton.has('b')).toBe(false);
  });

  it('does not take a page of another map version than the one in use, and starts over when the version changes', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a, 'v0')), byName(indexOf()));
    expect(skeleton.has('a')).toBe(false);
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.adopt('v1');
    expect(skeleton.has('a')).toBe(true);
    skeleton.adopt('v2');
    expect(skeleton.has('a')).toBe(false);
    expect(skeleton.areaOf('a1')).toBeUndefined();
  });

  it('takes nothing before a version is in use', () => {
    const skeleton = createRouteSkeleton();
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(skeleton.stats()).toEqual({ areas: 0, rooms: 0 });
  });

  it('holds no title or description, so a held area costs a few small objects per room', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(JSON.stringify([skeleton.node('a1'), skeleton.node('a2')])).not.toMatch(/Title of/);
  });
});

describe('the skeleton between sessions', () => {
  it('writes each absorbed area under its map version and reads them back into a new skeleton', async () => {
    const store = memoryKvStore();
    const first = createRouteSkeleton({ store, world: 'dsl' });
    first.adopt('v1');
    first.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await store.keys()).toEqual([`${SKELETON_KEY_PREFIX}dsl|a`]);

    const next = createRouteSkeleton({ store, world: 'dsl' });
    next.adopt('v1');
    await next.hydrate();
    expect(next.node('a1')?.edges).toEqual([{ to: 'a2', dir: 'E', kind: 'exit', state: 'confirmed' }]);
    expect(next.areaOf('b1')).toBe('b');
  });

  it('drops what another map version wrote, and keeps another world apart', async () => {
    const store = memoryKvStore();
    const old = createRouteSkeleton({ store, world: 'dsl' });
    old.adopt('v1');
    old.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    const other = createRouteSkeleton({ store, world: 'sim' });
    other.adopt('v1');
    other.absorb(indexArea(page('b', WORLD.b)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const now = createRouteSkeleton({ store, world: 'dsl' });
    now.adopt('v2');
    await now.hydrate();
    expect(now.has('a')).toBe(false);
    expect((await store.keys()).sort()).toEqual([`${SKELETON_KEY_PREFIX}sim|b`]);
  });

  it('ignores a record that is not one of its own, and a store that fails', async () => {
    const store = memoryKvStore({ [`${SKELETON_KEY_PREFIX}dsl|q`]: { nope: true } });
    const skeleton = createRouteSkeleton({ store, world: 'dsl' });
    skeleton.adopt('v1');
    await skeleton.hydrate();
    expect(skeleton.stats()).toEqual({ areas: 0, rooms: 0 });
    expect(await store.keys()).toEqual([]);

    const broken = {
      get: async () => null,
      set: async () => {
        throw new Error('quota');
      },
      delete: async () => undefined,
      keys: async (): Promise<string[]> => {
        throw new Error('closed');
      },
    };
    const failing = createRouteSkeleton({ store: broken, world: 'dsl' });
    failing.adopt('v1');
    await expect(failing.hydrate()).resolves.toBeUndefined();
    failing.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(failing.has('a')).toBe(true);
  });
});

describe('the order areas are warmed in', () => {
  it('starts at the area the player is in, then the areas its exits lead to in either direction, then the rest of the continent', () => {
    expect(warmOrder(indexOf(), 'b')).toEqual(['b', 'a', 'c', 'z']);
    expect(warmOrder(indexOf(), 'a')).toEqual(['a', 'b', 'c', 'z']);
  });

  it('lists every area once, other continents last, and ignores an exit between areas the index does not list', () => {
    const index = indexOf('v1', {
      areas: [
        { id: 'x', name: 'Area x', continentId: 'c2', rooms: 1 },
        { id: 'a', name: 'Area a', continentId: 'c1', rooms: 1 },
        { id: 'b', name: 'Area b', continentId: 'c1', rooms: 1 },
      ],
      areaLinks: [
        { from: 'a', to: 'gone', dir: 'E', count: 1 },
        { from: 'a', to: 'b', dir: 'E', count: 0 },
      ],
    });
    expect(warmOrder(index, 'a')).toEqual(['a', 'b', 'x']);
    expect(warmOrder(index, 'unknown')).toEqual(['x', 'a', 'b']);
  });
});

describe('warming the map in the background', () => {
  it('loads every area not held without keeping the pages, nearest first, and ends with every room searchable', async () => {
    const skeleton = createRouteSkeleton();
    const { api, asked } = fakeApi();
    const report = await skeleton.warm({ api, index: indexOf(), from: 'b', signal: new AbortController().signal, concurrency: 1 });
    expect(asked).toEqual([
      { id: 'b', keep: false },
      { id: 'a', keep: false },
      { id: 'c', keep: false },
      { id: 'z', keep: false },
    ]);
    expect(report).toEqual({ held: 4, total: 4, complete: true });
    expect(skeleton.node('c1')?.edges).toEqual([{ to: 'b2', dir: 'W', kind: 'exit', state: 'confirmed' }]);
  });

  it('skips the areas it already holds, and takes up again where an offline page stopped it', async () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('b', WORLD.b)), byName(indexOf()));
    const first = fakeApi({ failOn: 'c' });
    const stopped = await skeleton.warm({ api: first.api, index: indexOf(), from: 'b', signal: new AbortController().signal, concurrency: 1 });
    expect(first.asked.map((a) => a.id)).toEqual(['a', 'c']);
    expect(stopped).toEqual({ held: 2, total: 4, complete: false });
    const second = fakeApi();
    const done = await skeleton.warm({ api: second.api, index: indexOf(), from: 'b', signal: new AbortController().signal, concurrency: 1 });
    expect(second.asked.map((a) => a.id)).toEqual(['c', 'z']);
    expect(done.complete).toBe(true);
  });

  it('stops at once when aborted, and runs one warm-up at a time', async () => {
    const skeleton = createRouteSkeleton();
    const controller = new AbortController();
    const { api, asked } = fakeApi();
    const running = skeleton.warm({ api, index: indexOf(), from: 'a', signal: controller.signal, concurrency: 1 });
    const same = skeleton.warm({ api, index: indexOf(), from: 'a', signal: controller.signal, concurrency: 1 });
    expect(same).toBe(running);
    controller.abort();
    const report = await running;
    expect(report.complete).toBe(false);
    expect(asked.length).toBeLessThan(4);
  });

  it('reads the store first, so a warm-up after a restart loads only what changed', async () => {
    const store = memoryKvStore();
    const first = createRouteSkeleton({ store, world: 'dsl' });
    await first.warm({ api: fakeApi().api, index: indexOf(), from: 'a', signal: new AbortController().signal });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const restarted = createRouteSkeleton({ store, world: 'dsl' });
    const { api, asked } = fakeApi();
    const report = await restarted.warm({ api, index: indexOf(), from: 'a', signal: new AbortController().signal });
    expect(asked).toEqual([]);
    expect(report).toEqual({ held: 4, total: 4, complete: true });
  });
});

const withRevs = (index: WorldMapIndex, revs: Record<string, string>): WorldMapIndex => ({
  ...index,
  areas: index.areas.map((a) => (revs[a.id] === undefined ? a : { ...a, rev: revs[a.id] })),
});

describe('a new map version keeps the areas that did not change', () => {
  it('holds an area whose revision is the one it was read at, with the rooms its exits lead to, and drops the others', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1', new Map([['a', 'aa'], ['b', 'bb']]));
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.absorb(indexArea(page('b', WORLD.b)), byName(indexOf()));
    skeleton.adopt('v2', new Map([['a', 'aa'], ['b', 'changed']]));
    expect(skeleton.has('a')).toBe(true);
    expect(skeleton.node('a1')?.edges).toEqual([{ to: 'a2', dir: 'E', kind: 'exit', state: 'confirmed' }]);
    expect(skeleton.areaOf('b1')).toBe('b');
    expect(skeleton.has('b')).toBe(false);
    expect(skeleton.node('b1')).toBeUndefined();
  });

  it('drops an area read when the site gave no revision, and one the new index lists none for', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.adopt('v2', new Map([['a', 'aa']]));
    expect(skeleton.has('a')).toBe(false);
    skeleton.adopt('v3', new Map([['a', 'aa']]));
    skeleton.absorb(indexArea(page('a', WORLD.a, 'v3')), byName(indexOf()));
    skeleton.adopt('v4');
    expect(skeleton.has('a')).toBe(false);
  });

  it('takes the revisions given for the version already in use', () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    skeleton.adopt('v1', new Map([['a', 'aa']]));
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.adopt('v2', new Map([['a', 'aa']]));
    expect(skeleton.has('a')).toBe(true);
  });

  it('reads a stored area of an older version when its revision still stands, and deletes it when it does not', async () => {
    const store = memoryKvStore();
    const writer = createRouteSkeleton({ store, world: 'dsl' });
    writer.adopt('v1', new Map([['a', 'aa'], ['b', 'bb']]));
    writer.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    writer.absorb(indexArea(page('b', WORLD.b)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const next = createRouteSkeleton({ store, world: 'dsl' });
    next.adopt('v2', new Map([['a', 'aa'], ['b', 'bb2']]));
    await next.hydrate();
    expect(next.has('a')).toBe(true);
    expect(next.has('b')).toBe(false);
    expect(await store.keys()).toEqual([`${SKELETON_KEY_PREFIX}dsl|a`]);
  });

  it('warms only the areas that changed after a new map version, on a restart', async () => {
    const store = memoryKvStore();
    const revs = { a: 'ra', b: 'rb', c: 'rc', z: 'rz' };
    const first = createRouteSkeleton({ store, world: 'dsl' });
    await first.warm({ api: fakeApi().api, index: withRevs(indexOf('v1'), revs), from: 'a', signal: new AbortController().signal });
    await new Promise((resolve) => setTimeout(resolve, 0));

    const restarted = createRouteSkeleton({ store, world: 'dsl' });
    const { api, asked } = fakeApi({ versionId: 'v2' });
    const report = await restarted.warm({
      api,
      index: withRevs(indexOf('v2'), { ...revs, c: 'rc-new' }),
      from: 'a',
      signal: new AbortController().signal,
    });
    expect(asked.map((a) => a.id)).toEqual(['c']);
    expect(report).toEqual({ held: 4, total: 4, complete: true });
  });
});

describe('the corners of the skeleton', () => {
  it('orders the areas of an index that lists no exits between areas by the continent', () => {
    expect(warmOrder(indexOf('v1', { areaLinks: undefined }), 'b')).toEqual(['b', 'a', 'c', 'z']);
  });

  it('drops a stored record that is not an object, and leaves a room whose area the index does not name without one', async () => {
    const key = `${SKELETON_KEY_PREFIX}dsl|q`;
    const dropped: string[] = [];
    const store = {
      get: async () => null,
      set: async () => undefined,
      delete: async (k: string) => void dropped.push(k),
      keys: async () => [key],
    };
    const skeleton = createRouteSkeleton({ store, world: 'dsl' });
    skeleton.adopt('v1');
    await skeleton.hydrate();
    expect(dropped).toEqual([key]);
    skeleton.absorb(indexArea(page('a', WORLD.a)), () => undefined);
    expect(skeleton.areaOf('b1')).toBeUndefined();
    expect(skeleton.has('a')).toBe(true);
  });

  it('stops reading the store when the map version changes meanwhile', async () => {
    const store = memoryKvStore();
    const writer = createRouteSkeleton({ store, world: 'dsl' });
    writer.adopt('v1');
    writer.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const slow = { ...store, get: async <T,>(k: string) => (await gate, store.get<T>(k)) };
    const skeleton = createRouteSkeleton({ store: slow, world: 'dsl' });
    skeleton.adopt('v1');
    const reading = skeleton.hydrate();
    skeleton.adopt('v2');
    open();
    await reading;
    expect(skeleton.has('a')).toBe(false);
  });

  it('keeps an area it already holds rather than the stored copy of it', async () => {
    const store = memoryKvStore();
    const writer = createRouteSkeleton({ store, world: 'dsl' });
    writer.adopt('v1');
    writer.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const skeleton = createRouteSkeleton({ store, world: 'dsl' });
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', { rooms: ['a1'], exits: [] })), byName(indexOf()));
    await skeleton.hydrate();
    expect(skeleton.node('a1')?.edges).toEqual([]);
    expect(skeleton.node('a2')).toBeUndefined();
  });
});

describe('a node built for the search', () => {
  it('leaves out a refused exit and keeps the node as it was when nothing is refused', () => {
    const indexed = indexArea(page('b', WORLD.b));
    const node = nodeOf(indexed, 'b1');
    expect(node?.edges.map((e) => e.dir)).toEqual(['E', 'W']);
    if (!node) return;
    expect(withoutBlocked(node, undefined)).toBe(node);
    expect(withoutBlocked(node, () => false)).toBe(node);
    expect(withoutBlocked(node, (room, dir) => room === 'b1' && dir === 'W').edges.map((e) => e.dir)).toEqual(['E']);
    expect(nodeOf(indexed, 'nowhere')).toBeUndefined();
  });

  it('carries a typed exit as an edge of its room, and drops an exit with no target', () => {
    const area = page('a', { rooms: ['a1', 'a2'], exits: [['a1', 'E', 'a2']] });
    (area.map as unknown as { typedLinks: unknown[] }).typedLinks = [
      { id: 't1', from: 'a1', to: 'a2', command: 'enter tempest', state: 'confirmed' },
      { id: 't2', from: 'a1', to: null, command: 'enter void', state: 'unknown-target' },
    ];
    (area.map.links as Link[]).push({ id: 'a1-N', from: 'a1', dir: 'N', to: null, state: 'unknown-target' } as unknown as Link);
    const node = nodeOf(indexArea(area), 'a1');
    expect(node?.edges).toEqual([
      { to: 'a2', dir: 'E', kind: 'exit', state: 'confirmed' },
      { to: 'a2', dir: null, kind: 'typed', command: 'enter tempest', state: 'confirmed' },
    ]);
  });
});

describe('areas holding rooms of the player', () => {
  it('are neither served, absorbed, warmed nor left in the store, until they are excluded no longer', async () => {
    const store = memoryKvStore();
    const skeleton = createRouteSkeleton({ store, world: 'dsl' });
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.exclude(new Set(['a']));
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(skeleton.node('a1')).toBeUndefined();
    expect(skeleton.has('a')).toBe(false);
    expect(await store.keys()).toEqual([]);

    const { api, asked } = fakeApi();
    await skeleton.warm({ api, index: indexOf(), from: 'a', signal: new AbortController().signal });
    expect(asked.map((a) => a.id)).not.toContain('a');
    expect(skeleton.has('b')).toBe(true);

    skeleton.exclude(new Set());
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    expect(skeleton.has('a')).toBe(true);
  });
});

describe('excluding an area over a store that fails', () => {
  it('still stops serving the area', async () => {
    const store = { ...memoryKvStore(), delete: async () => Promise.reject(new Error('blocked')) };
    const skeleton = createRouteSkeleton({ store, world: 'dsl' });
    skeleton.adopt('v1');
    skeleton.absorb(indexArea(page('a', WORLD.a)), byName(indexOf()));
    skeleton.exclude(new Set(['a']));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(skeleton.has('a')).toBe(false);
  });
});
