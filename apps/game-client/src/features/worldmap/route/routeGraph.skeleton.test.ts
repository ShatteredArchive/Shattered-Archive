// apps/game-client/src/features/worldmap/route/routeGraph.skeleton.test.ts
//
// The route graph over the route skeleton: held areas are searched with no page, whatever the corridor and the cap say.

import type { Link, MapFile } from '@shatteredarchive/shattered-maps-core';
import type { ApiResult, LoadedArea, WorldMapApi, WorldMapIndex } from '../api';
import { createRouteGraph } from './routeGraph';
import { indexArea } from './routeNodes';
import { createRouteSkeleton } from './routeSkeleton';

function page(id: string, rooms: string[], exits: [string, Link['dir'], string][]): LoadedArea {
  const own = new Set(rooms);
  const map = {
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
                rooms: rooms.map((r) => ({ id: r, title: `Title ${r}`, exits: {}, sources: [{ kind: 'walked' }] })),
              },
            ],
          },
        ],
      },
    ],
    links: exits.map(([from, dir, to]) => ({
      id: `${from}-${dir}`,
      from,
      dir,
      to,
      state: 'confirmed',
      confidence: 1,
      offPage: !own.has(to),
      traversals: 0,
      reverse: false,
    })),
  } as unknown as MapFile;
  return { id, name: `Area ${id}`, continentId: 'c1', versionId: 'v1', credits: [], map, beyond: [] };
}

const PAGES: Record<string, LoadedArea> = {
  a: page('a', ['a1', 'a2'], [['a1', 'E', 'a2'], ['a2', 'E', 'b1']]),
  b: page('b', ['b1'], [['b1', 'W', 'a2']]),
};

const INDEX: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'World', areas: 2, rooms: 3 }],
  areas: [
    { id: 'a', name: 'Area a', continentId: 'c1', rooms: 2 },
    { id: 'b', name: 'Area b', continentId: 'c1', rooms: 1 },
  ],
};

function fakeApi(options: { failOn?: string } = {}) {
  const asked: string[] = [];
  const api = {
    getArea: async (id: string): Promise<ApiResult<LoadedArea>> => {
      asked.push(id);
      if (id === options.failOn) return { ok: false, error: { kind: 'offline' } };
      return PAGES[id] ? { ok: true, value: PAGES[id] } : { ok: false, error: { kind: 'http', status: 404, message: 'none' } };
    },
    getRoomArea: async (roomId: string) => ({ ok: true, value: { roomId, areaId: roomId.startsWith('a') ? 'a' : 'b', areaName: 'x' } }),
  } as unknown as WorldMapApi;
  return { api, asked };
}

const held = () => {
  const skeleton = createRouteSkeleton();
  skeleton.adopt('v1');
  for (const p of Object.values(PAGES)) skeleton.absorb(indexArea(p), (name) => INDEX.areas.find((x) => x.name === name)?.id);
  return skeleton;
};

describe('the route graph over the route skeleton', () => {
  it('serves a held area with no page, outside the corridor and with the load cap at zero', async () => {
    const { api, asked } = fakeApi();
    const graph = createRouteGraph({
      api,
      index: INDEX,
      signal: new AbortController().signal,
      corridor: new Set(['nothing']),
      maxAreasLoaded: 0,
      skeleton: held(),
    });
    const got = await graph.expand('a2');
    expect(got).toMatchObject({ ok: true, node: { id: 'a2', areaId: 'a' } });
    expect(asked).toEqual([]);
    expect(graph.stats()).toEqual({ areasLoaded: 0, outsideCorridor: 0, capReached: false });
    expect(graph.areaOf('a2')).toBe('a');
  });

  it('leaves out an exit the game refused, though the room came from the skeleton, and not the skeleton itself', async () => {
    const skeleton = held();
    const { api } = fakeApi();
    const graph = createRouteGraph({
      api,
      index: INDEX,
      signal: new AbortController().signal,
      skeleton,
      blocked: (room, dir) => room === 'a2' && dir === 'E',
    });
    const got = await graph.expand('a2');
    expect(got.ok && got.node.edges).toEqual([]);
    expect(skeleton.node('a2')?.edges.map((e) => e.dir)).toEqual(['E']);
  });

  it('says a room an held area lacks is not on the map, without asking for a page', async () => {
    const { api, asked } = fakeApi();
    const graph = createRouteGraph({ api, index: INDEX, signal: new AbortController().signal, skeleton: held() });
    expect(await graph.expand('a9')).toEqual({ ok: false, reason: 'unmapped' });
    expect(asked).toEqual([]);
  });

  it('hands every page it loads to the skeleton, so the next search needs none', async () => {
    const skeleton = createRouteSkeleton();
    skeleton.adopt('v1');
    const { api, asked } = fakeApi();
    const first = createRouteGraph({ api, index: INDEX, signal: new AbortController().signal, skeleton });
    expect(await first.expand('a1')).toMatchObject({ ok: true });
    expect(skeleton.has('a')).toBe(true);
    const second = createRouteGraph({ api, index: INDEX, signal: new AbortController().signal, skeleton });
    expect(await second.expand('a2')).toMatchObject({ ok: true });
    expect(asked).toEqual(['a']);
  });

  it('loads the pages of a route served by the skeleton for its titles, and skips a page that cannot be read', async () => {
    const skeleton = held();
    const { api, asked } = fakeApi({ failOn: 'b' });
    const graph = createRouteGraph({ api, index: INDEX, signal: new AbortController().signal, skeleton });
    await graph.expand('a1');
    await graph.expand('b1');
    expect(graph.titleOf('a1')).toBeUndefined();
    await graph.loadTitles(['a1', 'b1', 'a2', 'nowhere']);
    expect(asked).toEqual(['a', 'b']);
    expect(graph.titleOf('a1')).toBe('Title a1');
    expect(graph.titleOf('a2')).toBe('Title a2');
    expect(graph.titleOf('b1')).toBeUndefined();
  });
});
