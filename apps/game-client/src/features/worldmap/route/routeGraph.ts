// apps/game-client/src/features/worldmap/route/routeGraph.ts
//
// The map as the route search sees it: one room at a time, from the area pages the map client already loads. Rooms are not fetched singly; a
// room's area is loaded whole the first time one of its rooms is asked for, and kept for the search. Two limits keep a search from loading
// the world: a corridor (the areas on the shortest area-level paths between start and goal, plus a margin, read from the exits between
// areas the index lists) and `maxAreasLoaded`. A room in an area outside the corridor is not crossed; past the cap the search ends with
// `limit`, never with a partial path (see findRoute). Both bound only the pages still to be loaded: an area the route skeleton holds is
// searched at once, whatever the corridor, and every page that is loaded is handed to the skeleton for the next search.
//
// The graph is built for one search and one AbortSignal: a new map version means a new graph.

import type { AreaLink, RouteExpansion, RouteGraph, RouteNode } from '@shatteredarchive/shattered-maps-core';
import type { ApiError, WorldMapApi, WorldMapIndex } from '../api';
import { indexArea, nodeOf, withoutBlocked, type IndexedArea } from './routeNodes';
import type { RouteSkeleton } from './routeSkeleton';

export const DEFAULT_MAX_AREAS_LOADED = 60;
/** Extra area hops past the shortest area-level path that still count as the corridor. */
export const CORRIDOR_SLACK = 2;

export interface RouteGraphOptions {
  api: WorldMapApi;
  index: WorldMapIndex;
  signal: AbortSignal;
  /** Map area ids the search may load; `null` or absent means any (the cap still applies). */
  corridor?: ReadonlySet<string> | null;
  maxAreasLoaded?: number;
  /**
   * An exit the game has shown not to exist (the map lists a way the room does not have): true leaves that exit out of the room's edges, so
   * the search goes another way. `dir` is the exit's direction as the map has it.
   */
  blocked?: (roomId: string, dir: string) => boolean;
  /** The areas already held for good; their rooms are searched with no page load, outside the corridor and past the cap. */
  skeleton?: RouteSkeleton;
  /** Exits the map does not have but the player does (their own portals), laid over each room as it is read. */
  overlay?: (node: RouteNode) => RouteNode;
}

export interface RouteGraphStats {
  areasLoaded: number;
  /** Rooms the search asked for that lie outside the corridor. */
  outsideCorridor: number;
  /** The load cap was reached. */
  capReached: boolean;
}

export interface ClientRouteGraph extends RouteGraph {
  stats(): RouteGraphStats;
  /** The last failure of a site call, for the panel's "try again" line. */
  lastError(): ApiError | null;
  /** The map area a room belongs to, once the graph has met it. */
  areaOf(roomId: string): string | undefined;
  /** The title of a room the graph has loaded, if it has a title. */
  titleOf(roomId: string): string | undefined;
  /**
   * Loads the pages of the areas these rooms are in that the graph has not got (a room the skeleton served has no title yet), so `titleOf`
   * answers for them. Outside the corridor and the cap: the rooms are those of a route already found. A page that cannot be loaded is skipped.
   */
  loadTitles(roomIds: readonly string[], signal?: AbortSignal): Promise<void>;
}

type Loaded = IndexedArea;

