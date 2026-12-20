import type { ApiResult, LoadedArea, SearchHit, SearchResult, WorldMapApi, WorldMapIndex } from './api';
import {
  MAX_PAGES,
  MAX_PLACES,
  busiestMatch,
  findRooms,
  groupMatches,
  marksNote,
  matchFloors,
  matchPlaces,
  queryProblem,
  searchProblem,
} from './search';

const hit = (roomId: string, areaId = 'town', title = 'Road'): SearchHit => ({
  roomId,
  title,
  areaId,
  areaName: areaId,
  subzoneId: 'main',
});
const many = (n: number): SearchHit[] => Array.from({ length: n }, (_, i) => hit(`r${i}`));
const signal = new AbortController().signal;

/** A search that serves `all` 100 at a time, as the site does. */
function paged(all: SearchHit[]) {
  const search = jest.fn(async (q: string, _signal: AbortSignal, offset = 0): Promise<ApiResult<SearchResult>> => {
    const results = all.slice(offset, offset + 100);
    const next = offset + results.length;
    return { ok: true, value: { versionId: 'v1', q, total: all.length, results, nextOffset: next < all.length ? next : null } };
  });
  return { search } as unknown as Pick<WorldMapApi, 'search'> & { search: jest.Mock };
}
const found = async (api: Pick<WorldMapApi, 'search'>, visible: ReadonlySet<string> | null = null) => {
  const result = await findRooms(api, 'road', signal, visible);
  if (!result.ok) throw new Error('not ok');
  return result.value;
};

describe('queryProblem', () => {
  it('refuses under 2 or over 100 characters, spaces not counted', () => {
    expect(queryProblem(' a ')).toMatch(/at least 2/);
    expect(queryProblem('x'.repeat(101))).toMatch(/100 letters at most/);
    expect(queryProblem(' ab ')).toBeNull();
    expect(queryProblem('x'.repeat(100))).toBeNull();
  });
});

describe('findRooms', () => {
  it('follows the pages to the last one', async () => {
    const api = paged(many(250));
    const { hits, cut } = await found(api);
    expect(api.search.mock.calls.map((c) => c[2])).toEqual([0, 100, 200]);
    expect([hits.length, cut]).toEqual([250, false]);
  });

  it('lists 500 and says there were more, but not when there are exactly 500', async () => {
    const more = await found(paged(many(501)));
    expect([more.hits.length, more.cut]).toEqual([500, true]);
    const exact = await found(paged(many(500)));
    expect([exact.hits.length, exact.cut]).toEqual([500, false]);
  });

  it('finds the only visible match on a later page, and keeps hidden rooms out', async () => {
    const api = paged(many(750));
    const { hits, cut } = await found(api, new Set(['r705']));
    expect(hits.map((h) => h.roomId)).toEqual(['r705']);
    expect(cut).toBe(false);
    expect(api.search).toHaveBeenCalledTimes(8);
  });

  it('stops after its page limit and says there were more', async () => {
    const api = paged(many(MAX_PAGES * 100 + 1));
    const { hits, cut } = await found(api, new Set<string>());
    expect([hits.length, cut]).toEqual([0, true]);
    expect(api.search).toHaveBeenCalledTimes(MAX_PAGES);
  });

  it('lists a room once, and never asks the same page again', async () => {
    const search = jest.fn(
      async (): Promise<ApiResult<SearchResult>> => ({
        ok: true,
        value: { versionId: 'v1', q: 'road', total: 2, results: [hit('a'), hit('a')], nextOffset: 0 },
      }),
    );
    const { hits, cut } = await found({ search });
    expect([hits.length, cut, search.mock.calls.length]).toEqual([1, false, 1]);
  });

  it('answers the failure of any page', async () => {
    const search = jest.fn(async (): Promise<ApiResult<SearchResult>> => ({ ok: false, error: { kind: 'offline' } }));
    expect(await findRooms({ search }, 'road', signal, null)).toEqual({ ok: false, error: { kind: 'offline' } });
  });

  it('says why a search could not run', () => {
    expect(searchProblem({ kind: 'offline' })).toBe('The map is offline.');
    expect(searchProblem({ kind: 'http', status: 500, message: 'The map is damaged.' })).toBe('The map is damaged.');
    expect(searchProblem({ kind: 'invalid' })).toBe('The search answer was not understood.');
  });
});

