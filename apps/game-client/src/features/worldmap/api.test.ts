import { createWorldMapApi, type WorldMapApi } from './api';

const BASE = 'https://site.test';

type Reply = { status?: number; body?: unknown; jsonThrows?: boolean; reject?: Error };

/** A fetch that answers from a list, in order, and records every call. */
function fakeFetch(replies: Reply[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const reply = replies.shift() ?? { status: 500, body: { error: 'unexpected call' } };
    if (reply.reject) throw reply.reject;
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => {
        if (reply.jsonThrows) throw new SyntaxError('bad json');
        return reply.body;
      },
    } as unknown as Response;
  });
  return { fn: fn as unknown as typeof fetch, calls, remaining: () => replies.length };
}

const signal = () => new AbortController().signal;

const indexBody = {
  available: true,
  versionId: 'v1',
  publishedAt: '2026-11-08',
  credits: ['Azah'],
  continents: [{ id: 'c1', name: 'Althainia', areas: 1, rooms: 2 }],
  areas: [{ id: 'town', name: 'Old Town', continentId: 'c1', rooms: 2 }],
};

const room = (id: string, title: string) => ({ id, title, exits: {}, sources: [] });

function page(
  areaId: string,
  rooms: ReturnType<typeof room>[],
  nextOffset: number | null,
  extra: { versionId?: string; subzoneId?: string; links?: unknown[] } = {},
) {
  return {
    versionId: extra.versionId ?? 'v1',
    area: {
      id: areaId,
      name: 'Old Town',
      continentId: 'c1',
      placement: null,
      subzones: [{ id: extra.subzoneId ?? 'main', name: 'Main', kind: 'consistent', rooms }],
    },
    links: extra.links ?? [],
    offset: 0,
    shown: rooms.length,
    total: 2,
    nextOffset,
    credits: ['Azah'],
  };
}

function make(
  replies: Reply[],
  extra: { now?: () => number; freshnessMs?: number } = {},
): { api: WorldMapApi; calls: ReturnType<typeof fakeFetch>['calls']; remaining: () => number } {
  const f = fakeFetch(replies);
  return {
    api: createWorldMapApi({ baseUrl: `${BASE}/`, fetchFn: f.fn, ...extra }),
    calls: f.calls,
    remaining: f.remaining,
  };
}

