// The route graph over the area pages: edges, the corridor, the load cap, failures, and a real search through it.
import {
  findRoute,
  type AreaLink,
  type Direction,
  type Link,
  type MapFile,
} from '@shatteredarchive/shattered-maps-core';
import type { ApiResult, LoadedArea, RoomArea, WorldMapApi, WorldMapIndex } from '../api';
import { areaCorridor, createRouteGraph } from './routeGraph';

const signal = new AbortController().signal;

interface RoomSpec {
  id: string;
  sector?: string;
  z?: number;
  /** The title when it is not the id. */
  title?: string;
}

const lnk = (from: string, dir: Direction, to: string | null, extra: Partial<Link> = {}): Link => ({
  id: `${from}-${dir}`,
  from,
  dir,
  to,
  state: to === null ? 'unknown-target' : 'confirmed',
  confidence: to === null ? 0 : 1,
  offPage: false,
  traversals: 0,
  reverse: false,
  ...extra,
});

function areaPage(
  id: string,
  rooms: RoomSpec[],
  links: Link[],
  kind: 'consistent' | 'maze' = 'consistent',
): LoadedArea {
  const map: MapFile = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'Mainland',
        areas: [
          {
            id,
            name: `Area ${id}`,
            placement: null,
            subzones: [
              {
                id: `${id}-main`,
                name: 'Main',
                kind,
                rooms: rooms.map((r) => ({
                  id: r.id,
                  title: r.title ?? r.id,
                  exits: {},
                  sources: [{ kind: 'walked' as const }],
                  ...(r.sector ? { sector: r.sector } : {}),
                  ...(r.z !== undefined ? { coords: { x: 0, y: 0, z: r.z } } : {}),
                })),
              },
            ],
          },
        ],
      },
    ],
    links,
  };
  return { id, name: `Area ${id}`, continentId: 'c1', versionId: 'v1', credits: [], map };
}

// three areas in a line: a (a1 a2) east to b (b1 b2) east to c (c1)
function world(): Record<string, LoadedArea> {
  return {
    a: areaPage(
      'a',
      [{ id: 'a1', sector: 'inside', z: 0 }, { id: 'a2' }],
      [
        lnk('a1', 'E', 'a2', { door: 'door' }),
        lnk('a1', 'N', null),
        lnk('a2', 'E', 'b1', { offPage: true }),
        lnk('a2', 'W', 'a1', { state: 'candidate' }),
      ],
    ),
    b: areaPage(
      'b',
      [{ id: 'b1' }, { id: 'b2' }],
      [lnk('b1', 'E', 'b2'), lnk('b2', 'E', 'c1', { offPage: true })],
      'maze',
    ),
    c: areaPage('c', [{ id: 'c1' }], []),
  };
}

const HTTP_404: ApiResult<never> = { ok: false, error: { kind: 'http', status: 404, message: 'none' } };

function fakeApi(areas: Record<string, LoadedArea> = world(), overrides: Partial<WorldMapApi> = {}) {
  const calls = { getArea: [] as string[], getRoomArea: [] as string[] };
  const where = (roomId: string): string | undefined =>
    Object.keys(areas).find((id) =>
      areas[id].map.continents[0].areas[0].subzones[0].rooms.some((r) => r.id === roomId),
    );
  const api = {
    getArea: async (id: string): Promise<ApiResult<LoadedArea>> => {
      calls.getArea.push(id);
      return areas[id] ? { ok: true, value: areas[id] } : HTTP_404;
    },
    getRoomArea: async (roomId: string): Promise<ApiResult<RoomArea>> => {
      calls.getRoomArea.push(roomId);
      const id = where(roomId);
      return id ? { ok: true, value: { roomId, areaId: id, areaName: `Area ${id}` } } : HTTP_404;
    },
    ...overrides,
  } as unknown as WorldMapApi;
  return { api, calls };
}

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'Mainland', areas: 3, rooms: 5 }],
  areas: ['a', 'b', 'c'].map((id) => ({ id, name: `Area ${id}`, continentId: 'c1', rooms: 1 })),
};

