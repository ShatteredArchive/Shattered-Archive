import { hashText, normalizeDescription, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';
import type { ApiError, ApiResult, LoadedArea, SearchHit, SearchResult, WorldMapApi, WorldMapIndex } from './api';
import { memoryKvStore } from '../autoleveling/autoleveling-idb';
import { createLayerStore } from './mine/layerStore';
import { withLayer } from './mine/layeredApi';
import type { WorldLearnedLinks } from './position/learnedLinks';
import { createRoomVariants } from './position/roomVariants';
import { createWorldMapSession, normalizeTitle, titledRooms } from './session';

const signal = () => new AbortController().signal;

function room(id: string, title: string, exits: string[], extra: Partial<Room> = {}): Room {
  const slots: Record<string, string> = {};
  for (const e of exits) slots[e] = `l-${id}-${e}`;
  return { id, title, exits: slots, sources: [], ...extra } as Room;
}

function area(id: string, name: string, rooms: Room[], links: unknown[] = []): LoadedArea {
  const map = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'C',
        areas: [
          { id, name, placement: null, subzones: [{ id: `${id}-main`, name: 'Main', kind: 'consistent', rooms }] },
        ],
      },
    ],
    links,
  } as unknown as MapFile;
  return { id, name, continentId: 'c1', versionId: 'v1', credits: ['Azah'], map };
}

const hit = (roomId: string, title: string, areaId: string, areaName: string): SearchHit => ({
  roomId,
  title,
  areaId,
  areaName,
  subzoneId: `${areaId}-main`,
});

const ok = <T>(value: T): ApiResult<T> => ({ ok: true, value });
const err = (error: ApiError): ApiResult<never> => ({ ok: false, error });

const publishedIndex: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: ['Azah'],
  continents: [],
  areas: [{ id: 'town', name: 'Old Town', continentId: 'c1', rooms: 3 }],
};

function fakeApi(parts: {
  index?: ApiResult<WorldMapIndex>;
  search?: (q: string) => ApiResult<SearchResult>;
  areas?: Record<string, LoadedArea | ApiError>;
}) {
  const api = {
    checkFresh: jest.fn(async (): Promise<void> => undefined),
    getIndex: jest.fn(async () => parts.index ?? ok(publishedIndex)),
    search: jest.fn(async (q: string) =>
      parts.search ? parts.search(q) : ok({ versionId: 'v1', q, total: 0, results: [] }),
    ),
    getArea: jest.fn(async (id: string) => {
      const found = parts.areas?.[id];
      if (!found) return err({ kind: 'http', status: 404, message: 'No such area' });
      return 'kind' in found ? err(found) : ok(found);
    }),
  };
  return api as typeof api & WorldMapApi;
}

const searchHits =
  (...hits: SearchHit[]) =>
  (q: string) =>
    ok({ versionId: 'v1', q, total: hits.length, results: hits });

const town = area('town', 'Old Town', [
  room('r1', 'Market Square', ['N', 'E', 'S']),
  room('r2', 'A Dark Tunnel', ['E', 'W'], { coords: { x: 1, y: 0, z: -1 } }),
  room('r3', 'A Dark Tunnel', ['N', 'S']),
  room('r4', 'Merged Away', ['N'], { aliasOf: 'r1' }),
]);

describe('normalizeTitle', () => {
  it('lower-cases, trims and collapses white space', () => {
    expect(normalizeTitle('  A   Dark\tTunnel \n')).toBe('a dark tunnel');
    expect(normalizeTitle(undefined as unknown as string)).toBe('');
  });
});

describe('titledRooms', () => {
  it('has the rooms of that title, and no merged-away room', () => {
    expect(titledRooms(town, 'a dark tunnel').map((r) => r.id)).toEqual(['r2', 'r3']);
    expect(titledRooms(town, 'nowhere')).toEqual([]);
    expect(titledRooms(town, 'merged away')).toEqual([]);
  });

  it('has a room under each of its older titles as well as its title', () => {
    const keep = area('keep', 'Storm Keep', [
      room('t1', 'Eclipse Tower', ['W'], { altTitles: ['Common  Room', 'Tower Common'] }),
      room('t2', 'Common Room', ['E']),
    ]);
    expect(titledRooms(keep, 'eclipse tower').map((r) => r.id)).toEqual(['t1']);
    expect(titledRooms(keep, 'common room').map((r) => r.id)).toEqual(['t1', 't2']);
    expect(titledRooms(keep, 'tower common').map((r) => r.id)).toEqual(['t1']);
  });
});

describe('observe: the area the player was last in, a room renamed by the game', () => {
  it('finds the room by its older title in the area without a request, as it does by its title', async () => {
    const keep = area('keep', 'Storm Keep', [
      room('t1', 'Eclipse Tower', ['W', 'U'], { altTitles: ['Common Room of Eclipse Tower'] }),
    ]);
    const api = fakeApi({ search: searchHits(hit('t1', 'Eclipse Tower', 'keep', 'Storm Keep')), areas: { keep } });
    const session = createWorldMapSession(api);
    expect(await session.observe({ title: 'Eclipse Tower', exits: ['W', 'U'] }, signal())).toMatchObject({
      status: 'located',
      roomIds: ['t1'],
    });
    const searched = api.search.mock.calls.length;
    expect(
      await session.observe({ title: 'Common Room of Eclipse Tower', exits: ['W', 'U'], move: null }, signal()),
    ).toMatchObject({ status: 'located', roomIds: ['t1'] });
    expect(api.search.mock.calls.length).toBe(searched);
  });
});

