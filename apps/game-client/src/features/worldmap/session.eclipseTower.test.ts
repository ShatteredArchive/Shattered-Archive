// The way into the Eclipse Tower, walked through the real session with the titles and exits the published map has (the fixture is taken from it).
// Why it exists: the game renamed the two rooms at the base of the tower, the map did not know the new titles, and the position was lost for
// the whole stretch. T1 pins the walk on the published rooms (new titles and the older ones), T2 pins what the player sees when the tower rooms
// are not on the map. The fixture has no description and no log line.
import type { MapFile, Room } from '@shatteredarchive/shattered-maps-core';
import type { LoadedArea, SearchHit, WorldMapApi, WorldMapIndex } from './api';
import fs from 'node:fs';
import path from 'node:path';
import { createWorldMapSession, normalizeTitle, type Location } from './session';

interface FixtureRoom {
  id: string;
  title: string;
  altTitles?: string[];
  exits: Record<string, string>;
  coords?: { x: number; y: number; z: number };
}
interface FixtureArea {
  id: string;
  name: string;
  rooms: FixtureRoom[];
  links: unknown[];
  typedLinks: unknown[];
}
interface Step {
  command: string;
  move: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'U' | 'D' | null;
  changed?: boolean;
  title: string;
  exits: string[];
  expect: string;
}
// read from disk: the project's tsconfig lists JSON files by folder, and this one is test data only
const fixtureText = fs.readFileSync(path.join(__dirname, '__fixtures__', 'eclipseTowerWalk.json'), 'utf8');
const fixture = JSON.parse(fixtureText) as {
  towerRooms: string[];
  areas: FixtureArea[];
  walks: { in: Step[]; orb: Step[]; oldTitles: Step[] };
};

const signal = () => new AbortController().signal;
const ok = <T>(value: T) => ({ ok: true as const, value });

function loaded(a: FixtureArea, without: ReadonlySet<string>, olderTitles: boolean): LoadedArea {
  const rooms = a.rooms
    .filter((r) => !without.has(r.id))
    .map((r) => ({ ...r, ...(olderTitles ? {} : { altTitles: undefined }), sources: [] }) as unknown as Room);
  const links = (a.links as { from: string; to: string | null }[]).filter(
    (l) => !without.has(l.from) && !(l.to !== null && without.has(l.to)),
  );
  const map = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'C',
        areas: [
          {
            id: a.id,
            name: a.name,
            placement: null,
            subzones: [{ id: `${a.id}-main`, name: 'Main', kind: 'consistent', rooms }],
          },
        ],
      },
    ],
    links,
    typedLinks: a.typedLinks,
  } as unknown as MapFile;
  return { id: a.id, name: a.name, continentId: 'c1', versionId: 'v1', credits: ['Azah'], map };
}

/** The site's /search over the same rooms: a room is found by its title or an older one; `matchedTitle` names the older title that matched. */
function siteSearch(areas: readonly LoadedArea[]) {
  return (q: string) => {
    const text = q.trim().toLowerCase();
    const results: SearchHit[] = [];
    for (const area of areas) {
      for (const sz of area.map.continents[0].areas[0].subzones) {
        for (const r of sz.rooms) {
          const older = (r.altTitles ?? []).filter((t) => t.toLowerCase().includes(text));
          const own = r.title.toLowerCase().includes(text);
          if (!own && older.length === 0) continue;
          const exact = older.find((t) => t.toLowerCase() === text) ?? older[0];
          results.push({
            roomId: r.id,
            title: r.title,
            matchedTitle: r.title.toLowerCase() === text ? null : (exact ?? null),
            areaId: area.id,
            areaName: area.name,
            subzoneId: sz.id,
          });
        }
      }
    }
    return ok({ versionId: 'v1', q, total: results.length, results });
  };
}

function apiOver(without: ReadonlySet<string>, olderTitles: boolean) {
  const areas = fixture.areas.map((a) => loaded(a, without, olderTitles));
  const index: WorldMapIndex = {
    available: true,
    versionId: 'v1',
    credits: ['Azah'],
    continents: [],
    areas: areas.map((a) => ({ id: a.id, name: a.name, continentId: 'c1', rooms: 1 })),
  };
  const search = siteSearch(areas);
  const api = {
    checkFresh: jest.fn(async (): Promise<void> => undefined),
    getIndex: jest.fn(async () => ok(index)),
    search: jest.fn(async (q: string) => search(q)),
    getArea: jest.fn(async (id: string) => {
      const found = areas.find((a) => a.id === id);
      return found
        ? ok(found)
        : { ok: false as const, error: { kind: 'http' as const, status: 404, message: 'No such area' } };
    }),
  };
  return api as typeof api & WorldMapApi;
}

async function play(steps: readonly Step[], without: ReadonlySet<string>, olderTitles = true): Promise<Location[]> {
  const session = createWorldMapSession(apiOver(without, olderTitles));
  const seen: Location[] = [];
  for (const s of steps) {
    const answer = await session.observe(
      { title: s.title, exits: s.exits, move: s.move, ...(s.changed === undefined ? {} : { changed: s.changed }) },
      signal(),
    );
    // null means a newer observation replaced this one; the walk waits for each answer, so it never happens here
    if (answer === null) throw new Error(`the observation of "${s.title}" was replaced`);
    seen.push(answer);
  }
  return seen;
}

