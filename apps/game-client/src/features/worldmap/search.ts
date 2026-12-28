// apps/game-client/src/features/worldmap/search.ts
//
// Finding a room by part of its name: follow the site's result pages, keep what fog of war lets the player see, group by continent and area, and
// say which floor of an opened area to show. The same rules as the website and the phone (docs/shattered-maps/finding-and-browsing.md).
// Placing the player also uses api.search, but asks for one page itself and is not affected by anything here.

import type { ApiError, ApiResult, LoadedArea, SearchHit, WorldMapApi, WorldMapIndex } from './api';

export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
/** Matches listed before the search stops and says so. */
export const MAX_MATCHES = 500;
/** Result pages asked for at most: with fog on most matches may be hidden, so more can be looked through than are listed. */
export const MAX_PAGES = 20;

/** Why this text cannot be searched for, or null when it can. */
export function queryProblem(text: string): string | null {
  const q = text.trim();
  if (q.length < MIN_QUERY) return `Type at least ${MIN_QUERY} letters of a name.`;
  if (q.length > MAX_QUERY) return `That is too long: ${MAX_QUERY} letters at most.`;
  return null;
}

export interface RoomMatches {
  hits: SearchHit[];
  /** More rooms match than are listed. */
  cut: boolean;
}

/** Every match, page after page, until MAX_MATCHES are listed. `visible` (fog of war) keeps only those rooms; null keeps all. */
export async function findRooms(
  api: Pick<WorldMapApi, 'search'>,
  q: string,
  signal: AbortSignal,
  visible: ReadonlySet<string> | null,
): Promise<ApiResult<RoomMatches>> {
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await api.search(q, signal, offset);
    if (!result.ok) return result;
    for (const hit of result.value.results) {
      if (seen.has(hit.roomId) || (visible !== null && !visible.has(hit.roomId))) continue;
      seen.add(hit.roomId);
      if (hits.length === MAX_MATCHES) return { ok: true, value: { hits, cut: true } };
      hits.push(hit);
    }
    const next = result.value.nextOffset;
    if (typeof next !== 'number' || next <= offset) return { ok: true, value: { hits, cut: false } };
    offset = next;
  }
  return { ok: true, value: { hits, cut: true } };
}

export function searchProblem(error: ApiError): string {
  if (error.kind === 'offline') return 'The map is offline.';
  return error.kind === 'http' ? error.message : 'The search answer was not understood.';
}

/** Places listed by name before the rest are only counted. */
export const MAX_PLACES = 20;

/** A continent, an area or a named part of an area whose name matched. */
export type Place =
  | { kind: 'continent'; id: string; name: string }
  | { kind: 'area'; id: string; name: string }
  | { kind: 'subzone'; id: string; name: string; areaId: string; areaName: string };

export interface MatchRoom {
  roomId: string;
  /** The title, numbered when several rooms of the area share it. */
  label: string;
}
export interface MatchArea {
  id: string;
  name: string;
  rooms: MatchRoom[];
}
export interface MatchGroup {
  id: string;
  name: string;
  areas: MatchArea[];
}

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

function labelled(hits: readonly SearchHit[]): MatchRoom[] {
  const all = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const hit of hits) all.set(hit.title, (all.get(hit.title) ?? 0) + 1);
  return hits.map(({ roomId, title }) => {
    const total = all.get(title) as number;
    const at = (seen.get(title) ?? 0) + 1;
    seen.set(title, at);
    const name = title || '(no title)';
    return { roomId, label: total < 2 ? name : `${name} (${at} of ${total})` };
  });
}

/** Continent, then area, both alphabetical. A match whose area the index does not list is left out. */
export function groupMatches(hits: readonly SearchHit[], index: WorldMapIndex): MatchGroup[] {
  const inArea = new Map<string, SearchHit[]>();
  for (const hit of hits) {
    const list = inArea.get(hit.areaId);
    if (list) list.push(hit);
    else inArea.set(hit.areaId, [hit]);
  }
  return [...index.continents]
    .sort(byName)
    .map((continent) => ({
      id: continent.id,
      name: continent.name,
      areas: index.areas
        .filter((area) => area.continentId === continent.id && inArea.has(area.id))
        .sort(byName)
        .map((area) => ({ id: area.id, name: area.name, rooms: labelled(inArea.get(area.id) as SearchHit[]) })),
    }))
    .filter((group) => group.areas.length > 0);
}

/**
 * The places whose name holds the text, ignoring case: continents, then areas, then parts of areas, each alphabetical. They come from the index, so
 * fog of war does not hide them (the area list shows every name too).
 */
export function matchPlaces(index: WorldMapIndex, q: string): { places: Place[]; more: number } {
  const wanted = q.trim().toLowerCase();
  const holds = ({ name }: { name: string }): boolean => name.toLowerCase().includes(wanted);
  const used = new Set(index.areas.map((area) => area.continentId));
  const all: Place[] = [
    ...index.continents
      .filter((continent) => used.has(continent.id) && holds(continent))
      .sort(byName)
      .map(({ id, name }): Place => ({ kind: 'continent', id, name })),
    ...index.areas
      .filter(holds)
      .sort(byName)
      .map(({ id, name }): Place => ({ kind: 'area', id, name })),
    ...index.areas
      .flatMap((area) => (area.subzones ?? []).filter(holds).map(({ id, name }) => ({ kind: 'subzone' as const, id, name, areaId: area.id, areaName: area.name })))
      .sort(byName),
  ];
  return { places: all.slice(0, MAX_PLACES), more: Math.max(0, all.length - MAX_PLACES) };
}

/** The floor of each of the wanted rooms the area holds a place for. */
export function matchFloors(area: LoadedArea, ids: ReadonlySet<string>): Map<string, number> {
  const floors = new Map<string, number>();
  for (const continent of area.map.continents)
    for (const part of continent.areas)
      for (const subzone of part.subzones)
        for (const room of subzone.rooms) if (ids.has(room.id) && room.coords) floors.set(room.id, room.coords.z ?? 0);
  return floors;
}

/** The room to centre on when an area is opened with its matches: the first one on the floor holding the most (nearest the ground on a tie). */
export function busiestMatch(floors: ReadonlyMap<string, number>): string | null {
  const count = new Map<number, number>();
  for (const z of floors.values()) count.set(z, (count.get(z) ?? 0) + 1);
  let best: number | null = null;
  for (const [z, n] of count) {
    const most = best === null ? 0 : (count.get(best) as number);
    if (best === null || n > most || (n === most && Math.abs(z) < Math.abs(best))) best = z;
  }
  for (const [id, z] of floors) if (z === best) return id;
  return null;
}

/** The status line while an area's matches are marked. */
export function marksNote(floors: ReadonlyMap<string, number>, total: number, z: number | null, q: string): string {
  let here = 0;
  for (const floor of floors.values()) if (floor === z) here += 1;
  const elsewhere = total - here;
  return `Marked: ${here} on this floor for “${q}”${elsewhere > 0 ? ` · ${elsewhere} on other floors` : ''}`;
}