describe('observe: the area the player was last in', () => {
  it('places the player from the network the first time, then without any request while they stay in that area', async () => {
    const api = fakeApi({ search: searchHits(hit('r2', 'A Dark Tunnel', 'town', 'Old Town')), areas: { town } });
    const session = createWorldMapSession(api);
    const first = await session.observe({ title: 'A Dark Tunnel', exits: ['east', 'west'] }, signal());
    expect(first).toEqual({
      status: 'located',
      area: town,
      roomIds: ['r2'],
      rooms: [{ id: 'r2', confidence: 1 }],
      z: -1,
      exact: true,
      sure: true,
    });
    expect(api.search).toHaveBeenCalledWith('A Dark Tunnel', expect.anything());
    const callsAfterFirst =
      api.getIndex.mock.calls.length + api.search.mock.calls.length + api.getArea.mock.calls.length;

    const second = await session.observe({ title: '  a dark  tunnel', exits: ['n', 's'] }, signal());
    expect(second).toMatchObject({ status: 'located', roomIds: ['r3'], z: 0, exact: true });
    expect(api.getIndex.mock.calls.length + api.search.mock.calls.length + api.getArea.mock.calls.length).toBe(
      callsAfterFirst,
    );
  });

  it('reports several identical-looking rooms and a title-only match as such', async () => {
    const twins = area('town', 'Old Town', [
      room('a', 'Hall', ['N']),
      room('b', 'Hall', ['N']),
      room('c', 'Cellar', ['U']),
    ]);
    const api = fakeApi({
      search: searchHits(hit('a', 'Hall', 'town', 'Old Town'), hit('b', 'Hall', 'town', 'Old Town')),
      areas: { town: twins },
    });
    const session = createWorldMapSession(api);
    expect(await session.observe({ title: 'Hall', exits: ['N'] }, signal())).toMatchObject({
      status: 'located',
      roomIds: ['a', 'b'],
      exact: true,
    });
    expect(await session.observe({ title: 'Cellar', exits: ['D'] }, signal())).toMatchObject({
      status: 'located',
      roomIds: ['c'],
      exact: false,
    });
  });

  it('forgets the area on reset', async () => {
    const api = fakeApi({ search: searchHits(hit('r1', 'Market Square', 'town', 'Old Town')), areas: { town } });
    const session = createWorldMapSession(api);
    await session.observe({ title: 'Market Square', exits: ['N', 'E', 'S'] }, signal());
    session.reset();
    await session.observe({ title: 'Market Square', exits: ['N', 'E', 'S'] }, signal());
    expect(api.search).toHaveBeenCalledTimes(2);
  });

  it('asks the site again when the new room is not in the last area', async () => {
    const forest = area('forest', 'Deep Forest', [room('f1', 'Mossy Path', ['N', 'S'])]);
    const api = fakeApi({
      search: (q) =>
        ok({
          versionId: 'v1',
          q,
          total: 1,
          results:
            q === 'Mossy Path'
              ? [hit('f1', 'Mossy Path', 'forest', 'Deep Forest')]
              : [hit('r1', 'Market Square', 'town', 'Old Town')],
        }),
      areas: { town, forest },
    });
    const session = createWorldMapSession(api);
    await session.observe({ title: 'Market Square', exits: ['N', 'E', 'S'] }, signal());
    const moved = await session.observe({ title: 'Mossy Path', exits: ['N', 'S'] }, signal());
    expect(moved).toMatchObject({ status: 'located', roomIds: ['f1'] });
    expect(api.search).toHaveBeenCalledTimes(2);
  });
});

