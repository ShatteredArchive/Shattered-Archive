// apps/game-client/src/features/worldmap/route/routeGraph.ts
//
// The map as the route search sees it: one room at a time, from the area pages the map client already loads. Rooms are not fetched singly; a
// room's area is loaded whole the first time one of its rooms is asked for, and kept for the search. Two limits keep a search from loading
// the world: a corridor (the areas on the shortest area-level paths between start and goal, plus a margin, read from the exits between
// areas the index lists) and `maxAreasLoaded`. A room in an area outside the corridor is not crossed; past the cap the search ends with
// `limit`, never with a partial path (see findRoute).
//
// The graph is built for one search and one AbortSignal: a new map version means a new graph.

import {
  buildIndex,
  type AreaLink,
  type MapIndex,
  type RouteEdge,
  type RouteExpansion,
  type RouteGraph,
  type RouteNode,
  type TypedLink,
} from '@shatteredarchive/shattered-maps-core';
import type { ApiError, LoadedArea, WorldMapApi, WorldMapIndex } from '../api';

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
}

interface Loaded {
  area: LoadedArea;
  index: MapIndex;
  /** The exits by a typed command ("enter tempest"), by the room they start in; empty for an area that has none. */
  typedFrom: Map<string, TypedLink[]>;
}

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
  areaLinks: readonly AreaLink[] | undefined,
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
  const roomArea = new Map<string, string>();
  const loadedAreas = new Map<string, Loaded>();
  const loads = new Map<string, Promise<Loaded | 'error' | 'outside' | 'limit'>>();
  let areasLoaded = 0;
  let outsideCorridor = 0;
  let capReached = false;
  let failure: ApiError | null = null;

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
      const typedFrom = new Map<string, TypedLink[]>();
      for (const t of result.value.map.typedLinks ?? []) {
        const list = typedFrom.get(t.from);
        if (list) list.push(t);
        else typedFrom.set(t.from, [t]);
      }
      const loaded: Loaded = { area: result.value, index: buildIndex(result.value.map), typedFrom };
      remember(loaded);
      return loaded;
    })();
    loads.set(areaId, job);
    return job;
  }

  async function expand(roomId: string): Promise<RouteExpansion> {
    let areaId = roomArea.get(roomId);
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
    const loaded = await load(areaId);
    if (loaded === 'error') return { ok: false, reason: 'error' };
    if (loaded === 'limit') return { ok: false, reason: 'limit' };
    if (loaded === 'outside') return { ok: false, reason: 'unmapped' };
    const at = loaded.index.rooms.get(roomId);
    if (!at) return { ok: false, reason: 'unmapped' };

    const edges: RouteEdge[] = [];
    for (const link of loaded.index.linksFrom.get(roomId) ?? []) {
      // a link with no target cannot be walked; the others keep their state so the search can refuse the ones the map is unsure of
      if (link.to === null) continue;
      edges.push({
        to: link.to,
        dir: link.dir,
        kind: 'exit',
        state: link.state,
        ...(link.door ? { door: link.door } : {}),
      });
    }
    // a typed exit is an edge of its own room that sends its command; one the map does not know the target of cannot be walked
    for (const typed of loaded.typedFrom.get(roomId) ?? []) {
      if (typed.to === null) continue;
      edges.push({ to: typed.to, dir: null, kind: 'typed', command: typed.command, state: typed.state });
    }
    const z = at.room.coords?.z;
    const node: RouteNode = {
      id: roomId,
      areaId,
      edges,
      ...(at.room.sector ? { sector: at.room.sector } : {}),
      // buildIndex records the kind of every subzone it indexes a room under, so a found room always has one
      subzoneKind: loaded.index.subzoneKinds.get(at.subzoneId),
      ...(z !== undefined ? { z } : {}),
    };
    return { ok: true, node };
  }

  return {
    expand,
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
