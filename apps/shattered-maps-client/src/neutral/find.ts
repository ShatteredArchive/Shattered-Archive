import type { MapFile } from '@shatteredarchive/shattered-maps-core';

/**
 * Finding a place by part of its name, in the map that is loaded (no server, no fog: the whole file is the haystack).
 * A pure index and a pure search: the index is built once per map (one pass, a folded title per room), the search is one pass over it.
 */

/** Fewer characters than this match nearly everything, so nothing is searched (a hint is shown instead). */
export const MIN_QUERY = 2;
/** Longer text is cut to this many characters, and the panel says so. */
export const MAX_QUERY = 100;
/** At most this many rooms are listed; the true total is still counted and shown. */
export const MAX_ROOM_HITS = 500;
/** At most this many continents and areas matched by their own name are listed; the rest are counted. */
export const MAX_PLACE_HITS = 20;

/** Case, accents and combining marks do not matter: "Café" finds "cafe" and the other way round. The typed text is matched as text, never as a pattern. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

interface IndexedRoom {
  id: string;
  title: string;
  key: string;
  area: number;
  subzoneId: string;
  floor: number | null;
}

interface IndexedPlace {
  kind: 'continent' | 'area';
  id: string;
  name: string;
  key: string;
  /** The continent's name for an area; empty for a continent. */
  where: string;
  rooms: number;
}

interface IndexedArea {
  id: string;
  name: string;
  continent: string;
  continentId: string;
}

export interface FindIndex {
  rooms: IndexedRoom[];
  areas: IndexedArea[];
  places: IndexedPlace[];
}

/** The index of nothing (before a search needs one). */
export const EMPTY_INDEX: FindIndex = { rooms: [], areas: [], places: [] };

/** Every live room (an alias is a name for another room, not a room), every area and every continent of `map`. */
export function buildFindIndex(map: MapFile): FindIndex {
  const index: FindIndex = { rooms: [], areas: [], places: [] };
  for (const continent of map.continents) {
    let continentRooms = 0;
    for (const area of continent.areas) {
      const areaIndex = index.areas.length;
      index.areas.push({ id: area.id, name: area.name, continent: continent.name, continentId: continent.id });
      let areaRooms = 0;
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) {
          if (room.aliasOf !== undefined) continue;
          areaRooms += 1;
          index.rooms.push({ id: room.id, title: room.title, key: fold(room.title), area: areaIndex, subzoneId: subzone.id, floor: room.coords === undefined ? null : (room.coords.z ?? 0) });
        }
      continentRooms += areaRooms;
      index.places.push({ kind: 'area', id: area.id, name: area.name, key: fold(area.name), where: continent.name, rooms: areaRooms });
    }
    index.places.push({ kind: 'continent', id: continent.id, name: continent.name, key: fold(continent.name), where: '', rooms: continentRooms });
  }
  return index;
}

export interface RoomHit {
  id: string;
  title: string;
}

/** Where choosing an area opens: the subzone and the floor that hold most of its matches (the lowest floor of equals), with one of those rooms to put the picture on. */
export interface OpenAt {
  roomId: string;
  subzoneId: string;
  floor: number | null;
}

export interface AreaGroup {
  areaId: string;
  areaName: string;
  /** All the matches in the area, listed or not. */
  count: number;
  rooms: RoomHit[];
  open: OpenAt;
}

export interface ContinentGroup {
  continentId: string;
  continentName: string;
  areas: AreaGroup[];
}

export interface PlaceHit {
  kind: 'continent' | 'area';
  id: string;
  name: string;
  where: string;
  rooms: number;
}