describe('observe: asking the site', () => {
  it('answers unmapped for a title shorter than two characters without a request', async () => {
    const api = fakeApi({});
    expect(await createWorldMapSession(api).observe({ title: ' x ', exits: [] }, signal())).toEqual({
      status: 'unmapped',
    });
    expect(api.getIndex).not.toHaveBeenCalled();
  });

  it.each([
    ['available false', ok<WorldMapIndex>({ ...publishedIndex, available: false })],
    ['no areas', ok<WorldMapIndex>({ ...publishedIndex, areas: [] })],
  ])('says nothing has been published when the index has %s', async (_n, index) => {
    const api = fakeApi({ index });
    expect(await createWorldMapSession(api).observe({ title: 'Market Square', exits: [] }, signal())).toEqual({
      status: 'unavailable',
      reason: 'not-published',
      message: 'No map has been published yet.',
    });
    expect(api.search).not.toHaveBeenCalled();
  });

  it.each([
    [
      'offline',
      { kind: 'offline' } as ApiError,
      { status: 'unavailable', reason: 'offline', message: 'The map could not be reached.' },
    ],
    [
      'an http refusal',
      { kind: 'http', status: 500, message: 'The world map manifest could not be read.' } as ApiError,
      { status: 'unavailable', reason: 'error', message: 'The world map manifest could not be read.' },
    ],
    [
      'an answer that is not understood',
      { kind: 'invalid' } as ApiError,
      { status: 'unavailable', reason: 'error', message: 'The map answer was not understood.' },
    ],
  ])('maps %s from every step to an unavailable answer', async (_n, error, expected) => {
    expect(
      await createWorldMapSession(fakeApi({ index: err(error) })).observe(
        { title: 'Market Square', exits: [] },
        signal(),
      ),
    ).toEqual(expected);
    expect(
      await createWorldMapSession(fakeApi({ search: () => err(error) })).observe(
        { title: 'Market Square', exits: [] },
        signal(),
      ),
    ).toEqual(expected);
    const failingArea = fakeApi({
      search: searchHits(hit('r1', 'Market Square', 'town', 'Old Town')),
      areas: { town: error },
    });
    expect(await createWorldMapSession(failingArea).observe({ title: 'Market Square', exits: [] }, signal())).toEqual(
      expected,
    );
  });

  it('answers null for a cancelled call at each step', async () => {
    const aborted: ApiError = { kind: 'aborted' };
    expect(
      await createWorldMapSession(fakeApi({ index: err(aborted) })).observe(
        { title: 'Market Square', exits: [] },
        signal(),
      ),
    ).toBeNull();
    expect(
      await createWorldMapSession(fakeApi({ search: () => err(aborted) })).observe(
        { title: 'Market Square', exits: [] },
        signal(),
      ),
    ).toBeNull();
    expect(
      await createWorldMapSession(
        fakeApi({ search: searchHits(hit('r1', 'Market Square', 'town', 'Old Town')), areas: { town: aborted } }),
      ).observe({ title: 'Market Square', exits: [] }, signal()),
    ).toBeNull();
    const controller = new AbortController();
    const api = fakeApi({});
    api.checkFresh.mockImplementation(async () => controller.abort());
    expect(
      await createWorldMapSession(api).observe({ title: 'Market Square', exits: [] }, controller.signal),
    ).toBeNull();
    expect(api.getIndex).not.toHaveBeenCalled();
  });

  it('answers unmapped when no room has exactly that title (a search matches substrings) or the area has no such room', async () => {
    const substring = fakeApi({ search: searchHits(hit('r1', 'Market Square East', 'town', 'Old Town')) });
    expect(await createWorldMapSession(substring).observe({ title: 'Market Square', exits: [] }, signal())).toEqual({
      status: 'unmapped',
    });
    const staleHit = fakeApi({
      search: searchHits(hit('zz', 'Market Square', 'town', 'Old Town')),
      areas: { town: area('town', 'Old Town', [room('r9', 'Elsewhere', [])]) },
    });
    expect(await createWorldMapSession(staleHit).observe({ title: 'Market Square', exits: [] }, signal())).toEqual({
      status: 'unmapped',
    });
    const none = fakeApi({});
    expect(await createWorldMapSession(none).observe({ title: 'Market Square', exits: [] }, signal())).toEqual({
      status: 'unmapped',
    });
  });

  it('places a view printed with an older title of a room, by the hit the site matched on it, and by nothing else', async () => {
    const keep = area('keep', 'Storm Keep', [
      room('t1', 'Eclipse Tower', ['W', 'U'], { altTitles: ['Common Room of Eclipse Tower'] }),
    ]);
    const older = { ...hit('t1', 'Eclipse Tower', 'keep', 'Storm Keep'), matchedTitle: 'Common Room of Eclipse Tower' };
    const api = fakeApi({ search: searchHits(older), areas: { keep } });
    expect(
      await createWorldMapSession(api).observe({ title: 'Common Room of Eclipse Tower', exits: ['W', 'U'] }, signal()),
    ).toMatchObject({ status: 'located', roomIds: ['t1'] });
    expect(api.search).toHaveBeenCalledWith('Common Room of Eclipse Tower', expect.anything());

    // a hit for another older title, and a site from before the field (no matchedTitle, the current title), are not this title
    const other = { ...older, matchedTitle: 'Tower Common' };
    const unrelated = fakeApi({ search: searchHits(other), areas: { keep } });
    expect(
      await createWorldMapSession(unrelated).observe({ title: 'Common Room of Eclipse Tower', exits: [] }, signal()),
    ).toEqual({ status: 'unmapped' });
    const nullMatch = fakeApi({ search: searchHits({ ...older, matchedTitle: null }), areas: { keep } });
    expect(
      await createWorldMapSession(nullMatch).observe({ title: 'Common Room of Eclipse Tower', exits: [] }, signal()),
    ).toEqual({ status: 'unmapped' });
    const oldSite = fakeApi({ search: searchHits(hit('t1', 'Eclipse Tower', 'keep', 'Storm Keep')), areas: { keep } });
    expect(await createWorldMapSession(oldSite).observe({ title: 'Eclipse Tower', exits: ['W', 'U'] }, signal())).toMatchObject({
      status: 'located',
      roomIds: ['t1'],
    });
  });

  it('compares the areas a title is in and picks the one whose exits match', async () => {
    const a = area('a', 'Area A', [room('a1', 'Crossroads', ['N', 'S'])]);
    const b = area('b', 'Area B', [room('b1', 'Crossroads', ['E', 'W'])]);
    const api = fakeApi({
      search: searchHits(hit('a1', 'Crossroads', 'a', 'Area A'), hit('b1', 'Crossroads', 'b', 'Area B')),
      areas: { a, b },
    });
    expect(
      await createWorldMapSession(api).observe({ title: 'Crossroads', exits: ['E', 'W'] }, signal()),
    ).toMatchObject({ status: 'located', roomIds: ['b1'], exact: true });
    expect(api.getArea).toHaveBeenCalledTimes(2);
  });

  it('prefers the areas with an exact match over those with only the title', async () => {
    const a = area('a', 'Area A', [room('a1', 'Crossroads', ['U'])]);
    const b = area('b', 'Area B', [room('b1', 'Crossroads', ['E', 'W'])]);
    const api = fakeApi({
      search: searchHits(hit('a1', 'Crossroads', 'a', 'Area A'), hit('b1', 'Crossroads', 'b', 'Area B')),
      areas: { a, b },
    });
    expect(
      await createWorldMapSession(api).observe({ title: 'Crossroads', exits: ['E', 'W'] }, signal()),
    ).toMatchObject({ status: 'located', roomIds: ['b1'] });
  });

  it('uses the title-only matches when no area has the exits, and says ambiguous when two areas tie', async () => {
    const a = area('a', 'Area A', [room('a1', 'Crossroads', ['N'])]);
    const b = area('b', 'Area B', [room('b1', 'Crossroads', ['S']), room('b2', 'Crossroads', ['U'])]);
    const api = fakeApi({
      search: searchHits(hit('a1', 'Crossroads', 'a', 'Area A'), hit('b1', 'Crossroads', 'b', 'Area B')),
      areas: { a, b },
    });
    expect(await createWorldMapSession(api).observe({ title: 'Crossroads', exits: ['E', 'W'] }, signal())).toEqual({
      status: 'ambiguous',
      areas: [
        { id: 'a', name: 'Area A', count: 1 },
        { id: 'b', name: 'Area B', count: 2 },
      ],
    });
  });

  it('does not load a crowd of areas: more than four named is ambiguous at once', async () => {
    const hits = ['a', 'b', 'c', 'd', 'e'].map((id) => hit(`${id}1`, 'Crossroads', id, `Area ${id}`));
    const api = fakeApi({ search: searchHits(...hits) });
    const r = await createWorldMapSession(api).observe({ title: 'Crossroads', exits: [] }, signal());
    expect(r).toMatchObject({
      status: 'ambiguous',
      areas: expect.arrayContaining([{ id: 'e', name: 'Area e', count: 1 }]),
    });
    expect(api.getArea).not.toHaveBeenCalled();
  });

  it('matches in the last area without loading any other when the title is also in other areas', async () => {
    const a = area('a', 'Area A', [room('a1', 'Crossroads', ['N']), room('a2', 'Start', ['N'])]);
    const hits = ['a', 'b', 'c', 'd', 'e'].map((id) => hit(`${id}1`, 'Crossroads', id, `Area ${id}`));
    const api = fakeApi({
      search: (q) =>
        ok({ versionId: 'v1', q, total: 1, results: q === 'Start' ? [hit('a2', 'Start', 'a', 'Area A')] : hits }),
      areas: { a },
    });
    const session = createWorldMapSession(api);
    await session.observe({ title: 'Start', exits: ['N'] }, signal());
    api.getArea.mockClear();
    const r = await session.observe({ title: 'Crossroads', exits: ['N'] }, signal());
    expect(r).toMatchObject({ status: 'located', roomIds: ['a1'] });
    expect(api.getArea).not.toHaveBeenCalled(); // already in memory as the last area: matched locally
  });
});