describe('expand', () => {
  it('gives the exits of a room with their direction, state and door, the room’s area, sector, kind and floor', async () => {
    const { api } = fakeApi();
    const graph = createRouteGraph({ api, index, signal });
    const r = await graph.expand('a1');
    expect(r).toEqual({
      ok: true,
      node: {
        id: 'a1',
        areaId: 'a',
        sector: 'inside',
        subzoneKind: 'consistent',
        z: 0,
        // the exit with no target (N) is not an edge
        edges: [{ to: 'a2', dir: 'E', kind: 'exit', state: 'confirmed', door: 'door' }],
      },
    });
    const next = await graph.expand('a2');
    expect(next.ok && next.node.edges).toEqual([
      { to: 'b1', dir: 'E', kind: 'exit', state: 'confirmed' },
      { to: 'a1', dir: 'W', kind: 'exit', state: 'candidate' },
    ]);
    expect(next.ok && 'sector' in next.node).toBe(false);
    expect(next.ok && 'z' in next.node).toBe(false);
  });

  it('gives a room with no exit an empty list of edges', async () => {
    const { api } = fakeApi();
    const r = await createRouteGraph({ api, index, signal }).expand('c1');
    expect(r.ok && r.node.edges).toEqual([]);
  });

  it('knows the title of a room it has loaded, and none for a room with no title or one it has not met', async () => {
    const { api } = fakeApi({
      a: areaPage(
        'a',
        [
          { id: 'a1', title: 'The Square' },
          { id: 'a2', title: '' },
        ],
        [lnk('a1', 'E', 'a2')],
      ),
    });
    const graph = createRouteGraph({ api, index, signal });
    expect(graph.titleOf('a1')).toBeUndefined(); // not loaded yet
    await graph.expand('a1');
    expect(graph.titleOf('a1')).toBe('The Square');
    expect(graph.titleOf('a2')).toBeUndefined();
    expect(graph.titleOf('zz')).toBeUndefined();
  });

  it('loads an area once however many of its rooms are asked for, also asked at the same time', async () => {
    const { api, calls } = fakeApi();
    const graph = createRouteGraph({ api, index, signal });
    await Promise.all([graph.expand('a1'), graph.expand('a2')]);
    await graph.expand('a1');
    expect(calls.getArea).toEqual(['a']);
    expect(graph.stats()).toEqual({ areasLoaded: 1, outsideCorridor: 0, capReached: false });
  });

  it('asks the site which area a room is in only for a room it has not met, once', async () => {
    const { api, calls } = fakeApi();
    const graph = createRouteGraph({ api, index, signal });
    await graph.expand('a1'); // unknown: one question
    await graph.expand('a1');
    await graph.expand('a2'); // met while loading a
    expect(calls.getRoomArea).toEqual(['a1']);
    expect(graph.areaOf('a2')).toBe('a');
    expect(graph.areaOf('zz')).toBeUndefined();
  });

  it('knows a room past an exit from the area’s own list of rooms beyond, with no question', async () => {
    const areas = world();
    areas.a.beyond = [
      { id: 'b1', title: 'b1', areaName: 'Area b' },
      { id: 'q9', title: 'q9', areaName: 'An area the index lacks' },
    ];
    const { api, calls } = fakeApi(areas);
    const graph = createRouteGraph({ api, index, signal });
    await graph.expand('a2');
    const r = await graph.expand('b1');
    expect(r.ok && r.node.areaId).toBe('b');
    expect(r.ok && r.node.subzoneKind).toBe('maze');
    expect(calls.getRoomArea).toEqual(['a2']);
    await graph.expand('q9'); // its area name is not in the index: the site is asked
    expect(calls.getRoomArea).toEqual(['a2', 'q9']);
  });

  it('answers unmapped for a room the site does not know, and error with the failure for any other answer', async () => {
    const { api } = fakeApi();
    const graph = createRouteGraph({ api, index, signal });
    expect(await graph.expand('nowhere')).toEqual({ ok: false, reason: 'unmapped' });
    expect(graph.lastError()).toBeNull();

    const down = fakeApi(world(), { getRoomArea: async () => ({ ok: false, error: { kind: 'offline' } }) });
    const broken = createRouteGraph({ api: down.api, index, signal });
    expect(await broken.expand('a1')).toEqual({ ok: false, reason: 'error' });
    expect(broken.lastError()).toEqual({ kind: 'offline' });
  });

  it('answers unmapped for a room the loaded area does not hold', async () => {
    const { api } = fakeApi(world(), {
      getRoomArea: async (roomId) => ({ ok: true, value: { roomId, areaId: 'c', areaName: 'Area c' } }),
    });
    const graph = createRouteGraph({ api, index, signal });
    expect(await graph.expand('ghost')).toEqual({ ok: false, reason: 'unmapped' });
  });

  it('answers error when an area will not load, keeps the failure, and gives the load back to the cap', async () => {
    const { api } = fakeApi(world(), {
      getArea: async () => ({ ok: false, error: { kind: 'http', status: 500, message: 'boom' } }),
    });
    const graph = createRouteGraph({ api, index, signal, maxAreasLoaded: 1 });
    expect(await graph.expand('a1')).toEqual({ ok: false, reason: 'error' });
    expect(graph.lastError()).toEqual({ kind: 'http', status: 500, message: 'boom' });
    expect(graph.stats().areasLoaded).toBe(0);
    expect(graph.stats().capReached).toBe(false);
  });

  it('answers error for an aborted call and does not take the abort for a missing room', async () => {
    const { api } = fakeApi(world(), { getRoomArea: async () => ({ ok: false, error: { kind: 'aborted' } }) });
    const graph = createRouteGraph({ api, index, signal });
    expect(await graph.expand('a1')).toEqual({ ok: false, reason: 'error' });
    expect(graph.lastError()).toEqual({ kind: 'aborted' });
  });
});