const NONE: ReadonlySet<string> = new Set();
const TOWER: ReadonlySet<string> = new Set(fixture.towerRooms);
const roomIdsOf = (l: Location): string[] => (l.status === 'located' ? l.roomIds : []);

describe('the Eclipse Tower walk, T1: with the tower rooms on the map', () => {
  it('places every arrival of the way in, through the mirror, and tells the room by its title', async () => {
    const seen = await play(fixture.walks.in, NONE);
    expect(seen.map((l) => l.status)).toEqual(['located', 'located', 'located', 'located', 'located']);
    expect(seen.map(roomIdsOf)).toEqual(fixture.walks.in.map((s) => [s.expect]));
    // each title is the only room of its name in the fixture, so every step is sure, the typed arrival through the mirror included (C5, C6)
    expect(seen.map((l) => (l.status === 'located' ? l.sure : null))).toEqual([true, true, true, true, true]);
    // the mirror lands in the other area
    const areaOf = seen.map((l) => (l.status === 'located' ? l.area.id : null));
    expect(areaOf).toEqual(['az-a182', 'az-a182', 'az-a276', 'az-a276', 'umbrus-caelum']);
  });

  it('keeps the room for the repeat after "open west" (no move, nothing changed)', async () => {
    const seen = await play(fixture.walks.in.slice(0, 2), NONE);
    expect(seen.map(roomIdsOf)).toEqual([['az11086'], ['az11086']]);
  });

  it('places the way out through the orb and back down, a typed arrival with no move each time', async () => {
    const seen = await play(fixture.walks.orb, NONE);
    expect(seen.map(roomIdsOf)).toEqual(fixture.walks.orb.map((s) => [s.expect]));
    expect(seen.every((l) => l.status === 'located' && l.sure)).toBe(true);
  });

  it('still places the player when the game prints the older titles of the two rooms', async () => {
    const seen = await play(fixture.walks.oldTitles, NONE);
    expect(seen.map(roomIdsOf)).toEqual(fixture.walks.oldTitles.map((s) => [s.expect]));
    expect(seen.every((l) => l.status === 'located' && l.sure)).toBe(true);
  });

  it('would lose the older titles if the rooms did not carry them (the older titles are what places these two steps)', async () => {
    const seen = await play(fixture.walks.oldTitles, NONE, false);
    expect(seen.map((l) => l.status)).toEqual(['unmapped', 'unmapped']);
  });
});

describe('the Eclipse Tower walk, T2: with the tower rooms missing from the map', () => {
  it('is unmapped for exactly the tower titles and places the player again at the next room the map has', async () => {
    const seen = await play(fixture.walks.in, TOWER);
    expect(seen.map((l) => l.status)).toEqual(['located', 'located', 'unmapped', 'unmapped', 'located']);
    expect(seen.map(roomIdsOf)).toEqual([['az11086'], ['az11086'], [], [], ['umbrus-caelum-r12']]);
  });

  it('is not narrowed by the room before the stretch: a title with look-alikes is placed by its own exits', async () => {
    const hallway = (exits: string[], expect: string): Step => ({
      command: 'n',
      move: 'N',
      title: 'A Darkened Hallway',
      exits,
      expect,
    });
    const before = fixture.walks.in.slice(0, 4);
    for (const [exits, expected] of [
      [['N', 'E', 'S', 'W', 'D'], 'az17880'],
      [['N', 'E', 'S', 'W'], 'az17882'],
      [['E', 'S', 'W'], 'az17893'],
    ] as const) {
      const seen = await play([...before, hallway([...exits], expected)], TOWER);
      const last = seen[seen.length - 1];
      expect(last.status).toBe('located');
      expect(roomIdsOf(last)).toEqual([expected]);
    }
  });
});

describe('the Eclipse Tower walk, T3: the fixture', () => {
  it('keeps no description, no source and no host name (the walk is titles, exits and links only)', () => {
    const text = fixtureText;
    expect(text).not.toMatch(/"description"|"sources"|"text"/);
    expect(text).not.toMatch(/dsl-mud|localhost|127\.0\.0\.1|docker|\.org|\.com|:\d{4}/i);
  });

  it('has the two tower rooms, each with its older title, and the exits the walk uses', () => {
    const keep = fixture.areas.find((a) => a.id === 'az-a276');
    expect(keep).toBeDefined();
    const rooms = new Map((keep?.rooms ?? []).map((r) => [r.id, r]));
    expect(rooms.get('az17898')).toMatchObject({ title: 'Eclipse Tower', altTitles: ['Common Room of Eclipse Tower'] });
    expect(rooms.get('az17899')).toMatchObject({ title: 'Eclipse Tower Gateway', altTitles: ['Tower Gateway'] });
    expect(Object.keys(rooms.get('az17898')?.exits ?? {}).sort()).toEqual(['D', 'U']);
    expect(Object.keys(rooms.get('az17899')?.exits ?? {}).sort()).toEqual(['E', 'U']);
    // every printed title of the walks is a title or an older title of the room it says it is
    const all = new Map(fixture.areas.flatMap((a) => a.rooms).map((r) => [r.id, r]));
    for (const s of [...fixture.walks.in, ...fixture.walks.orb, ...fixture.walks.oldTitles]) {
      const r = all.get(s.expect);
      expect([r?.title, ...(r?.altTitles ?? [])].map((t) => normalizeTitle(t ?? ''))).toContain(
        normalizeTitle(s.title),
      );
    }
  });
});