// ── following the walk ──────────────────────────────────────────────────────

const link = (from: string, dir: string, to: string | null, state = 'confirmed') => ({
  id: `l-${from}-${dir}`,
  from,
  dir,
  to,
  state,
});

/** A hall of two look-alike corridors: gate -E-> c1 -E-> end, and a second corridor nothing leads to. */
const walk = () =>
  area(
    'walk',
    'The Walk',
    [
      room('gate', 'Gate', ['E']),
      room('c1', 'Corridor', ['E', 'W']),
      room('c2', 'Corridor', ['E', 'W']),
      room('end', 'End', ['W']),
    ],
    [
      link('gate', 'E', 'c1'),
      link('c1', 'W', 'gate'),
      link('c1', 'E', 'end'),
      link('c2', 'W', null, 'unknown-target'),
      link('c2', 'E', null, 'unknown-target'),
      link('end', 'W', 'c1'),
    ],
  );

function memoryLinks(start: Record<string, string> = {}) {
  const stored = new Map(Object.entries(start));
  const links = {
    load: jest.fn(async () => undefined),
    get: (from: string, dir: string) => stored.get(`${from}|${dir}`),
    set: jest.fn((from: string, dir: string, to: string) => void stored.set(`${from}|${dir}`, to)),
    contradict: jest.fn((from: string, dir: string) => void stored.delete(`${from}|${dir}`)),
    forget: jest.fn(async () => void stored.clear()),
  };
  return { stored, links: links as typeof links & WorldLearnedLinks };
}

function walkApi(extra: Record<string, LoadedArea> = {}) {
  const areas: Record<string, LoadedArea> = { walk: walk(), ...extra };
  return fakeApi({
    areas,
    search: (q) => {
      const results = Object.values(areas).flatMap((a) =>
        titledRooms(a, normalizeTitle(q)).map((r) => hit(r.id, r.title, a.id, a.name)),
      );
      return ok({ versionId: 'v1', q, total: results.length, results });
    },
  });
}

const gate = { title: 'Gate', exits: ['E'] };
const corridor = { title: 'Corridor', exits: ['E', 'W'] };
const end = { title: 'End', exits: ['W'] };