describe('the corridor and the cap', () => {
  it('does not cross into an area outside the corridor, and does not load it', async () => {
    const { api, calls } = fakeApi();
    const graph = createRouteGraph({ api, index, signal, corridor: new Set(['a']) });
    await graph.expand('a2');
    expect(await graph.expand('b1')).toEqual({ ok: false, reason: 'unmapped' });
    expect(calls.getArea).toEqual(['a']);
    expect(graph.stats()).toMatchObject({ areasLoaded: 1, outsideCorridor: 1 });
  });

  it('ends with limit, and says so, once the cap of loaded areas is reached', async () => {
    const { api } = fakeApi();
    const graph = createRouteGraph({ api, index, signal, maxAreasLoaded: 1 });
    expect((await graph.expand('a1')).ok).toBe(true);
    expect(await graph.expand('b1')).toEqual({ ok: false, reason: 'limit' });
    expect(graph.stats()).toEqual({ areasLoaded: 1, outsideCorridor: 0, capReached: true });
    expect((await graph.expand('a2')).ok).toBe(true); // an area already loaded still answers
  });

  it('lets findRoute walk the three areas, and say limit, not no-route, when the cap cuts the way', async () => {
    const full = fakeApi();
    const found = await findRoute(createRouteGraph({ api: full.api, index, signal }), ['a1'], ['c1'], {}, signal);
    expect(found.ok && found.path.hops.map((h) => `${h.from}>${h.to}`)).toEqual(['a1>a2', 'a2>b1', 'b1>b2', 'b2>c1']);
    expect(found.ok && found.cost).toBe(1 + 3 + 1 + 1 + 1); // the door on the first exit costs extra

    const capped = fakeApi();
    const cut = await findRoute(
      createRouteGraph({ api: capped.api, index, signal, maxAreasLoaded: 1 }),
      ['a1'],
      ['c1'],
      {},
      signal,
    );
    expect(cut).toMatchObject({ ok: false, reason: 'limit' });
  });

  it('keeps a route out of an avoided area by the node’s area id', async () => {
    const { api } = fakeApi();
    const r = await findRoute(createRouteGraph({ api, index, signal }), ['a1'], ['c1'], { avoidAreas: ['b'] }, signal);
    expect(r).toMatchObject({ ok: false, reason: 'no-route' });
  });
});

describe('areaCorridor', () => {
  const l = (from: string, to: string, count = 1): AreaLink => ({ from, to, dir: 'E', count });
  const line = [
    l('a', 'b'),
    l('b', 'c'),
    l('c', 'd'),
    l('a', 'x'),
    l('x', 'y'),
    l('y', 'z'),
    l('z', 'd'),
    l('a', 'far'),
    l('far', 'farther'),
  ];

  it('holds the areas on the shortest area paths, plus the margin, and not the dead ends', () => {
    expect([...areaCorridor(line, ['a'], ['d'], 0)!].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect([...areaCorridor(line, ['a'], ['d'], 1)!].sort()).toEqual(['a', 'b', 'c', 'd', 'x', 'y', 'z']);
    expect(areaCorridor(line, ['a'], ['d'], 5)!.has('farther')).toBe(false);
  });

  it('defaults to a margin of two hops', () => {
    expect(areaCorridor(line, ['a'], ['d'])!.has('x')).toBe(true);
  });

  it('measures from the nearest of several starts and goals', () => {
    const links = [l('a', 'b'), l('b', 'c'), l('s', 't')];
    // the shortest of all pairs is s to t, so with no margin b is not worth loading; the ends always stay
    expect([...areaCorridor(links, ['a', 's'], ['c', 't'], 0)!].sort()).toEqual(['a', 'c', 's', 't']);
    expect([...areaCorridor(links, ['a', 's'], ['c', 't'], 1)!].sort()).toEqual(['a', 'b', 'c', 's', 't']);
  });

  it('follows exits one way only: an exit back does not make the areas connected', () => {
    expect(areaCorridor([l('b', 'a')], ['a'], ['b'])).toBeNull();
  });

  it('ignores an exit with a count of nothing', () => {
    expect(areaCorridor([l('a', 'b', 0)], ['a'], ['b'])).toBeNull();
  });

  it.each([
    ['no area exits known', undefined, ['a'], ['b']],
    ['no start', [l('a', 'b')], [], ['b']],
    ['no goal', [l('a', 'b')], ['a'], []],
    ['areas that are not connected', [l('a', 'b')], ['a'], ['z']],
  ] as [string, AreaLink[] | undefined, string[], string[]][])(
    'is null for %s, so the cap alone bounds the search',
    (_n, links, starts, goals) => {
      expect(areaCorridor(links, starts, goals)).toBeNull();
    },
  );

  it('keeps the start and goal areas when they are the same area', () => {
    expect([...areaCorridor([l('a', 'b')], ['a'], ['a'])!]).toEqual(['a']);
  });
});