describe('getIndex', () => {
  it('reads the index from the site, with the trailing slash of the base ignored', async () => {
    const { api, calls } = make([{ body: indexBody }]);
    const r = await api.getIndex(signal());
    expect(r).toEqual({
      ok: true,
      value: expect.objectContaining({
        available: true,
        versionId: 'v1',
        credits: ['Azah'],
        publishedAt: '2026-11-08',
      }),
    });
    expect(calls[0].url).toBe(`${BASE}/api/world-map/index`);
    expect((calls[0].init.headers as Record<string, string>).Accept).toBe('application/json');
    expect(calls[0].init.cache).toBeUndefined();
  });

  it('keeps the revision of an area when it is a hash, and drops one that is not', async () => {
    const area = (id: string, rev: unknown) => ({ id, name: id, continentId: 'c1', rooms: 1, rev });
    const { api } = make([
      { body: { ...indexBody, areas: [area('a1', 'a1b2c3d4e5f60718'), area('a2', 'NOT A HASH'), area('a3', 7), area('a4', undefined)] } },
    ]);
    const r = await api.getIndex(signal());
    expect(r.ok && r.value.areas.map((a) => a.rev)).toEqual(['a1b2c3d4e5f60718', undefined, undefined, undefined]);
    expect(r.ok && r.value.areas.map((a) => 'rev' in a)).toEqual([true, false, false, false]);
  });

  it('keeps the named parts of an area that are whole, and drops the rest', async () => {
    const hill = { id: 'a1', name: 'Hill', continentId: 'c1', rooms: 3 };
    const works = { id: 's1', name: 'The Works', rooms: 2 };
    const damaged = [null, 's', { id: 's2', name: '', rooms: 1 }, { id: 3, name: 'x', rooms: 1 }, { id: '', name: 'x', rooms: 1 }, { id: 's4', name: 'Empty', rooms: 0 }];
    const { api } = make([
      {
        body: {
          available: true,
          versionId: 'v1',
          areas: [{ ...hill, subzones: [works, ...damaged] }, { ...hill, id: 'a2', subzones: 'no' }, { ...hill, id: 'a3' }, { ...hill, id: 'a4', subzones: [null] }],
        },
      },
    ]);
    const r = await api.getIndex(signal());
    if (!r.ok) throw new Error('expected the index');
    expect(r.value.areas[0].subzones).toEqual([works]);
    for (const area of r.value.areas.slice(1)) expect(area).not.toHaveProperty('subzones');
  });

  it('accepts an empty index (nothing published) without credits or lists', async () => {
    const { api } = make([{ body: { available: false, versionId: 'none' } }]);
    const r = await api.getIndex(signal());
    expect(r).toEqual({
      ok: true,
      value: {
        available: false,
        versionId: 'none',
        publishedAt: undefined,
        credits: [],
        continents: [],
        areas: [],
        areaLinks: [],
      },
    });
  });

  it.each([
    ['not an object', 'text'],
    ['an array', []],
    ['available not a boolean', { ...indexBody, available: 'yes' }],
    ['no version id', { ...indexBody, versionId: 5 }],
    ['a continent without a name', { ...indexBody, continents: [{ id: 'c1', areas: 1, rooms: 1 }] }],
    ['an area with a numeric id', { ...indexBody, areas: [{ id: 3, name: 'x', continentId: 'c1', rooms: 1 }] }],
  ])('refuses %s as invalid', async (_name, body) => {
    const { api } = make([{ body }]);
    expect(await api.getIndex(signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it("keeps the site's own error text for a refusal, cut to 200 characters", async () => {
    const { api } = make([{ status: 500, body: { error: 'x'.repeat(300) } }]);
    const r = await api.getIndex(signal());
    expect(r.ok).toBe(false);
    if (!r.ok && r.error.kind === 'http') {
      expect(r.error.status).toBe(500);
      expect(r.error.message).toHaveLength(200);
    } else throw new Error('expected an http error');
  });

  it('says what the status was when the refusal has no usable body', async () => {
    const { api } = make([{ status: 503, jsonThrows: true }]);
    expect(await api.getIndex(signal())).toEqual({
      ok: false,
      error: { kind: 'http', status: 503, message: 'The server answered 503.' },
    });
  });

  it('is invalid when a 200 is not JSON', async () => {
    const { api } = make([{ jsonThrows: true }]);
    expect(await api.getIndex(signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('is offline when the request cannot be made', async () => {
    const { api } = make([{ reject: new TypeError('Failed to fetch') }]);
    expect(await api.getIndex(signal())).toEqual({ ok: false, error: { kind: 'offline' } });
  });

  it('answers aborted, not offline, when the caller cancelled', async () => {
    const controller = new AbortController();
    const abortError = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
    const { api } = make([{ reject: abortError }, { reject: new TypeError('x') }]);
    expect(await api.getIndex(controller.signal)).toEqual({ ok: false, error: { kind: 'aborted' } });
    controller.abort();
    expect(await api.getIndex(controller.signal)).toEqual({ ok: false, error: { kind: 'aborted' } });
  });

  it('answers aborted when the cancel arrives while the body is being read', async () => {
    const controller = new AbortController();
    const fetchFn = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      },
    })) as unknown as typeof fetch;
    const api = createWorldMapApi({ baseUrl: BASE, fetchFn });
    expect(await api.getIndex(controller.signal)).toEqual({ ok: false, error: { kind: 'aborted' } });
  });
});

describe('the continent picture’s part of the index', () => {
  it('keeps a usable placement and the documented exits between areas, and drops the rest without failing', async () => {
    const area = (id: string, placement: unknown) => ({ id, name: id, continentId: 'c', rooms: 1, placement });
    const link = { from: 'a', to: 'b', dir: 'N', count: 1 };
    const { api } = make([
      {
        body: {
          available: true,
          versionId: 'v1',
          continents: [],
          areas: [
            area('a', { x: 1, y: 2, w: 3, h: 4 }),
            area('b', { x: 1, y: 2, w: 0 }),
            area('c', { x: 'one', y: 2 }),
            area('d', null),
          ],
          areaLinks: [link, { ...link, dir: 'sideways' }, { ...link, count: '1' }, { from: 'a' }, null],
        },
      },
      { body: { available: true, versionId: 'v2', continents: [], areas: [], areaLinks: 'none' } },
    ]);
    const first = await api.getIndex(signal());
    expect(first.ok && first.value.areas.map((a) => a.placement)).toEqual([
      { x: 1, y: 2, w: 3, h: 4 },
      { x: 1, y: 2 },
      null,
      null,
    ]);
    expect(first.ok && first.value.areaLinks).toEqual([link]);
    const second = await api.getIndex(signal());
    expect(second.ok && second.value.areaLinks).toEqual([]);
  });

  it('keeps a placement written with decimals (free placement) exactly as the site sent it, and still drops a box with no size', async () => {
    const { api } = make([
      {
        body: {
          available: true,
          versionId: 'v1',
          continents: [{ id: 'c', name: 'C', areas: 1, rooms: 1, placement: { x: -0.5, y: 0.25, w: 4.5, h: 3 } }],
          areas: [{ id: 'a', name: 'a', continentId: 'c', rooms: 1, placement: { x: 0.5, y: 1.25, w: 2.25, h: 1.5 } }],
          areaLinks: [],
        },
      },
    ]);
    const r = await api.getIndex(signal());
    expect(r.ok && r.value.continents[0].placement).toEqual({ x: -0.5, y: 0.25, w: 4.5, h: 3 });
    expect(r.ok && r.value.areas[0].placement).toEqual({ x: 0.5, y: 1.25, w: 2.25, h: 1.5 });
  });

  it('keeps a continent\u2019s placement only when it is a box the renderer can draw', async () => {
    const c = (id: string, placement?: unknown) => ({ id, name: id, areas: 0, rooms: 1, ...(placement === undefined ? {} : { placement }) });
    const { api } = make([
      {
        body: {
          available: true,
          versionId: 'v1',
          continents: [c('a', { x: 1, y: 2, w: 3, h: 4 }), c('b', { x: 'one', y: 2 }), c('c', null), c('d'), c('e', { x: -2, y: 0, h: -1 })],
          areas: [],
        },
      },
    ]);
    const r = await api.getIndex(signal());
    expect(r.ok && r.value.continents.map((x) => [x.id, x.placement])).toEqual([
      ['a', { x: 1, y: 2, w: 3, h: 4 }],
      ['b', undefined],
      ['c', undefined],
      ['d', undefined],
      ['e', { x: -2, y: 0 }],
    ]);
    expect(r.ok && 'placement' in r.value.continents[1]).toBe(false);
  });
});

describe('search', () => {
  it('asks for a later page by its offset and says where the next one starts', async () => {
    const page = (nextOffset: unknown) => ({ body: { versionId: 'v1', q: 'ro', total: 250, results: [], nextOffset } });
    const { api, calls } = make([page(200), page(null), page(-1), page('300')]);
    const next = async (offset: number) => {
      const r = await api.search('ro', signal(), offset);
      return r.ok ? r.value.nextOffset : 'failed';
    };
    expect(await next(100)).toBe(200);
    expect(await next(200)).toBeNull();
    expect(await next(0)).toBeNull();
    expect(await next(0)).toBeNull();
    expect(calls.map((c) => c.url.replace(`${BASE}/api/world-map/`, ''))).toEqual([
      'search?q=ro&limit=100&offset=100',
      'search?q=ro&limit=100&offset=200',
      'search?q=ro&limit=100',
      'search?q=ro&limit=100',
    ]);
  });

  it('asks for the title, encoded, with the largest page', async () => {
    const { api, calls } = make([
      {
        body: {
          versionId: 'v1',
          q: 'Mill & Road',
          total: 1,
          results: [{ roomId: 'r1', title: 'Mill & Road', areaId: 'town', areaName: 'Old Town', subzoneId: 'main' }],
        },
      },
    ]);
    const r = await api.search('Mill & Road', signal());
    expect(calls[0].url).toBe(`${BASE}/api/world-map/search?q=Mill%20%26%20Road&limit=100`);
    expect(r.ok && r.value.results[0].roomId).toBe('r1');
  });

  it.each([
    ['no results list', { versionId: 'v1', q: 'x', total: 0 }],
    [
      'a result without an area',
      { versionId: 'v1', q: 'x', total: 1, results: [{ roomId: 'r1', title: 't', areaName: 'A', subzoneId: 's' }] },
    ],
    ['a total that is not a number', { versionId: 'v1', q: 'x', total: '1', results: [] }],
  ])('refuses %s', async (_n, body) => {
    const { api } = make([{ body }]);
    expect(await api.search('x', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('passes an offline failure through', async () => {
    const { api } = make([{ reject: new TypeError('x') }]);
    expect(await api.search('x', signal())).toEqual({ ok: false, error: { kind: 'offline' } });
  });
});

describe('getArea', () => {
  it('keeps the positions of rooms between cells (free placement) as the site sent them, floor and all', async () => {
    const between = { ...room('r1', 'Square'), coords: { x: 1.5, y: 0.25, z: 2 } };
    const { api } = make([{ body: page('town', [between], null, { links: [] }) }]);
    const r = await api.getArea('town', signal());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.map.continents[0].areas[0].subzones[0].rooms[0].coords).toEqual({ x: 1.5, y: 0.25, z: 2 });
  });

  it('joins the pages of an area into one map file and asks for the next offset', async () => {
    const link = {
      id: 'l1',
      from: 'r1',
      dir: 'E',
      to: 'r2',
      state: 'confirmed',
      confidence: 1,
      offPage: false,
      traversals: 0,
      reverse: false,
    };
    const { api, calls } = make([
      { body: page('town', [room('r1', 'Square')], 300, { links: [link] }) },
      { body: page('town', [room('r2', 'Road')], null, { links: [] }) },
    ]);
    const r = await api.getArea('town', signal());
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/api/world-map/area/town?limit=300&offset=0`,
      `${BASE}/api/world-map/area/town?limit=300&offset=300`,
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      id: 'town',
      name: 'Old Town',
      continentId: 'c1',
      versionId: 'v1',
      credits: ['Azah'],
    });
    const area = r.value.map.continents[0].areas[0];
    expect(area.subzones).toHaveLength(1); // the same subzone on both pages is one subzone
    expect(area.subzones[0].rooms.map((x) => x.id)).toEqual(['r1', 'r2']);
    expect(r.value.map.links).toEqual([link]);
  });

  it('keeps different subzones of different pages apart', async () => {
    const { api } = make([
      { body: page('town', [room('r1', 'A')], 300, { subzoneId: 'one' }) },
      { body: page('town', [room('r2', 'B')], null, { subzoneId: 'two' }) },
    ]);
    const r = await api.getArea('town', signal());
    expect(r.ok && r.value.map.continents[0].areas[0].subzones.map((s) => s.id)).toEqual(['one', 'two']);
  });

  it('reads an area once and reuses it', async () => {
    const { api, calls } = make([{ body: page('town', [room('r1', 'A')], null) }]);
    const first = await api.getArea('town', signal());
    const second = await api.getArea('town', signal());
    expect(calls).toHaveLength(1);
    expect(first.ok && second.ok && second.value).toBe(first.ok && first.value);
  });

  it('does not remember an area it was told not to keep, and still serves one it holds', async () => {
    const { api, calls } = make([{ body: page('town', [room('r1', 'A')], null) }, { body: page('town', [room('r1', 'A')], null) }, { body: page('town', [room('r1', 'A')], null) }]);
    const passing = await api.getArea('town', signal(), { keep: false });
    expect(passing.ok).toBe(true);
    const again = await api.getArea('town', signal(), { keep: false });
    expect(again.ok).toBe(true);
    expect(calls).toHaveLength(2);
    const kept = await api.getArea('town', signal());
    const reused = await api.getArea('town', signal(), { keep: false });
    expect(calls).toHaveLength(3);
    expect(kept.ok && reused.ok && reused.value).toBe(kept.ok && kept.value);
  });

  it.each([['Upper'], ['has space'], ['../x'], [''], ['a'.repeat(65) + '!']])(
    'refuses the id %j without asking the site',
    async (id) => {
      const { api, calls } = make([]);
      expect(await api.getArea(id, signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
      expect(calls).toHaveLength(0);
    },
  );

  it('is invalid when the answer is for another area, or not the page shape', async () => {
    expect(await make([{ body: page('other', [room('r1', 'A')], null) }]).api.getArea('town', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(await make([{ body: { versionId: 'v1' } }]).api.getArea('town', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(await make([{ body: { ...page('town', [], null), nextOffset: 0 } }]).api.getArea('town', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(
      await make([
        {
          body: {
            ...page('town', [], null),
            area: {
              id: 'town',
              name: 'x',
              continentId: 'c',
              placement: null,
              subzones: [{ id: 's', name: 'S', kind: 'consistent', rooms: [5] }],
            },
          },
        },
      ]).api.getArea('town', signal()),
    ).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('is invalid when the area has no continent id, and accepts a page without credits', async () => {
    const noContinent = page('town', [], null);
    delete (noContinent.area as Partial<typeof noContinent.area>).continentId;
    expect(await make([{ body: noContinent }]).api.getArea('town', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    const noCredits = { ...page('town', [room('r1', 'A')], null), credits: undefined };
    const r = await make([{ body: noCredits }]).api.getArea('town', signal());
    expect(r.ok && r.value.credits).toEqual([]);
  });

  it('uses the global fetch when none is given', async () => {
    const original = globalThis.fetch;
    const spy = jest.fn(async () => ({ ok: true, status: 200, json: async () => indexBody }) as unknown as Response);
    globalThis.fetch = spy as unknown as typeof fetch;
    try {
      const api = createWorldMapApi({ baseUrl: BASE });
      expect((await api.getIndex(signal())).ok).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('is invalid when the site published a new version between two pages', async () => {
    const { api } = make([
      { body: page('town', [room('r1', 'A')], 300, { versionId: 'v1' }) },
      { body: page('town', [room('r2', 'B')], null, { versionId: 'v2' }) },
    ]);
    expect(await api.getArea('town', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('is invalid when the paging does not move forward', async () => {
    const { api } = make([
      { body: page('town', [room('r1', 'A')], 300) },
      { body: page('town', [room('r2', 'B')], 300) },
    ]);
    expect(await api.getArea('town', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('stops a server that never finishes its paging', async () => {
    let offset = 0;
    const fetchFn = jest.fn(async () => {
      offset += 300;
      return {
        ok: true,
        status: 200,
        json: async () => page('town', [room(`r${offset}`, 'A')], offset),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const api = createWorldMapApi({ baseUrl: BASE, fetchFn });
    expect(await api.getArea('town', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
    expect((fetchFn as unknown as jest.Mock).mock.calls.length).toBe(400);
  });

  it('passes a failure on the second page through and caches nothing', async () => {
    const { api, calls } = make([
      { body: page('town', [room('r1', 'A')], 300) },
      { reject: new TypeError('x') },
      { body: page('town', [room('r1', 'A')], null) },
    ]);
    expect(await api.getArea('town', signal())).toEqual({ ok: false, error: { kind: 'offline' } });
    const again = await api.getArea('town', signal());
    expect(again.ok).toBe(true);
    expect(calls).toHaveLength(3);
  });
});

describe('getRoomArea', () => {
  const body = (roomId: string, areaId = 'forest') => ({ versionId: 'v1', roomId, areaId, areaName: 'Deep Forest' });

  it('asks which area a room is in, encoded, and returns it', async () => {
    const { api, calls } = make([{ body: body('az.1:b') }]);
    const r = await api.getRoomArea('az.1:b', signal());
    expect(calls[0].url).toBe(`${BASE}/api/world-map/room/az.1%3Ab`);
    expect(r).toEqual({ ok: true, value: { roomId: 'az.1:b', areaId: 'forest', areaName: 'Deep Forest' } });
  });

  it('remembers the answer, and forgets it when the site restarted', async () => {
    let t = 0;
    const { api, calls } = make(
      [
        { body: { ok: true, startedAt: 'T1' } },
        { body: body('r1') },
        { body: { ok: true, startedAt: 'T2' } },
        { body: body('r1') },
      ],
      { now: () => t, freshnessMs: 1000 },
    );
    await api.checkFresh(signal());
    await api.getRoomArea('r1', signal());
    await api.getRoomArea('r1', signal());
    expect(calls).toHaveLength(2); // the health check and one room request
    t = 5000;
    await api.checkFresh(signal());
    await api.getRoomArea('r1', signal());
    expect(calls).toHaveLength(4);
    expect(calls[3].init.cache).toBe('reload');
  });

  it.each([[''], ['UPPER'], ['has space'], ['../x'], ['-lead'], ['a'.repeat(65)]])(
    'refuses the id %j without a request',
    async (id) => {
      const { api, calls } = make([]);
      expect(await api.getRoomArea(id, signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
      expect(calls).toHaveLength(0);
    },
  );

  it('is invalid for an answer about another room, a bad area id, or not the shape', async () => {
    expect(await make([{ body: body('other') }]).api.getRoomArea('r1', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(await make([{ body: body('r1', 'Bad Area') }]).api.getRoomArea('r1', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(await make([{ body: { roomId: 'r1', areaId: 'forest' } }]).api.getRoomArea('r1', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(await make([{ body: 'text' }]).api.getRoomArea('r1', signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
  });

  it('passes a 404, offline and a cancelled call through, and caches none of them', async () => {
    const { api } = make([
      { status: 404, body: { error: 'No such room in the world map.' } },
      { reject: new TypeError('x') },
      { body: body('r1') },
    ]);
    expect(await api.getRoomArea('r1', signal())).toEqual({
      ok: false,
      error: { kind: 'http', status: 404, message: 'No such room in the world map.' },
    });
    expect(await api.getRoomArea('r1', signal())).toEqual({ ok: false, error: { kind: 'offline' } });
    expect((await api.getRoomArea('r1', signal())).ok).toBe(true);
  });
});

describe('checkFresh', () => {
  const health = (startedAt: string): Reply => ({ body: { ok: true, startedAt, version: '1' } });

  it('asks /api/health, not more often than the interval, and keeps the areas while the site has not restarted', async () => {
    let t = 0;
    const { api, calls } = make([health('T1'), { body: page('town', [room('r1', 'A')], null) }, health('T1')], {
      now: () => t,
      freshnessMs: 1000,
    });
    await api.checkFresh(signal());
    await api.getArea('town', signal());
    t = 500;
    await api.checkFresh(signal()); // too soon: no request
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/api/health`,
      `${BASE}/api/world-map/area/town?limit=300&offset=0`,
    ]);
    t = 2000;
    await api.checkFresh(signal());
    await api.getArea('town', signal());
    expect(calls).toHaveLength(3); // the health call only: the area is still in memory
  });

  it('drops the areas when the site restarted and fetches each URL past the browser cache once', async () => {
    let t = 0;
    const { api, calls } = make(
      [
        health('T1'),
        { body: page('town', [room('r1', 'A')], null) },
        health('T2'),
        { body: page('town', [room('r1', 'A')], null) },
        { body: indexBody },
        { body: indexBody },
      ],
      { now: () => t, freshnessMs: 1000 },
    );
    await api.checkFresh(signal());
    await api.getArea('town', signal());
    expect(calls[1].init.cache).toBeUndefined(); // before any restart the browser's own cache rules apply
    t = 2000;
    await api.checkFresh(signal());
    await api.getArea('town', signal());
    expect(calls[3].init.cache).toBe('reload'); // refetched
    await api.getIndex(signal());
    await api.getIndex(signal());
    expect(calls[4].init.cache).toBe('reload');
    expect(calls[5].init.cache).toBeUndefined(); // only the first fetch of a URL after a restart
  });

  it.each([
    ['health unreachable', { reject: new TypeError('x') }],
    ['health refused', { status: 503, body: {} }],
    ['health not JSON', { jsonThrows: true }],
    ['health without startedAt', { body: { ok: true } }],
  ] as [string, Reply][])('ignores a failing health check (%s) and keeps what it has', async (_n, reply) => {
    let t = 0;
    const { api, calls } = make([health('T1'), { body: page('town', [room('r1', 'A')], null) }, reply], {
      now: () => t,
      freshnessMs: 1000,
    });
    await api.checkFresh(signal());
    await api.getArea('town', signal());
    t = 5000;
    await expect(api.checkFresh(signal())).resolves.toBeUndefined();
    await api.getArea('town', signal());
    expect(calls).toHaveLength(3);
  });
});

describe('mapPrefix (the route of another world, given only by a local-only module)', () => {
  const sandbox = (replies: Reply[]) => {
    const f = fakeFetch(replies);
    return { ...f, api: createWorldMapApi({ baseUrl: BASE, mapPrefix: '/api/world-map/other', fetchFn: f.fn }) };
  };

  it('asks every route of the map under the prefix', async () => {
    const { api, calls } = sandbox([
      { body: indexBody },
      { body: { versionId: 'v1', q: 'x', total: 0, offset: 0, shown: 0, nextOffset: null, results: [] } },
      { body: { versionId: 'v1', roomId: 'r1', areaId: 'town', areaName: 'Old Town' } },
      { body: page('town', [room('a', 'Hall'), room('b', 'Study')], null) },
    ]);
    await api.getIndex(signal());
    await api.search('x', signal());
    await api.getRoomArea('r1', signal());
    await api.getArea('town', signal());
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/api/world-map/other/index`,
      `${BASE}/api/world-map/other/search?q=x&limit=100`,
      `${BASE}/api/world-map/other/room/r1`,
      expect.stringMatching(/^https:\/\/site\.test\/api\/world-map\/other\/area\/town\?limit=300&offset=0$/),
    ]);
  });
});

describe('getArea: the rooms past the edge', () => {
  const beyond = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    title: 'Past',
    areaName: 'Far Wood',
    ...extra,
  });

  it('joins them across pages, each room once, leaving out entries that are not as documented', async () => {
    const { api } = make([
      {
        body: {
          ...page('town', [room('r1', 'A')], 1),
          beyond: [
            beyond('x1', {
              continentName: 'Elsewhere',
              areaId: 'wood',
              next: [{ dir: 'N', title: 'On' }, { dir: 'sideways', title: 'No' }, 7],
            }),
            { id: 'x2', title: 'No area name' },
            'nonsense',
          ],
        },
      },
      {
        body: { ...page('town', [room('r2', 'B')], null), beyond: [beyond('x1'), beyond('x3', { continentName: 4 })] },
      },
    ]);
    const r = await api.getArea('town', signal());
    expect(r.ok && r.value.beyond).toEqual([
      { id: 'x1', title: 'Past', areaName: 'Far Wood', next: [] },
      { id: 'x3', title: 'Past', areaName: 'Far Wood', next: [] },
    ]);
  });

  it('keeps the continent name and the rooms further on, and is empty from a site that sends none', async () => {
    const { api } = make([
      {
        body: {
          ...page('town', [room('r1', 'A')], null),
          beyond: [beyond('x1', { continentName: 'Elsewhere', next: [{ dir: 'N', title: 'On' }] })],
        },
      },
      { body: page('hall', [room('h1', 'H')], null) },
    ]);
    const first = await api.getArea('town', signal());
    expect(first.ok && first.value.beyond).toEqual([
      { id: 'x1', title: 'Past', areaName: 'Far Wood', continentName: 'Elsewhere', next: [{ dir: 'N', title: 'On' }] },
    ]);
    const second = await api.getArea('hall', signal());
    expect(second.ok && second.value.beyond).toEqual([]);
  });
});

describe('getArea: exits by a typed command', () => {
  const typed = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    from: 'r1',
    command: 'enter tempest',
    to: 'r2',
    state: 'confirmed',
    confidence: 0.9,
    offPage: false,
    traversals: 12,
    ...extra,
  });

  it('joins them across pages, each once by id, and puts them on the map file', async () => {
    const { api } = make([
      { body: { ...page('town', [room('r1', 'A')], 1), typedLinks: [typed('t1'), typed('t2', { command: "enter dragon's gate" })] } },
      { body: { ...page('town', [room('r2', 'B')], null), typedLinks: [typed('t2', { command: "enter dragon's gate" }), typed('t3', { to: null, state: 'unknown-target' })] } },
    ]);
    const r = await api.getArea('town', signal());
    expect(r.ok && (r.value.map as { typedLinks?: { id: string; command: string; to: string | null }[] }).typedLinks?.map((l) => [l.id, l.command, l.to])).toEqual([
      ['t1', 'enter tempest', 'r2'],
      ['t2', "enter dragon's gate", 'r2'],
      ['t3', 'enter tempest', null],
    ]);
  });

  it('leaves the field off the map when the site sends none, sends an empty list or sends something that is not a list', async () => {
    const { api } = make([
      { body: page('a', [room('r1', 'A')], null) },
      { body: { ...page('b', [room('r1', 'A')], null), typedLinks: [] } },
      { body: { ...page('c', [room('r1', 'A')], null), typedLinks: 'enter tempest' } },
    ]);
    for (const id of ['a', 'b', 'c']) {
      const r = await api.getArea(id, signal());
      expect(r.ok && 'typedLinks' in r.value.map).toBe(false);
    }
  });

  it('drops an entry that is not as documented without failing the area, and keeps the good ones', async () => {
    const { api } = make([
      {
        body: {
          ...page('town', [room('r1', 'A')], null),
          typedLinks: [
            typed('good'),
            'enter tempest',
            typed('Bad Id'),
            typed('bad-from', { from: 7 }),
            typed('bad-command', { command: 'Enter Tempest' }),
            typed('long-command', { command: 'enter ' + 'a'.repeat(80) }),
            typed('no-command', { command: undefined }),
            typed('bad-state', { state: 'maybe' }),
            typed('bad-offpage', { offPage: 'no' }),
            typed('bad-to', { to: 'Not An Id' }),
            typed('target-with-unknown-state', { state: 'unknown-target' }),
            typed('no-target-with-confirmed-state', { to: null }),
            typed('odd-numbers', { confidence: 5, traversals: -2 }),
          ],
        },
      },
    ]);
    const r = await api.getArea('town', signal());
    const kept = r.ok ? (r.value.map as { typedLinks?: { id: string; confidence: number; traversals: number }[] }).typedLinks : undefined;
    expect(kept?.map((l) => l.id)).toEqual(['good', 'odd-numbers']);
    expect(kept?.[1]).toMatchObject({ confidence: 0, traversals: 0 }); // a number out of range is not trusted
    expect(kept?.[0]).toMatchObject({ confidence: 0.9, traversals: 12 });
  });
});

describe('getLook', () => {
  const observed = {
    roomId: 'az1',
    title: 'Gate',
    rawTitle: 'T',
    rawDescription: 'D',
    exitsLine: 'E',
    source: 'observed',
  };

  it('reads a room’s text and asks again the next time', async () => {
    const { api, calls } = make([
      { body: observed },
      { body: { roomId: 'az1', title: 'Gate', source: 'map', extra: 1 } },
    ]);
    expect(await api.getLook('az1', signal())).toEqual({ ok: true, value: observed });
    expect(calls[0].url).toBe(`${BASE}/api/world-map/room/az1/look`);
    expect(await api.getLook('az1', signal())).toEqual({
      ok: true,
      value: { roomId: 'az1', title: 'Gate', source: 'map' },
    });
    expect(calls).toHaveLength(2);
  });

  it.each([
    ['another room', { ...observed, roomId: 'az2' }],
    ['no title', { ...observed, title: 3 }],
    ['an unknown source', { ...observed, source: 'mine' }],
    ['not an object', []],
  ])('rejects %s', async (_what, body) => {
    const { api } = make([{ body }]);
    expect(await api.getLook('az1', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('does not send an id that is not a room id, and passes the site’s refusal on', async () => {
    const { api, calls } = make([{ status: 404, body: { error: 'No such room.' } }]);
    expect(await api.getLook('../x', signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
    expect(calls).toHaveLength(0);
    expect(await api.getLook('az1', signal())).toEqual({
      ok: false,
      error: { kind: 'http', status: 404, message: 'No such room.' },
    });
  });
});

describe('getAreaLinks', () => {
  const links = (api: WorldMapApi, s: AbortSignal = signal()) => api.getAreaLinks!(s);

  it('reads the rows that name a map area, drops the damaged ones and remembers the answer', async () => {
    const { api, calls } = make([
      {
        body: {
          links: [
            { areaId: 'a1', mapAreaId: 'town', mapAreaName: 'Old Town', extra: 1 },
            { areaId: 'a2', mapAreaId: 'wood' },
            { areaId: 'a3' },
            { areaId: 'a4', mapAreaId: '../x' },
            { mapAreaId: 'town' },
            'junk',
          ],
        },
      },
    ]);
    const expected = {
      ok: true,
      value: [
        { areaId: 'a1', mapAreaId: 'town', mapAreaName: 'Old Town' },
        { areaId: 'a2', mapAreaId: 'wood' },
      ],
    };
    expect(await links(api)).toEqual(expected);
    expect(await links(api)).toEqual(expected);
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/api/world-map/area-links`]);
  });

  it.each([
    ['no links list', { body: { links: 'x' } }],
    ['not an object', { body: [] }],
  ] as [string, Reply][])('rejects an answer with %s', async (_n, reply) => {
    const { api } = make([reply]);
    expect(await links(api)).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('passes the site’s refusal, being offline and an abort on', async () => {
    const refused = make([{ status: 404, body: { error: 'No links here.' } }]);
    expect(await links(refused.api)).toEqual({
      ok: false,
      error: { kind: 'http', status: 404, message: 'No links here.' },
    });
    const offline = make([{ reject: new TypeError('x') }]);
    expect(await links(offline.api)).toEqual({ ok: false, error: { kind: 'offline' } });
    const controller = new AbortController();
    const aborted = make([{ reject: Object.assign(new Error('x'), { name: 'AbortError' }) }]);
    controller.abort();
    expect(await links(aborted.api, controller.signal)).toEqual({ ok: false, error: { kind: 'aborted' } });
  });

  it('asks again after the site restarted', async () => {
    let t = 0;
    const row = { areaId: 'a1', mapAreaId: 'town' };
    const { api, calls } = make(
      [
        { body: { ok: true, startedAt: 'T1' } },
        { body: { links: [row] } },
        { body: { ok: true, startedAt: 'T2' } },
        { body: { links: [] } },
      ],
      { now: () => t, freshnessMs: 1000 },
    );
    await api.checkFresh(signal());
    expect(await links(api)).toEqual({ ok: true, value: [row] });
    t = 2000;
    await api.checkFresh(signal());
    expect(await links(api)).toEqual({ ok: true, value: [] });
    expect(calls).toHaveLength(4);
  });
});

describe('getAreaMeta', () => {
  const meta = (api: WorldMapApi, s: AbortSignal = signal()) => api.getAreaMeta!(s);
  const agentArea = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `Area ${id}`, ...extra });

  it('reads the areas with their flags and gateposts, and drops what is damaged', async () => {
    const { api, calls } = make([
      {
        body: {
          total: 5,
          nextOffset: null,
          areas: [
            agentArea('a1', {
              flags: ['IsKingdom', 7, 'IsDangerous'],
              gateposts: [
                { name: 'Gate One', recommendedLevel: 20, notes: 'n'.repeat(400) },
                { name: '  ' },
                { name: 'Gate Two', recommendedLevel: 'high' },
                'junk',
              ],
            }),
            agentArea('a2'),
            agentArea('a3', { flags: 'IsKingdom', gateposts: 'x' }),
            { id: 'a4' },
            'junk',
          ],
        },
      },
    ]);
    const r = await meta(api);
    expect(r).toEqual({
      ok: true,
      value: {
        total: 5,
        areas: [
          // a flag list with a non-string in it is not trusted at all
          {
            id: 'a1',
            name: 'Area a1',
            flags: [],
            gateposts: [{ name: 'Gate One', recommendedLevel: 20, notes: 'n'.repeat(300) }, { name: 'Gate Two' }],
          },
          { id: 'a2', name: 'Area a2', flags: [], gateposts: [] },
          { id: 'a3', name: 'Area a3', flags: [], gateposts: [] },
        ],
      },
    });
    expect(calls.map((c) => c.url)).toEqual([`${BASE}/api/agent/areas?limit=500`]);
    await meta(api);
    expect(calls).toHaveLength(1);
  });

  it('reads what the site has seen of gates, and trusts none of it when it is damaged', async () => {
    const good = { attempts: 4, successes: 3, castSectors: { ocean: 3, ignored: 0, odd: 'x', half: 1.5 }, lastSeenMonth: '2026-11' };
    const { api } = make([
      {
        body: {
          total: 8,
          nextOffset: null,
          areas: [
            agentArea('ok', { gateRules: good }),
            agentArea('nomonth', { gateRules: { attempts: 1, successes: 0, castSectors: {}, lastSeenMonth: 'last spring' } }),
            agentArea('none'),
            agentArea('zero', { gateRules: { attempts: 0, successes: 0, castSectors: {} } }),
            agentArea('more', { gateRules: { attempts: 1, successes: 2, castSectors: {} } }),
            agentArea('frac', { gateRules: { attempts: 1.5, successes: 1, castSectors: {} } }),
            agentArea('text', { gateRules: { attempts: '2', successes: 1, castSectors: {} } }),
            agentArea('nosectors', { gateRules: { attempts: 2, successes: 1 } }),
          ],
        },
      },
    ]);
    const r = await meta(api);
    const byId = (id: string) => (r.ok ? r.value.areas.find((a) => a.id === id) : undefined);
    expect(byId('ok')?.gateRules).toEqual({ attempts: 4, successes: 3, castSectors: { ocean: 3 }, lastSeenMonth: '2026-11' });
    expect(byId('nomonth')?.gateRules).toEqual({ attempts: 1, successes: 0, castSectors: {} });
    for (const id of ['none', 'zero', 'more', 'frac', 'text', 'nosectors']) {
      expect(byId(id)).toBeDefined();
      expect(byId(id)).not.toHaveProperty('gateRules');
    }
  });

  it('follows nextOffset page by page and counts the areas it was given when the total is missing', async () => {
    const { api, calls } = make([
      { body: { nextOffset: 2, areas: [agentArea('a1', { flags: ['IsKingdom'] }), agentArea('a2')] } },
      { body: { total: 3, nextOffset: null, areas: [agentArea('a3')] } },
    ]);
    const r = await meta(api);
    expect(calls.map((c) => c.url)).toEqual([
      `${BASE}/api/agent/areas?limit=500`,
      `${BASE}/api/agent/areas?limit=500&offset=2`,
    ]);
    expect(r.ok && r.value.areas.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(r.ok && r.value.areas[0].flags).toEqual(['IsKingdom']);
    expect(r.ok && r.value.total).toBe(3);
  });

  it('stops at an empty page even when the site keeps naming a next offset, and at twenty pages', async () => {
    const empty = make([{ body: { total: 9, nextOffset: 5, areas: [] } }]);
    expect(await meta(empty.api)).toEqual({ ok: true, value: { total: 9, areas: [] } });
    expect(empty.calls).toHaveLength(1);

    const endless = make(
      Array.from({ length: 25 }, (_v, i): Reply => ({ body: { nextOffset: i + 1, areas: [agentArea(`a${i}`)] } })),
    );
    const r = await meta(endless.api);
    expect(endless.calls).toHaveLength(20);
    expect(r.ok && r.value.areas).toHaveLength(20);
    expect(r.ok && r.value.total).toBe(1); // no total on the page: the page's own count
  });

  it('passes a failing page on, and an answer with no areas list is invalid', async () => {
    const failing = make([
      { body: { nextOffset: 1, areas: [agentArea('a1')] } },
      { status: 500, body: { error: 'boom' } },
    ]);
    expect(await meta(failing.api)).toEqual({ ok: false, error: { kind: 'http', status: 500, message: 'boom' } });
    const damaged = make([{ body: { areas: 'x' } }]);
    expect(await meta(damaged.api)).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('is refused, without a request, for the route of another world', async () => {
    const f = fakeFetch([]);
    const api = createWorldMapApi({ baseUrl: BASE, mapPrefix: '/api/world-map/other', fetchFn: f.fn });
    expect(await meta(api)).toEqual({
      ok: false,
      error: { kind: 'http', status: 404, message: 'This world has no area facts.' },
    });
    expect(f.calls).toHaveLength(0);
  });

  it('asks again after the site restarted', async () => {
    let t = 0;
    const { api, calls } = make(
      [
        { body: { ok: true, startedAt: 'T1' } },
        { body: { total: 1, areas: [agentArea('a1')] } },
        { body: { ok: true, startedAt: 'T2' } },
        { body: { total: 0, areas: [] } },
      ],
      { now: () => t, freshnessMs: 1000 },
    );
    await api.checkFresh(signal());
    await meta(api);
    t = 2000;
    await api.checkFresh(signal());
    expect(await meta(api)).toEqual({ ok: true, value: { total: 0, areas: [] } });
    expect(calls).toHaveLength(4);
  });
});

describe('getRouteAreas', () => {
  const base = { from: 'r1', sectors: [], kinds: [], avoidAreas: [], locked: false };

  it('asks with the rooms and everything to go round, and keeps only well formed area ids', async () => {
    const { api, calls } = make([{ body: { found: true, areas: ['a-1', 'NOT AN ID', 'b'] } }]);
    const r = await api.getRouteAreas!(
      {
        from: 'r1',
        to: { rooms: ['r2', 'r.3'] },
        sectors: ['swim', 'air'],
        kinds: ['maze'],
        avoidAreas: ['k1'],
        locked: true,
      },
      signal(),
    );
    expect(r).toEqual({ ok: true, value: { found: true, areas: ['a-1', 'b'] } });
    expect(calls[0].url).toBe(
      `${BASE}/api/world-map/route-areas?from=r1&to=r2,r.3&sectors=swim,air&kinds=maze&avoid=k1&locked=true`,
    );
  });

  it('asks for a whole area, leaving empty lists out, and asks again every time', async () => {
    const reply = { body: { found: false, areas: [] } };
    const { api, calls } = make([reply, { ...reply }]);
    expect(await api.getRouteAreas!({ ...base, to: { area: 'a1' } }, signal())).toEqual({
      ok: true,
      value: { found: false, areas: [] },
    });
    await api.getRouteAreas!({ ...base, to: { area: 'a1' } }, signal());
    expect(calls.map((c) => c.url)).toEqual(Array(2).fill(`${BASE}/api/world-map/route-areas?from=r1&toArea=a1`));
  });

  it('asks for a continent by id, and refuses one that is not an id without asking', async () => {
    const { api, calls } = make([{ body: { found: true, areas: ['a-1'] } }]);
    await api.getRouteAreas!({ ...base, to: { continent: 'az-c1' } }, signal());
    expect(calls[0].url).toBe(`${BASE}/api/world-map/route-areas?from=r1&toContinent=az-c1`);
    expect(await api.getRouteAreas!({ ...base, to: { continent: 'Not An Id' } }, signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
    expect(calls).toHaveLength(1);
  });

  it('names where the character’s gates land, when there are any', async () => {
    const { api, calls } = make([{ body: { found: true, areas: [] } }]);
    await api.getRouteAreas!({ ...base, to: { area: 'a1' }, via: ['g1', 'g.2'] }, signal());
    expect(calls[0].url).toBe(`${BASE}/api/world-map/route-areas?from=r1&toArea=a1&via=g1,g.2`);
  });

  it('names the exits the game refused, after the gates', async () => {
    const { api, calls } = make([{ body: { found: true, areas: [] } }, { body: { found: true, areas: [] } }]);
    await api.getRouteAreas!({ ...base, to: { area: 'a1' }, via: ['g1'], blocked: ['r1:E', 'r.2:NW'] }, signal());
    expect(calls[0].url).toBe(`${BASE}/api/world-map/route-areas?from=r1&toArea=a1&via=g1&blocked=r1%3AE,r.2%3ANW`);
    await api.getRouteAreas!({ ...base, to: { area: 'a2' }, blocked: [] }, signal());
    expect(calls[1].url).toBe(`${BASE}/api/world-map/route-areas?from=r1&toArea=a2`);
  });

  it.each([
    ['no found flag', { areas: [] }],
    ['no list of areas', { found: true }],
    ['a list holding something else', { found: true, areas: [1] }],
    ['no object', []],
  ])('calls an answer with %s invalid', async (_, body) => {
    const { api } = make([{ body }]);
    expect(await api.getRouteAreas!({ ...base, to: { rooms: ['r2'] } }, signal())).toEqual({
      ok: false,
      error: { kind: 'invalid' },
    });
  });

  it('passes on what a site without the route answers', async () => {
    const { api } = make([{ status: 404, body: {} }]);
    expect(await api.getRouteAreas!({ ...base, to: { rooms: ['r2'] } }, signal())).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 404 },
    });
  });
});

describe('getApproaches', () => {
  const ask = { toArea: 'a1', sectors: [], kinds: [], avoidAreas: [], locked: false };
  const row = { areaId: 'a-2', name: 'Port', continentName: 'Oceans', hops: 1, startSector: 'ocean' };

  it('asks with the destination area and everything to go round, and reads the areas it names', async () => {
    const { api, calls } = make([{ body: { versionId: 'v', areaId: 'a1', total: 7, approaches: [row] } }]);
    const r = await api.getApproaches!(
      { toArea: 'a1', sectors: ['swim', 'air'], kinds: ['maze'], avoidAreas: ['k1'], locked: true },
      signal(),
    );
    expect(r).toEqual({ ok: true, value: { total: 7, approaches: [row] } });
    expect(calls[0].url).toBe(`${BASE}/api/world-map/approaches?toArea=a1&sectors=swim,air&kinds=maze&avoid=k1&locked=true`);
  });

  it('leaves empty lists out, asks again every time, and reads a missing continent and sector as unknown', async () => {
    const loose = { areaId: 'a-3', name: 'Cove', hops: 2 };
    const { api, calls } = make([
      { body: { total: 1, approaches: [loose] } },
      { body: { total: 0, approaches: [] } },
    ]);
    expect(await api.getApproaches!(ask, signal())).toEqual({
      ok: true,
      value: { total: 1, approaches: [{ ...loose, continentName: null, startSector: null }] },
    });
    await api.getApproaches!(ask, signal());
    expect(calls.map((c) => c.url)).toEqual(Array(2).fill(`${BASE}/api/world-map/approaches?toArea=a1`));
  });

  it('keeps only the rows that are well formed', async () => {
    const bad = [{ ...row, areaId: 'NOT AN ID' }, { ...row, name: 5 }, { ...row, hops: 'x' }, 'text', { areaId: 'a-4' }];
    const { api } = make([{ body: { total: 6, approaches: [...bad, row] } }]);
    expect(await api.getApproaches!(ask, signal())).toEqual({ ok: true, value: { total: 6, approaches: [row] } });
  });

  it.each([
    ['no total', { approaches: [] }],
    ['no list', { total: 0 }],
    ['a list that is not a list', { total: 0, approaches: 'x' }],
    ['no object', []],
  ])('calls an answer with %s invalid', async (_, body) => {
    const { api } = make([{ body }]);
    expect(await api.getApproaches!(ask, signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
  });

  it('asks nothing for an area id that is not one', async () => {
    const { api, calls } = make([]);
    expect(await api.getApproaches!({ ...ask, toArea: '../x' }, signal())).toEqual({ ok: false, error: { kind: 'invalid' } });
    expect(calls).toHaveLength(0);
  });

  it('passes on what a site without the route answers', async () => {
    const { api } = make([{ status: 404, body: {} }]);
    expect(await api.getApproaches!(ask, signal())).toMatchObject({ ok: false, error: { kind: 'http', status: 404 } });
  });
});

describe('getRoutes', () => {
  const route = { id: 'rt', name: 'Across', rooms: ['r1', 'r2'], waypoints: [], areaIds: ['town'] };
  const ask = (reply: Reply) => {
    const f = fakeFetch([reply]);
    return { calls: f.calls, run: () => createWorldMapApi({ baseUrl: BASE, fetchFn: f.fn }).getRoutes!(signal()) };
  };

  it('reads the published routes and leaves out one that does not read', async () => {
    const { run, calls } = ask({ body: { routes: [route, { id: 'bad' }] } });
    expect(await run()).toEqual({ ok: true, value: [route] });
    expect(calls[0].url).toBe(`${BASE}/api/world-map/routes`);
  });

  it('has none on a site without the route, and says when the answer is wrong or there is none', async () => {
    expect(await ask({ status: 404, body: {} }).run()).toEqual({ ok: true, value: [] });
    expect(await ask({ body: { routes: 5 } }).run()).toEqual({ ok: false, error: { kind: 'invalid' } });
    expect(await ask({ reject: new Error('down') }).run()).toEqual({ ok: false, error: { kind: 'offline' } });
  });
});