describe('observe: following the walk', () => {
  it('tells look-alikes apart by the exit taken to reach them, and is sure', async () => {
    const session = createWorldMapSession(walkApi());
    await session.observe(gate, signal());
    const next = await session.observe({ ...corridor, move: 'E' }, signal());
    expect(next).toMatchObject({ status: 'located', roomIds: ['c1'], sure: true });
  });

  it('shows every look-alike, none surely, with no move to go by', async () => {
    const session = createWorldMapSession(walkApi());
    const first = await session.observe(corridor, signal());
    expect(first).toMatchObject({
      status: 'located',
      sure: false,
      rooms: [
        { id: 'c1', confidence: 0.5 },
        { id: 'c2', confidence: 0.5 },
      ],
    });
  });

  it('narrows look-alikes by the printed description', async () => {
    const described = area('walk', 'The Walk', [
      room('d1', 'Cell', ['N'], { description: 'Straw.' }),
      room('d2', 'Cell', ['N'], { description: 'Water.' }),
    ]);
    const session = createWorldMapSession(walkApi({ walk: described }));
    expect(await session.observe({ title: 'Cell', exits: ['N'], description: 'Water.' }, signal())).toMatchObject({
      roomIds: ['d2'],
      sure: true,
    });
  });

  it('searches the site again when the exit taken leads out of the area, even though the area has the title', async () => {
    const here = area(
      'walk',
      'The Walk',
      [room('s', 'Start', ['E']), room('w', 'Meadow', ['W'])],
      [link('s', 'E', 'far')],
    );
    const there = area('over', 'Over There', [room('far', 'Meadow', ['W'])]);
    const api = walkApi({ walk: here, over: there });
    const session = createWorldMapSession(api);
    await session.observe({ title: 'Start', exits: ['E'] }, signal());
    const next = await session.observe({ title: 'Meadow', exits: ['W'], move: 'E' }, signal());
    expect(next).toMatchObject({ status: 'located', roomIds: ['far'] });
    expect(next && next.status === 'located' && next.area.id).toBe('over');
  });

  it('says ambiguous while the candidates are in two areas, then follows into the one the walk leads to', async () => {
    const a = area('a', 'A', [room('a1', 'Ford', ['N']), room('a2', 'Bank', ['S'])], [link('a1', 'N', 'a2')]);
    const b = area('b', 'B', [room('b1', 'Ford', ['N'])]);
    const session = createWorldMapSession(walkApi({ a, b }));
    expect(await session.observe({ title: 'Ford', exits: ['N'] }, signal())).toMatchObject({ status: 'ambiguous' });
    expect(await session.observe({ title: 'Bank', exits: ['S'], move: 'N' }, signal())).toMatchObject({
      status: 'located',
      roomIds: ['a2'],
    });
  });

  it('keeps the walk through a repeat of the room, and starts again after reset or an unmapped room', async () => {
    const session = createWorldMapSession(walkApi());
    await session.observe(gate, signal());
    await session.observe({ ...corridor, move: 'E' }, signal());
    expect(await session.observe({ ...corridor, changed: false }, signal())).toMatchObject({ roomIds: ['c1'] });
    session.reset();
    expect(await session.observe({ ...corridor, move: 'E' }, signal())).toMatchObject({ roomIds: ['c1', 'c2'] });
    await session.observe(gate, signal());
    await session.observe({ title: 'Nowhere at all', exits: [] }, signal());
    expect(await session.observe({ ...corridor, move: 'E' }, signal())).toMatchObject({ roomIds: ['c1', 'c2'] });
    await session.observe(gate, signal());
    await session.observe({ title: ' ', exits: [] }, signal());
    expect(await session.observe({ ...corridor, move: 'E' }, signal())).toMatchObject({ roomIds: ['c1', 'c2'] });
  });

  it('asks about a title once, until the published map changes or the session is reset', async () => {
    const api = walkApi();
    const session = createWorldMapSession(api);
    const nowhere = { title: 'Nowhere at all', exits: [] };
    await session.observe(nowhere, signal());
    await session.observe(nowhere, signal());
    expect(api.search).toHaveBeenCalledTimes(1);
    api.getIndex.mockResolvedValue(ok({ ...publishedIndex, versionId: 'v2' }));
    await session.observe(nowhere, signal());
    expect(api.search).toHaveBeenCalledTimes(2);
    session.reset();
    await session.observe(nowhere, signal());
    expect(api.search).toHaveBeenCalledTimes(3);
  });

  it('does not search for an arrival that already has a newer one waiting, and gives up the walk', async () => {
    const api = walkApi();
    const session = createWorldMapSession(api);
    await session.observe(gate, signal());
    api.search.mockClear();
    const skipped = await session.observe({ title: 'Elsewhere', exits: [] }, signal(), { skipSearch: () => true });
    expect(skipped).toBeNull();
    expect(api.search).not.toHaveBeenCalled();
    // a title already known is answered even when something newer waits
    expect(await session.observe(gate, signal(), { skipSearch: () => true })).toMatchObject({ roomIds: ['gate'] });
  });

  it('answers nothing for a lookup that a reset overtook', async () => {
    const api = walkApi();
    const session = createWorldMapSession(api);
    api.getIndex.mockImplementation(async () => {
      session.reset();
      return ok(publishedIndex);
    });
    expect(await session.observe(gate, signal())).toBeNull();
  });

  it('answers nothing when reset arrives while the learned links are read', async () => {
    const { links } = memoryLinks();
    const session = createWorldMapSession(walkApi(), links);
    links.load.mockImplementation(async () => void session.reset());
    expect(await session.observe(gate, signal())).toBeNull();
  });
});