describe('groupMatches', () => {
  const index = {
    continents: [
      { id: 'z', name: 'Zandar' },
      { id: 'a', name: 'algoron' },
      { id: 'e', name: 'Empty' },
    ],
    areas: [
      { id: 'sand', name: 'Sand Flats', continentId: 'z' },
      { id: 'town', name: 'Old Town', continentId: 'a' },
      { id: 'wood', name: 'Dark Wood', continentId: 'a' },
    ],
  } as unknown as WorldMapIndex;

  it('puts matches under continent and area by name, numbering rooms that share a title', () => {
    const groups = groupMatches(
      [hit('1', 'town'), hit('2', 'sand', ''), hit('3', 'town', 'Inn'), hit('4', 'town'), hit('5', 'wood'), hit('6', 'gone')],
      index,
    );
    expect(groups.map((g) => [g.name, g.areas.map((a) => [a.name, a.rooms.map((r) => r.label)])])).toEqual([
      [
        'algoron',
        [
          ['Dark Wood', ['Road']],
          ['Old Town', ['Road (1 of 2)', 'Inn', 'Road (2 of 2)']],
        ],
      ],
      ['Zandar', [['Sand Flats', ['(no title)']]]],
    ]);
  });
});

describe('the floor of the matches', () => {
  const area = {
    map: {
      continents: [
        {
          areas: [
            {
              subzones: [
                {
                  rooms: [
                    { id: 'a', coords: { x: 0, y: 0, z: 1 } },
                    { id: 'b', coords: { x: 1, y: 0, z: 1 } },
                    { id: 'c', coords: { x: 2, y: 0, z: 0 } },
                    { id: 'd', coords: { x: 3, y: 0 } },
                    { id: 'e' },
                    { id: 'f', coords: { x: 4, y: 0, z: -2 } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  } as unknown as LoadedArea;

  it('opens the floor holding the most, the nearest the ground on a tie', () => {
    expect(busiestMatch(matchFloors(area, new Set(['a', 'b', 'c'])))).toBe('a');
    expect(busiestMatch(matchFloors(area, new Set(['a', 'c'])))).toBe('c');
    expect(busiestMatch(matchFloors(area, new Set(['f', 'd'])))).toBe('d');
    expect(busiestMatch(matchFloors(area, new Set(['e', 'zz'])))).toBeNull();
  });

  it('says how many are on the floor shown and how many elsewhere', () => {
    const floors = matchFloors(area, new Set(['a', 'b', 'c']));
    expect(marksNote(floors, 3, 1, 'road')).toBe('Marked: 2 on this floor for “road” · 1 on other floors');
    expect(marksNote(floors, 2, 1, 'road')).toBe('Marked: 2 on this floor for “road”');
  });
});

describe('matchPlaces', () => {
  const index: WorldMapIndex = {
    available: true,
    versionId: 'v1',
    credits: [],
    continents: [
      { id: 'c2', name: 'Gahboom Isles', areas: 1, rooms: 1 },
      { id: 'c1', name: 'Arkane', areas: 2, rooms: 4 },
      { id: 'c3', name: 'Gahboom Void', areas: 0, rooms: 0 },
    ],
    areas: [
      {
        id: 'hill',
        name: 'Gahboom Hill',
        continentId: 'c1',
        rooms: 4,
        subzones: [
          { id: 'guild', name: 'Gahboom Philosophy Guild', rooms: 1 },
          { id: 'factory', name: 'Gahboom Factory', rooms: 2 },
        ],
      },
      { id: 'bay', name: 'A Gahboom Bay', continentId: 'c2', rooms: 1 },
    ],
  };

  it('lists continents with areas first, then areas, then parts of areas with their area, each by name and ignoring case', () => {
    expect(matchPlaces(index, '  gahBOOM ')).toEqual({
      places: [
        { kind: 'continent', id: 'c2', name: 'Gahboom Isles' },
        { kind: 'area', id: 'bay', name: 'A Gahboom Bay' },
        { kind: 'area', id: 'hill', name: 'Gahboom Hill' },
        { kind: 'subzone', id: 'factory', name: 'Gahboom Factory', areaId: 'hill', areaName: 'Gahboom Hill' },
        { kind: 'subzone', id: 'guild', name: 'Gahboom Philosophy Guild', areaId: 'hill', areaName: 'Gahboom Hill' },
      ],
      more: 0,
    });
    expect(matchPlaces(index, 'nothing like it')).toEqual({ places: [], more: 0 });
  });

  it('lists only so many and counts the rest', () => {
    const areas = Array.from({ length: MAX_PLACES + 3 }, (_, i) => ({ id: `a${i}`, name: `Wood ${i}`, continentId: 'c1', rooms: 1 }));
    const found = matchPlaces({ ...index, areas }, 'wood');
    expect(found.places).toHaveLength(MAX_PLACES);
    expect(found.more).toBe(3);
  });
});