export interface FindResult {
  /** `idle`: nothing typed; `short`: too little to search; `ready`: searched (possibly with no match). */
  status: 'idle' | 'short' | 'ready';
  /** What was searched for: the typed text without the spaces around it, cut to `MAX_QUERY`. */
  query: string;
  /** The typed text was longer than `MAX_QUERY` and was cut. */
  clipped: boolean;
  places: PlaceHit[];
  /** Matching places beyond `MAX_PLACE_HITS`. */
  morePlaces: number;
  groups: ContinentGroup[];
  /** Every room that matches, whatever is listed. */
  total: number;
  /** Rooms listed (at most `MAX_ROOM_HITS`). */
  shown: number;
  /** The ids of every matching room (the picture rings the ones it draws). */
  matchIds: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

const empty = (status: FindResult['status'], query: string, clipped: boolean): FindResult => ({
  status,
  query,
  clipped,
  places: [],
  morePlaces: 0,
  groups: [],
  total: 0,
  shown: 0,
  matchIds: NONE,
});

const byText = (a: string, b: string): number => a.localeCompare(b);

/** Searches the titles of the rooms and the names of the areas and continents for `typed`. */
export function search(index: FindIndex, typed: string): FindResult {
  const trimmed = typed.trim();
  if (trimmed === '') return empty('idle', '', false);
  if (trimmed.length < MIN_QUERY) return empty('short', trimmed, false);
  const clipped = trimmed.length > MAX_QUERY;
  const query = clipped ? trimmed.slice(0, MAX_QUERY).trimEnd() : trimmed;
  const needle = fold(query);

  // one pass over the rooms: the matches of each area, and where its matches are thickest
  const perArea = new Map<number, { hits: IndexedRoom[]; spots: Map<string, { n: number; at: OpenAt }> }>();
  const matchIds = new Set<string>();
  for (const room of index.rooms) {
    if (!room.key.includes(needle)) continue;
    matchIds.add(room.id);
    let entry = perArea.get(room.area);
    if (!entry) perArea.set(room.area, (entry = { hits: [], spots: new Map() }));
    entry.hits.push(room);
    const spotKey = `${room.subzoneId}\u0000${room.floor ?? ''}`;
    const spot = entry.spots.get(spotKey);
    if (spot) spot.n += 1;
    else entry.spots.set(spotKey, { n: 1, at: { roomId: room.id, subzoneId: room.subzoneId, floor: room.floor } });
  }

  const named = index.places.filter((p) => p.key.includes(needle));
  const byName = (a: IndexedPlace, b: IndexedPlace): number => byText(a.name, b.name);
  const places = [...named.filter((p) => p.kind === 'continent').sort(byName), ...named.filter((p) => p.kind === 'area').sort(byName)];

  // continents by name, then areas by name, then rooms by title; only as many rooms are sorted and listed as the cap allows
  const wanted = [...perArea.keys()].sort((x, y) => {
    const a = index.areas[x];
    const b = index.areas[y];
    return byText(a.continent, b.continent) || byText(a.name, b.name) || byText(a.id, b.id);
  });
  const groups: ContinentGroup[] = [];
  let budget = MAX_ROOM_HITS;
  for (const areaIndex of wanted) {
    const area = index.areas[areaIndex];
    const entry = perArea.get(areaIndex) as NonNullable<ReturnType<typeof perArea.get>>;
    const sorted = budget > 0 ? entry.hits.sort((a, b) => byText(a.title, b.title) || byText(a.id, b.id)).slice(0, budget) : [];
    budget -= sorted.length;
    // the thickest spot: most matches, then the lowest floor, then the subzone id (a stable choice)
    const best = [...entry.spots.values()].sort((a, b) => b.n - a.n || (a.at.floor ?? -Infinity) - (b.at.floor ?? -Infinity) || byText(a.at.subzoneId, b.at.subzoneId))[0];
    const group: AreaGroup = { areaId: area.id, areaName: area.name, count: entry.hits.length, rooms: sorted.map((r) => ({ id: r.id, title: r.title })), open: best.at };
    let continent = groups[groups.length - 1];
    if (!continent || continent.continentId !== area.continentId) groups.push((continent = { continentId: area.continentId, continentName: area.continent, areas: [] }));
    continent.areas.push(group);
  }

  return {
    status: 'ready',
    query,
    clipped,
    places: places.slice(0, MAX_PLACE_HITS).map((p) => ({ kind: p.kind, id: p.id, name: p.name, where: p.where, rooms: p.rooms })),
    morePlaces: Math.max(0, places.length - MAX_PLACE_HITS),
    groups,
    total: matchIds.size,
    shown: MAX_ROOM_HITS - budget,
    matchIds,
  };
}