describe('observe: learned links', () => {
  it('records where a sure step led, between two sure positions only', async () => {
    const { stored, links } = memoryLinks();
    const session = createWorldMapSession(walkApi(), links);
    await session.observe(gate, signal());
    await session.observe({ ...corridor, move: 'E' }, signal());
    expect(Object.fromEntries(stored)).toEqual({ 'gate|E': 'c1' });
    session.reset();
    links.set.mockClear();
    await session.observe(corridor, signal()); // two look-alikes: not sure
    await session.observe({ ...end, move: 'E' }, signal());
    expect(links.set).not.toHaveBeenCalled();
  });

  it('follows a learned link where the map has none, but only to a room the map still has', async () => {
    const known = memoryLinks({ 'gate|E': 'c2' });
    const session = createWorldMapSession(walkApi(), known.links);
    await session.observe(gate, signal());
    expect(await session.observe({ ...corridor, move: 'E' }, signal())).toMatchObject({ roomIds: ['c2'] });

    const gone = memoryLinks({ 'gate|E': 'removed-room' });
    const other = createWorldMapSession(walkApi(), gone.links);
    await other.observe(gate, signal());
    expect(await other.observe({ ...corridor, move: 'E' }, signal())).toMatchObject({ roomIds: ['c1'] });
  });

  it('drops a learned link a later step from a sure position disproves', async () => {
    const { stored, links } = memoryLinks({ 'gate|E': 'c2' });
    const session = createWorldMapSession(walkApi(), links);
    await session.observe(gate, signal());
    // the exit now shows the end of the walk, which no corridor is
    await session.observe({ title: 'End', exits: ['W', 'N'], move: 'E' }, signal());
    expect(links.contradict).toHaveBeenCalledWith('gate', 'E');
    expect(stored.has('gate|E')).toBe(false);
  });

  it('keeps a learned link that is still among the candidates of an unsure step', async () => {
    const { links } = memoryLinks({ 'gate|E': 'c1' });
    const session = createWorldMapSession(walkApi(), links);
    await session.observe(gate, signal());
    await session.observe({ ...corridor, move: 'E', changed: false }, signal()); // the view did not change: not sure
    expect(links.contradict).not.toHaveBeenCalled();
  });
});

describe('setHere', () => {
  it('takes the player’s word for the room, and walks on from it', async () => {
    const api = walkApi();
    const session = createWorldMapSession(api);
    const loaded = walk();
    expect(session.setHere(loaded, 'c2')).toBeNull(); // no room seen yet
    await session.observe(corridor, signal());
    expect(session.setHere(loaded, 'gate')).toBeNull(); // another title
    expect(session.setHere(loaded, 'c1')).toMatchObject({
      status: 'located',
      roomIds: ['c1'],
      rooms: [{ id: 'c1', confidence: 1 }],
      sure: true,
      exact: true,
    });
    expect(await session.observe({ ...end, move: 'E' }, signal())).toMatchObject({ roomIds: ['end'], sure: true });
  });
});

describe('observe: the player’s own added rooms', () => {
  it('tracks a room only the player’s layer holds, like any other', async () => {
    const store = createLayerStore(memoryKvStore());
    await store.add('dsl', {
      title: 'Hidden Pantry',
      place: { continent: 'Isles', area: 'Harbour', subzone: 'Docks' },
      exits: {},
      source: 'manual',
      at: '2026-11-27',
    });
    const published = fakeApi({ index: ok(publishedIndex) });
    const session = createWorldMapSession(withLayer(published, store, 'dsl'));
    const found = await session.observe({ title: 'Hidden Pantry', exits: [] }, signal());
    expect(found).toMatchObject({ status: 'located', sure: true });
    expect(found && found.status === 'located' && found.area.name).toBe('Harbour');
  });
});

describe('observe: the exit lists rooms have shown', () => {
  const hut = area('town', 'Old Town', [
    room('hut', 'A Hut', ['E', 'W']),
    room('pen', 'A Pen', ['E', 'W']),
    room('pen2', 'A Pen', ['N', 'S']),
  ]);
  const api = () =>
    fakeApi({
      search: (q) =>
        searchHits(q === 'A Hut' ? hit('hut', 'A Hut', 'town', 'Old Town') : hit('pen', 'A Pen', 'town', 'Old Town'))(
          q,
        ),
      areas: { town: hut },
    });
  const shut = { title: 'A Hut', exits: ['east'] };

  it('learns what the only room of a title shows, and is sure of it once seen on two days', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    let day = '2026-03-01';
    const session = createWorldMapSession(api(), undefined, { variants, today: () => day });
    expect(await session.observe(shut, signal())).toMatchObject({ roomIds: ['hut'], sure: false, exact: false });
    day = '2026-03-02';
    expect(await session.observe(shut, signal())).toMatchObject({ sure: false });
    expect(await session.observe(shut, signal())).toMatchObject({ roomIds: ['hut'], sure: true, exact: false });
  });

  it('trusts each of two lists a room has shown on enough days', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    let day = '2026-03-01';
    const session = createWorldMapSession(api(), undefined, { variants, today: () => day });
    const more = { title: 'A Hut', exits: ['east', 'west', 'up'] };
    for (day of ['2026-03-01', '2026-03-02']) {
      await session.observe(shut, signal());
      await session.observe(more, signal());
    }
    expect(await session.observe(shut, signal())).toMatchObject({ sure: true });
    expect(await session.observe(more, signal())).toMatchObject({ sure: true });
  });

  it('learns nothing from one of several rooms, from the map’s own list or from a list unlike it', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const see = jest.spyOn(variants, 'see');
    const session = createWorldMapSession(api(), undefined, { variants });
    await session.observe({ title: 'A Pen', exits: ['east'] }, signal());
    await session.observe({ title: 'A Hut', exits: ['east', 'west'] }, signal());
    await session.observe({ title: 'A Hut', exits: ['north'] }, signal());
    expect(see).not.toHaveBeenCalled();
  });
});

