// The map client with the player's own rooms laid over the published one: index, areas, search, "which area is this room in".
import { buildIndex, emptyLayer, type AddRoomSpec, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import type { ApiResult, LoadedArea, RoomArea, SearchResult, WorldMapApi, WorldMapIndex } from '../api';
import { extendIndex, LAYER_VERSION_ID, withLayer } from './layeredApi';
import { createLayerStore } from './layerStore';

const signal = new AbortController().signal;

function published(): MapFile {
  return {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'Mainland',
        areas: [
          {
            id: 'town',
            name: 'Town',
            placement: null,
            subzones: [
              {
                id: 'main',
                name: 'Main',
                kind: 'consistent',
                rooms: [
                  {
                    id: 'r1',
                    title: 'Square',
                    exits: { E: 'l1' },
                    coords: { x: 0, y: 0, z: 0 },
                    sources: [{ kind: 'walked' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    links: [
      {
        id: 'l1',
        from: 'r1',
        dir: 'E',
        to: null,
        state: 'unknown-target',
        confidence: 0,
        offPage: false,
        traversals: 0,
        reverse: false,
      },
    ],
  };
}

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'Mainland', areas: 1, rooms: 1 }],
  areas: [{ id: 'town', name: 'Town', continentId: 'c1', rooms: 1 }],
};

function fakeBase(overrides: Partial<WorldMapApi> = {}): WorldMapApi & { state: { areaCalls: number } } {
  const state = { areaCalls: 0 };
  const api: WorldMapApi = {
    checkFresh: jest.fn(async () => undefined),
    getIndex: async () => ({ ok: true, value: index }),
    getArea: async (id): Promise<ApiResult<LoadedArea>> => {
      state.areaCalls += 1;
      return id === 'town'
        ? {
            ok: true,
            value: { id: 'town', name: 'Town', continentId: 'c1', versionId: 'v1', credits: [], map: published() },
          }
        : { ok: false, error: { kind: 'http', status: 404, message: 'no such area' } };
    },
    search: async (q): Promise<ApiResult<SearchResult>> => ({
      ok: true,
      value: {
        versionId: 'v1',
        q,
        total: 1,
        results: [{ roomId: 'r1', title: 'Square', areaId: 'town', areaName: 'Town', subzoneId: 'main' }],
      },
    }),
    getRoomArea: async (roomId): Promise<ApiResult<RoomArea>> =>
      roomId === 'r1'
        ? { ok: true, value: { roomId, areaId: 'town', areaName: 'Town' } }
        : { ok: false, error: { kind: 'http', status: 404, message: 'none' } },
    getLook: jest.fn(async (roomId: string) => ({
      ok: true as const,
      value: { roomId, title: 'Square', source: 'map' as const },
    })),
    ...overrides,
  };
  return Object.assign(api, { state });
}

const spec = (title: string, extra: Partial<AddRoomSpec> = {}): AddRoomSpec => ({
  title,
  place: { continentId: 'c1', continent: 'Mainland', areaId: 'town', area: 'Town', subzone: 'Annex' },
  exits: { W: 'r1' },
  source: 'walked',
  at: '2026-11-12',
  ...extra,
});

async function setup(extra: Partial<WorldMapApi> = {}) {
  const base = fakeBase(extra);
  const store = createLayerStore(
    memoryKvStore(),
    (() => {
      let n = 0;
      return () => ((n += 1) * 0.0371) % 1;
    })(),
  );
  return { base, store, api: withLayer(base, store, 'dsl') };
}

describe('extendIndex', () => {
  it('returns the published index as it is when the layer is empty', () => {
    expect(extendIndex(index, emptyLayer())).toBe(index);
  });
});

describe('withLayer', () => {
  it('passes everything through while the layer is empty', async () => {
    const { api, base } = await setup();
    expect(await api.getIndex(signal)).toEqual({ ok: true, value: index });
    const area = await api.getArea('town', signal);
    expect(area.ok && buildIndex(area.value.map).rooms.size).toBe(1);
    expect((await api.search('sq', signal)).ok).toBe(true);
    await api.checkFresh(signal);
    expect(base.checkFresh).toHaveBeenCalledTimes(1);
  });

  it('describes an added room from the device without asking the site, and any other room through the site', async () => {
    const { api, store, base } = await setup();
    const plain = await store.add('dsl', spec('Armoury'));
    const told = await store.add('dsl', spec('Library', { description: 'Shelves to the ceiling.' }));
    if (!plain.ok || !told.ok) throw new Error('setup');
    expect(await api.getLook(plain.roomId, signal)).toEqual({
      ok: true,
      value: { roomId: plain.roomId, title: 'Armoury', source: 'mine' },
    });
    expect(await api.getLook(told.roomId, signal)).toEqual({
      ok: true,
      value: { roomId: told.roomId, title: 'Library', rawDescription: 'Shelves to the ceiling.', source: 'mine' },
    });
    expect(base.getLook).not.toHaveBeenCalled();
    expect(await api.getLook('r1', signal)).toEqual({
      ok: true,
      value: { roomId: 'r1', title: 'Square', source: 'map' },
    });
    expect(base.getLook).toHaveBeenCalledWith('r1', signal);
  });

  it('merges an added room into the published area, next to the room its exit leads to', async () => {
    const { api, store } = await setup();
    const added = await store.add('dsl', spec('Armoury'));
    if (!added.ok) throw new Error('setup');
    const area = await api.getArea('town', signal);
    if (!area.ok) throw new Error('expected the area');
    const rooms = buildIndex(area.value.map);
    expect(rooms.rooms.get(added.roomId)?.room.title).toBe('Armoury');
    expect(rooms.rooms.get(added.roomId)?.room.coords).toBeDefined();
    expect(rooms.rooms.get(added.roomId)?.subzoneId).toBe('s-annex');
    expect(area.value.versionId).toBe('v1');
  });

  it('remembers the merged area until the layer changes, then merges again', async () => {
    const { api, store, base } = await setup();
    await store.add('dsl', spec('Armoury'));
    const first = await api.getArea('town', signal);
    const second = await api.getArea('town', signal);
    expect(first.ok && second.ok && first.value === second.value).toBe(true);
    await store.add('dsl', spec('Stable'));
    const third = await api.getArea('town', signal);
    expect(third.ok && first.ok && third.value !== first.value).toBe(true);
    expect(third.ok && buildIndex(third.value.map).rooms.size).toBe(3);
    expect(base.state.areaCalls).toBe(3); // the published area is asked each time (the base client keeps its own copy)
  });

  it('opens an area only the layer has, from the layer alone', async () => {
    const { api, store } = await setup();
    await store.add(
      'dsl',
      spec('Pier', { place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' }, exits: {} }),
    );
    const area = await api.getArea('a-harbour', signal);
    expect(area.ok && [area.value.name, area.value.continentId, area.value.versionId]).toEqual([
      'Harbour',
      'c-isles',
      LAYER_VERSION_ID,
    ]);
    expect(area.ok && buildIndex(area.value.map).rooms.size).toBe(1);
  });

  it('answers the published error for an area neither side has, and for any other failure', async () => {
    const { api, store } = await setup();
    await store.add('dsl', spec('Armoury'));
    expect(await api.getArea('nowhere', signal)).toEqual({
      ok: false,
      error: { kind: 'http', status: 404, message: 'no such area' },
    });
    const offline = await setup({ getArea: async () => ({ ok: false, error: { kind: 'offline' } }) });
    await offline.store.add(
      'dsl',
      spec('Pier', { place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' }, exits: {} }),
    );
    expect(await offline.api.getArea('a-harbour', signal)).toEqual({ ok: false, error: { kind: 'offline' } });
  });

  it('adds the layer to the index: counts, a new area and a new continent, and marks an unpublished world as available', async () => {
    const { api, store } = await setup();
    await store.add('dsl', spec('Armoury'));
    await store.add(
      'dsl',
      spec('Pier', { place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' }, exits: {} }),
    );
    await store.add(
      'dsl',
      spec('Quay', { place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' }, exits: {} }),
    );
    const r = await api.getIndex(signal);
    if (!r.ok) throw new Error('expected the index');
    expect(r.value.areas.map((a) => [a.id, a.rooms])).toEqual([
      ['town', 2],
      ['a-harbour', 2],
    ]);
    expect(r.value.continents.map((c) => [c.id, c.name, c.areas, c.rooms])).toEqual([
      ['c1', 'Mainland', 1, 2],
      ['c-isles', 'Isles', 1, 2],
    ]);
    const none = await setup({
      getIndex: async () => ({ ok: true, value: { ...index, available: false, areas: [], continents: [] } }),
    });
    await none.store.add(
      'dsl',
      spec('Pier', { place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' }, exits: {} }),
    );
    const only = await none.api.getIndex(signal);
    expect(only.ok && only.value.available).toBe(true);
  });

  it('passes an index failure through', async () => {
    const { api } = await setup({ getIndex: async () => ({ ok: false, error: { kind: 'offline' } }) });
    expect(await api.getIndex(signal)).toEqual({ ok: false, error: { kind: 'offline' } });
  });

  it('adds the layer hits after the published ones in a search, and passes a failure through', async () => {
    const { api, store } = await setup();
    await store.add('dsl', spec('Square Annex'));
    const r = await api.search('square', signal);
    expect(r.ok && [r.value.total, r.value.results.map((h) => h.title)]).toEqual([2, ['Square', 'Square Annex']]);
    const unmatched = await api.search('zzz', signal);
    expect(unmatched.ok && unmatched.value.total).toBe(1);
    const down = await setup({ search: async () => ({ ok: false, error: { kind: 'offline' } }) });
    expect(await down.api.search('x', signal)).toEqual({ ok: false, error: { kind: 'offline' } });
  });

  it('lists the layer hits on the first page only, so that following the pages lists them once', async () => {
    const asked: (number | undefined)[] = [];
    const { api, store } = await setup({
      search: async (q, _signal, offset) => {
        asked.push(offset);
        return { ok: true, value: { versionId: 'v1', q, total: 101, results: [], nextOffset: offset ? null : 100 } };
      },
    });
    await store.add('dsl', spec('Square Annex'));
    const first = await api.search('square', signal);
    const second = await api.search('square', signal, 100);
    expect(asked).toEqual([0, 100]);
    expect(first.ok && [first.value.results.length, first.value.total, first.value.nextOffset]).toEqual([1, 102, 100]);
    expect(second.ok && [second.value.results.length, second.value.total, second.value.nextOffset]).toEqual([
      0,
      102,
      null,
    ]);
  });

  it('answers which area a layer room is in from the layer, and any other room from the published map', async () => {
    const { api, store } = await setup();
    const added = await store.add('dsl', spec('Armoury'));
    if (!added.ok) throw new Error('setup');
    expect(await api.getRoomArea(added.roomId, signal)).toEqual({
      ok: true,
      value: { roomId: added.roomId, areaId: 'town', areaName: 'Town' },
    });
    expect(await api.getRoomArea('r1', signal)).toEqual({
      ok: true,
      value: { roomId: 'r1', areaId: 'town', areaName: 'Town' },
    });
    expect((await api.getRoomArea('zz', signal)).ok).toBe(false);
  });

  it('hands the two route-fact calls to the published client as they are, and has none when it has none', async () => {
    const links = [{ areaId: 'a1', mapAreaId: 'town' }];
    const agent = { total: 0, areas: [] };
    const getAreaLinks = jest.fn(async function (this: unknown) {
      return { ok: true as const, value: links, self: this };
    });
    const getAreaMeta = jest.fn(async () => ({ ok: true as const, value: agent }));
    const { api, base, store } = await setup({ getAreaLinks, getAreaMeta } as Partial<WorldMapApi>);
    expect(await api.getAreaLinks!(signal)).toMatchObject({ ok: true, value: links, self: base });
    expect(await api.getAreaMeta!(signal)).toEqual({ ok: true, value: agent });
    expect(getAreaLinks).toHaveBeenCalledWith(signal);

    // a room the player added changes neither answer: the layer holds no area facts
    const added = await store.add('dsl', spec('Armoury'));
    if (!added.ok) throw new Error('setup');
    expect(await api.getAreaLinks!(signal)).toMatchObject({ ok: true, value: links });
    expect(await api.getAreaMeta!(signal)).toEqual({ ok: true, value: agent });

    const plain = await setup();
    expect(plain.api.getAreaLinks).toBeUndefined();
    expect(plain.api.getAreaMeta).toBeUndefined();
  });

  it('hands the approaches question to the published client as it is, and has none when it has none', async () => {
    const asked = { toArea: 'a1', sectors: [], kinds: [], avoidAreas: [], locked: false };
    const answer = { ok: true as const, value: { total: 1, approaches: [] } };
    const getApproaches = jest.fn(async () => answer);
    const { api, store } = await setup({ getApproaches } as Partial<WorldMapApi>);
    expect(await api.getApproaches!(asked, signal)).toBe(answer);
    expect(getApproaches).toHaveBeenCalledWith(asked, signal);

    // a room the player added does not change a suggestion
    const added = await store.add('dsl', spec('Armoury'));
    if (!added.ok) throw new Error('setup');
    expect(await api.getApproaches!(asked, signal)).toBe(answer);

    expect((await setup()).api.getApproaches).toBeUndefined();
  });

  it('hands the route question on, and does not pass on "no way" when the player has rooms of their own', async () => {
    const query = { from: 'r1', to: { rooms: ['r2'] }, sectors: [], kinds: [], avoidAreas: [], locked: false };
    const answers: unknown[] = [];
    const getRouteAreas = jest.fn(async () => answers.shift() as never);
    const { api, store } = await setup({ getRouteAreas } as Partial<WorldMapApi>);
    const ask = async (answer: unknown) => {
      answers.push(answer);
      return api.getRouteAreas!(query, signal);
    };
    const found = { ok: true, value: { found: true, areas: ['town'] } };
    const none = { ok: true, value: { found: false, areas: [] } };
    const failed = { ok: false, error: { kind: 'offline' } };
    expect(await ask(none)).toBe(none);
    expect(getRouteAreas).toHaveBeenCalledWith(query, signal);

    const added = await store.add('dsl', spec('Armoury'));
    if (!added.ok) throw new Error('setup');
    expect(await ask(found)).toBe(found);
    expect(await ask(failed)).toBe(failed);
    expect(await ask(none)).toMatchObject({ ok: false, error: { kind: 'http', status: 404 } });

    expect((await setup()).api.getRouteAreas).toBeUndefined();
  });
});

describe('withLayer and the player\'s portals', () => {
  const none = { ok: true as const, value: { found: false, areas: [] } };
  const query = { from: 'r1', to: { rooms: ['r2'] }, sectors: [], kinds: [], avoidAreas: [], locked: false };

  it('does not pass on "no way" when the player has a portal, and does when they have none', async () => {
    const base = fakeBase({ getRouteAreas: async () => none } as Partial<WorldMapApi>);
    const portals: { from: string }[] = [];
    const api = withLayer(base, createLayerStore(memoryKvStore()), 'dsl', { list: async () => portals as never });
    expect(await api.getRouteAreas!(query, signal)).toBe(none);
    portals.push({ from: 'r1' });
    expect(await api.getRouteAreas!(query, signal)).toMatchObject({ ok: false, error: { status: 404 } });
  });

  it('asks the published client for a page with the options given', async () => {
    const getArea = jest.fn(async () => ({ ok: false as const, error: { kind: 'offline' as const } }));
    const { api } = await setup({ getArea } as Partial<WorldMapApi>);
    await api.getArea('town', signal, { keep: false });
    expect(getArea).toHaveBeenCalledWith('town', signal, { keep: false });
  });
});

it('passes the published routes through, and has none to offer when the site\'s client has none', async () => {
  const answer = { ok: true as const, value: [] };
  const getRoutes = jest.fn(async () => answer);
  const store = createLayerStore(memoryKvStore());
  expect(await withLayer({ getRoutes } as unknown as WorldMapApi, store, 'dsl').getRoutes!(signal)).toBe(answer);
  expect(withLayer({} as WorldMapApi, store, 'dsl').getRoutes).toBeUndefined();
});