function addTo(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/**
 * The areas worth loading to get from `starts` to `goals`: those whose hop distance from a start plus the distance to a goal is at most the
 * shortest plus `slack`. Null when the area-level exits do not connect them (the search is then bounded by the load cap alone).
 */
export function areaCorridor(
  areaLinks: readonly Pick<AreaLink, 'from' | 'to' | 'count'>[] | undefined,
  starts: readonly string[],
  goals: readonly string[],
  slack: number = CORRIDOR_SLACK,
): Set<string> | null {
  if (!areaLinks || starts.length === 0 || goals.length === 0) return null;
  const forward = new Map<string, string[]>();
  const backward = new Map<string, string[]>();
  for (const link of areaLinks) {
    if (link.count <= 0) continue;
    addTo(forward, link.from, link.to);
    addTo(backward, link.to, link.from);
  }
  const distances = (from: readonly string[], edges: Map<string, string[]>): Map<string, number> => {
    const dist = new Map<string, number>();
    let frontier = [...new Set(from)];
    for (const id of frontier) dist.set(id, 0);
    for (let d = 1; frontier.length > 0; d += 1) {
      const next: string[] = [];
      for (const id of frontier)
        for (const to of edges.get(id) ?? [])
          if (!dist.has(to)) {
            dist.set(to, d);
            next.push(to);
          }
      frontier = next;
    }
    return dist;
  };
  const fromStart = distances(starts, forward);
  const toGoal = distances(goals, backward);
  let shortest = Infinity;
  for (const [id, d] of fromStart) shortest = Math.min(shortest, d + (toGoal.get(id) ?? Infinity));
  if (!Number.isFinite(shortest)) return null;
  const corridor = new Set<string>([...starts, ...goals]);
  for (const [id, d] of fromStart) if (d + (toGoal.get(id) ?? Infinity) <= shortest + slack) corridor.add(id);
  return corridor;
}

export function createRouteGraph(options: RouteGraphOptions): ClientRouteGraph {
  const { api, index: siteIndex, signal } = options;
  const corridor = options.corridor ?? null;
  const maxAreas = options.maxAreasLoaded ?? DEFAULT_MAX_AREAS_LOADED;
  const areaIdByName = new Map(siteIndex.areas.map((a) => [a.name, a.id] as const));
  const { skeleton } = options;
  const roomArea = new Map<string, string>();
  const loadedAreas = new Map<string, Loaded>();
  const loads = new Map<string, Promise<Loaded | 'error' | 'outside' | 'limit'>>();
  let areasLoaded = 0;
  let outsideCorridor = 0;
  let capReached = false;
  let failure: ApiError | null = null;

  const areaIdOfName = (name: string): string | undefined => areaIdByName.get(name);

  function remember(loaded: Loaded): void {
    loadedAreas.set(loaded.area.id, loaded);
    for (const id of loaded.index.rooms.keys()) roomArea.set(id, loaded.area.id);
    // the rooms past an exit that leaves the area say which area they are in, by name: no request is needed to find it
    for (const room of loaded.area.beyond ?? []) {
      const id = areaIdByName.get(room.areaName);
      if (id !== undefined && !roomArea.has(room.id)) roomArea.set(room.id, id);
    }
  }

  function load(areaId: string): Promise<Loaded | 'error' | 'outside' | 'limit'> {
    const known = loads.get(areaId);
    if (known) return known;
    const job = (async (): Promise<Loaded | 'error' | 'outside' | 'limit'> => {
      if (corridor && !corridor.has(areaId)) {
        outsideCorridor += 1;
        return 'outside';
      }
      if (areasLoaded >= maxAreas) {
        capReached = true;
        return 'limit';
      }
      areasLoaded += 1;
      const result = await api.getArea(areaId, signal);
      if (!result.ok) {
        failure = result.error;
        areasLoaded -= 1;
        return 'error';
      }
      const loaded = indexArea(result.value);
      remember(loaded);
      skeleton?.absorb(loaded, areaIdOfName);
      return loaded;
    })();
    loads.set(areaId, job);
    return job;
  }

  const shape = (node: RouteNode): RouteNode => {
    const open = withoutBlocked(node, options.blocked);
    return options.overlay ? options.overlay(open) : open;
  };

  async function expand(roomId: string): Promise<RouteExpansion> {
    // a room of an area the skeleton holds needs no page, so neither the corridor nor the cap applies to it
    const held = skeleton?.node(roomId);
    if (held) {
      roomArea.set(roomId, held.areaId);
      return { ok: true, node: shape(held) };
    }
    let areaId = roomArea.get(roomId) ?? skeleton?.areaOf(roomId);
    if (areaId === undefined) {
      const found = await api.getRoomArea(roomId, signal);
      if (!found.ok) {
        if (found.error.kind === 'http' && found.error.status === 404) return { ok: false, reason: 'unmapped' };
        failure = found.error;
        return { ok: false, reason: 'error' };
      }
      areaId = found.value.areaId;
      roomArea.set(roomId, areaId);
    }
    // the area is held and the room is not in it: no page would say more
    if (skeleton?.has(areaId)) return { ok: false, reason: 'unmapped' };
    const loaded = await load(areaId);
    if (loaded === 'error') return { ok: false, reason: 'error' };
    if (loaded === 'limit') return { ok: false, reason: 'limit' };
    if (loaded === 'outside') return { ok: false, reason: 'unmapped' };
    const node = nodeOf(loaded, roomId);
    if (!node) return { ok: false, reason: 'unmapped' };
    return { ok: true, node: shape(node) };
  }

  async function loadTitles(roomIds: readonly string[], titleSignal: AbortSignal = signal): Promise<void> {
    const wanted = new Set<string>();
    for (const id of roomIds) {
      const areaId = roomArea.get(id) ?? skeleton?.areaOf(id);
      if (areaId !== undefined && !loadedAreas.has(areaId)) wanted.add(areaId);
    }
    for (const areaId of wanted) {
      const result = await api.getArea(areaId, titleSignal);
      if (!result.ok) continue;
      const loaded = indexArea(result.value);
      remember(loaded);
      skeleton?.absorb(loaded, areaIdOfName);
    }
  }

  return {
    expand,
    loadTitles,
    stats: () => ({ areasLoaded, outsideCorridor, capReached }),
    lastError: () => failure,
    areaOf: (roomId) => roomArea.get(roomId),
    titleOf: (roomId) => {
      const areaId = roomArea.get(roomId);
      const title = areaId === undefined ? undefined : loadedAreas.get(areaId)?.index.rooms.get(roomId)?.room.title;
      return title ? title : undefined;
    },
  };
}