describe('observe: the descriptions rooms have shown', () => {
  const hall = area('town', 'Old Town', [
    room('hall', 'A Hall', ['E'], { description: 'Bare stone walls.' }),
    room('bare', 'A Bare Room', ['E']),
  ]);
  const api = () =>
    fakeApi({
      search: (q) =>
        searchHits(
          q === 'A Hall' ? hit('hall', 'A Hall', 'town', 'Old Town') : hit('bare', 'A Bare Room', 'town', 'Old Town'),
        )(q),
      areas: { town: hall },
    });

  it('counts a printed description that differs from the map’s, for a room that has one', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const seen = jest.spyOn(variants, 'seeText');
    const session = createWorldMapSession(api(), undefined, { variants, today: () => '2026-03-01' });
    await session.observe({ title: 'A Hall', exits: ['east'], description: 'Snow covers the stone floor.' }, signal());
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith('hall', expect.any(Number), '2026-03-01');
    // the next arrival carries what was learned to the locator, and the room is still the one found
    const again = await session.observe(
      { title: 'A Hall', exits: ['east'], description: 'Snow covers the stone floor.' },
      signal(),
    );
    expect(again).toMatchObject({ roomIds: ['hall'] });
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it('counts nothing for the map’s own text, an empty text, or a room with no description of its own', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const seen = jest.spyOn(variants, 'seeText');
    const session = createWorldMapSession(api(), undefined, { variants });
    await session.observe({ title: 'A Hall', exits: ['east'], description: '  Bare   stone walls. ' }, signal());
    await session.observe({ title: 'A Hall', exits: ['east'], description: '   ' }, signal());
    await session.observe({ title: 'A Bare Room', exits: ['east'], description: 'Something else.' }, signal());
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('forget', () => {
  it('clears the learned links and the room variants, and the next arrival starts from the map alone', async () => {
    const { links } = memoryLinks({ 'gate|E': 'c2' });
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const clear = jest.spyOn(variants, 'forget');
    const session = createWorldMapSession(walkApi(), links, { variants });
    await session.observe(gate, signal());
    await session.forget();
    expect(links.forget).toHaveBeenCalledTimes(1);
    expect(clear).toHaveBeenCalledTimes(1);
    // the position is lost too, so a step is not followed from the old room
    expect(await session.observe({ ...corridor, move: 'E' }, signal())).not.toMatchObject({ roomIds: ['c2'] });
  });

  it('works for a session that learns nothing', async () => {
    const session = createWorldMapSession(walkApi());
    await expect(session.forget()).resolves.toBeUndefined();
  });
});

describe('observe: sure with a little chance left elsewhere', () => {
  it('places the player in the area of the sure room and lists only its rooms', async () => {
    const a = area('a', 'Area A', [room('a1', 'Start', ['N']), room('a2', 'Ford', ['S'])], [link('a1', 'N', 'a2')]);
    const b = area(
      'b',
      'Area B',
      [room('b1', 'Start', ['N']), room('b2', 'Ford', ['E'])],
      [link('b1', 'N', 'b2', 'conflict')],
    );
    const { stored, links } = memoryLinks();
    const session = createWorldMapSession(walkApi({ a, b }), links);
    expect(await session.observe({ title: 'Start', exits: ['N'] }, signal())).toMatchObject({ status: 'ambiguous' });
    const next = await session.observe({ title: 'Ford', exits: ['S'], move: 'N' }, signal());
    expect(next).toMatchObject({ status: 'located', roomIds: ['a2'], sure: true, exact: true });
    expect(next).toMatchObject({ area: { id: 'a' } });
    // nothing was sure before this step, so there is no link to learn from it
    expect(stored.size).toBe(0);
  });
});

describe('observe: an arrival by a typed command into look-alike rooms', () => {
  // the foot of a mountain in one area; its typed exit leads into an air area whose rooms share one title and one exit set (MAPID-02)
  const foot = area('wild', 'The Wilds', [room('f1', 'Beneath the Peak', ['N', 'S'])]);
  const air = area(
    'storm',
    'Inside the Storm',
    ['a1', 'a2', 'a3'].map((id) => room(id, 'Inside the Storm', ['N', 'E', 'S', 'W'], { sector: 'air' })),
  );
  const inside = (id: string) => hit(id, 'Inside the Storm', 'storm', 'Inside the Storm');
  const api = () =>
    fakeApi({
      search: (q) =>
        q.startsWith('Beneath')
          ? ok({ versionId: 'v1', q, total: 1, results: [hit('f1', 'Beneath the Peak', 'wild', 'The Wilds')] })
          : ok({ versionId: 'v1', q, total: 3, results: [inside('a1'), inside('a2'), inside('a3')] }),
      areas: { wild: foot, storm: air },
    });

  it('finds the area it led to by the title, with no move to follow, and does not call one of the look-alikes the room', async () => {
    const session = createWorldMapSession(api());
    const start = await session.observe({ title: 'Beneath the Peak', exits: ['N', 'S'] }, signal());
    expect(start).toMatchObject({ status: 'located', sure: true });
    // "enter storm" is not a compass move: the arrival carries none
    const entered = await session.observe({ title: 'Inside the Storm', exits: ['N', 'E', 'S', 'W'], move: null, changed: true }, signal());
    expect(entered).toMatchObject({ status: 'located', area: { id: 'storm' }, sure: false });
    expect(entered && 'roomIds' in entered && entered.roomIds.slice().sort()).toEqual(['a1', 'a2', 'a3']);
  });

  it('stays unsure after a second arrival that shows the same look-alike room, since nothing tells the rooms apart', async () => {
    const session = createWorldMapSession(api());
    await session.observe({ title: 'Inside the Storm', exits: ['N', 'E', 'S', 'W'], move: null, changed: true }, signal());
    const again = await session.observe({ title: 'Inside the Storm', exits: ['N', 'E', 'S', 'W'], move: 'N', changed: true }, signal());
    expect(again).toMatchObject({ status: 'located', sure: false });
    expect(again && 'roomIds' in again && again.roomIds).toHaveLength(3);
  });
});

describe('observe: the trail of the walk', () => {
  // the gate, then look-alike corridors c1..c4 in a row; the map is not certain of the links between them
  const row = () =>
    area(
      'row',
      'The Row',
      [
        room('gate', 'Row Gate', ['E']),
        ...['c1', 'c2', 'c3', 'c4'].map((id) => room(id, 'Row Hall', ['E', 'W'])),
        room('c5', 'Row Hall', ['E', 'W']),
        room('c6', 'Row Hall', ['E', 'W']),
      ],
      [
        link('gate', 'E', 'c1', 'candidate'),
        link('c1', 'E', 'c2', 'candidate'),
        link('c2', 'E', 'c3', 'confirmed'),
        link('c3', 'E', 'c4', 'candidate'),
        link('c4', 'E', 'c5', 'candidate'),
        link('c5', 'E', 'c6', 'candidate'),
      ],
    );
  const along = { title: 'Row Hall', exits: ['E', 'W'], move: 'E' as const };

  it('becomes sure in a run of look-alikes and learns the walk that led there', async () => {
    const { stored, links } = memoryLinks();
    const session = createWorldMapSession(walkApi({ row: row() }), links);
    await session.observe({ title: 'Row Gate', exits: ['E'] }, signal());
    expect(await session.observe(along, signal())).toMatchObject({ sure: false });
    expect(await session.observe(along, signal())).toMatchObject({ sure: false });
    expect(await session.observe(along, signal())).toMatchObject({ roomIds: ['c3'], sure: true });
    // the links the map is not certain of are now the player's own; the confirmed one needs nothing
    expect(Object.fromEntries(stored)).toEqual({ 'gate|E': 'c1', 'c1|E': 'c2' });
  });

  it('counts what the rooms of the walk showed, and follows nothing while a newer arrival waits', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const see = jest.spyOn(variants, 'see');
    const places = row();
    const session = createWorldMapSession(walkApi({ row: places }), undefined, { variants, today: () => '2026-03-01' });
    await session.observe({ title: 'Row Gate', exits: ['E', 'U'] }, signal());
    see.mockClear();
    const busy = { hurried: () => true };
    for (let i = 0; i < 2; i += 1) await session.observe(along, signal(), busy);
    expect(await session.observe(along, signal(), busy)).toMatchObject({ sure: false });
    expect(await session.observe(along, signal())).toMatchObject({ roomIds: ['c4'], sure: true });
    // the gate showed an exit the map does not list: counted again from the walk
    expect(see).toHaveBeenCalledWith('gate', expect.any(Number), '2026-03-01');
  });

  it('counts the description a pinned room printed when it differs from the map’s own, and no other', async () => {
    const variants = createRoomVariants(memoryKvStore(), 'dsl');
    const seen = jest.spyOn(variants, 'seeText');
    const places = row();
    const rooms = places.map.continents[0].areas[0].subzones[0].rooms;
    for (const r of rooms) r.description = r.id === 'gate' ? 'An iron gate.' : 'Cold stone.';
    const session = createWorldMapSession(walkApi({ row: places }), undefined, { variants, today: () => '2026-03-01' });
    await session.observe({ title: 'Row Gate', exits: ['E'], description: 'An iron gate.' }, signal());
    const warm = { ...along, description: 'Warm wood.' };
    for (let i = 0; i < 2; i += 1) await session.observe(warm, signal());
    expect(await session.observe(warm, signal())).toMatchObject({ roomIds: ['c3'], sure: true });
    const hash = hashText(normalizeDescription('Warm wood.'));
    const told = seen.mock.calls.map(([id]) => id);
    // c1 and c2 are the rooms only that walk can have passed; the gate printed the map's own text
    expect(told).toEqual(['c1', 'c2']);
    expect(told).not.toContain('gate');
    expect(seen).toHaveBeenCalledWith('c1', hash, '2026-03-01');
  });
});
