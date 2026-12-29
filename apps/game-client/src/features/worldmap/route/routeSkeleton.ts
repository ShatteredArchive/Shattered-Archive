// apps/game-client/src/features/worldmap/route/routeSkeleton.ts
//
// The route skeleton: what a route search needs of every area it has met, kept for good. An area page is large (rooms, titles, descriptions of
// the links); what the search reads of a room is its exits, sector, subzone kind and height, a few small objects. The skeleton keeps only that,
// for every area it has seen, so a route over the whole map costs no page load once the areas are held: the corridor and the load cap of the
// page-based search only bound the areas NOT held yet.
//
// How it fills: every area page a search loads is absorbed, and `warm` loads the rest in the background without keeping the pages (the api's
// own page cache would keep them all), nearest area first, so the places a character plays in are held first. The held areas are written to the
// key/value store (IndexedDB) under the map version they came from, so the next session starts with them. A new map version keeps the areas whose
// published slice did not change (the index lists a hash of each, `rev`) and loads only the others; a site that lists none drops them all.
//
// Never holds a title or a description: those stay in the pages the panel loads for the areas a route crosses (see the graph's `loadTitles`).

import type { AreaLink, RouteNode } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';
import type { WorldMapApi, WorldMapIndex } from '../api';
import { indexArea, nodesOf, type IndexedArea } from './routeNodes';

export const SKELETON_KEY_PREFIX = 'route-skeleton|';
/** Pages fetched at once while warming: the search of a player in the middle of a walk must never wait behind a queue of them. */
export const WARM_CONCURRENCY = 2;
const RECORD_VERSION = 1;

/** What is written for one area. Nothing else of a page goes in: no title, no description, no credit. */
interface AreaRecord {
  v: number;
  versionId: string;
  /** The hash of the area's published slice, when the site said it: the record stays good for a later map version in which it is the same. */
  rev?: string;
  areaId: string;
  nodes: RouteNode[];
  /** The rooms past this area's exits and the area each is in: [room id, area id]. */
  beyond: [string, string][];
}

/** One held area: its rooms by id, the rooms past its exits, and the revision of the slice it was read from, when known. */
interface Held {
  nodes: Map<string, RouteNode>;
  beyond: readonly (readonly [string, string])[];
  rev?: string;
}

export interface SkeletonStats {
  areas: number;
  rooms: number;
}

export interface WarmReport {
  /** Areas the skeleton holds when the warm-up ends. */
  held: number;
  /** Areas of the map. */
  total: number;
  /** Ended before every area was held: aborted, offline or an area the site would not give. */
  complete: boolean;
}

/** The area revisions an index lists, by area id (empty on a site that lists none). */
export function revsOf(index: WorldMapIndex): ReadonlyMap<string, string> {
  const revs = new Map<string, string>();
  for (const area of index.areas) if (area.rev !== undefined) revs.set(area.id, area.rev);
  return revs;
}

export interface RouteSkeleton {
  /**
   * Adopts a map version: what is held for another version is dropped, except the areas whose revision in `revs` is the one they were read at (the
   * area did not change). A no-op for the version already in use, but the revisions given are taken.
   */
  adopt(versionId: string, revs?: ReadonlyMap<string, string>): void;
  /** Reads what the store holds for the version in use into memory (once per version). Never throws; a store that fails leaves the skeleton empty. */
  hydrate(): Promise<void>;
  /** A room as the search sees it, with every exit the map has; undefined when its area is not held (or the room is not in it). */
  node(roomId: string): RouteNode | undefined;
  /** The area a room belongs to, when any held area said so (its own rooms, and the rooms past its exits). */
  areaOf(roomId: string): string | undefined;
  /** Is this area held (every one of its rooms)? */
  has(areaId: string): boolean;
  /** Keeps an area page just loaded. Ignored when the page is of another map version than the one in use. */
  absorb(indexed: IndexedArea, areaIdByName: (name: string) => string | undefined): void;
  stats(): SkeletonStats;
  /**
   * The areas holding rooms of the player's own: their rooms change without the map version changing, so these areas are not kept (nor served,
   * warmed or left in the store). The set given replaces the last one.
   */
  exclude(areaIds: ReadonlySet<string>): void;
  /**
   * Loads, without keeping the pages, every area not yet held, nearest to `from` first. One warm-up at a time: a second call while one runs
   * waits for that one. Stops at once on abort, and on a failed page (the next call picks up where it stopped).
   */
  warm(options: { api: WorldMapApi; index: WorldMapIndex; from: string; signal: AbortSignal; concurrency?: number }): Promise<WarmReport>;
}

/**
 * The order to load areas in: `from` first, then the areas its exits lead to, then theirs (the exits between areas the site lists, followed in
 * either direction), then any area those never reach, those of the same continent as `from` before the others. Each area appears once.
 */
export function warmOrder(index: WorldMapIndex, from: string): string[] {
  const known = new Set(index.areas.map((a) => a.id));
  const around = new Map<string, string[]>();
  const link = (a: string, b: string): void => {
    const list = around.get(a);
    if (list) list.push(b);
    else around.set(a, [b]);
  };
  for (const l of (index.areaLinks ?? []) as readonly AreaLink[]) {
    if (l.count <= 0 || !known.has(l.from) || !known.has(l.to)) continue;
    link(l.from, l.to);
    link(l.to, l.from);
  }
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (start: string): void => {
    if (!known.has(start) || seen.has(start)) return;
    seen.add(start);
    for (let frontier = [start]; frontier.length > 0; ) {
      const next: string[] = [];
      for (const id of frontier) {
        order.push(id);
        for (const to of around.get(id) ?? [])
          if (!seen.has(to)) {
            seen.add(to);
            next.push(to);
          }
      }
      frontier = next;
    }
  };
  visit(from);
  const continent = index.areas.find((a) => a.id === from)?.continentId;
  for (const area of index.areas) if (area.continentId === continent) visit(area.id);
  for (const area of index.areas) visit(area.id);
  return order;
}

/** Is a stored record good now: it is of this map version, or its area's slice is the one it was read from. */
function validRecord(value: unknown, versionId: string, revs: ReadonlyMap<string, string>): value is AreaRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Partial<AreaRecord>;
  if (r.v !== RECORD_VERSION || typeof r.areaId !== 'string' || !Array.isArray(r.nodes) || !Array.isArray(r.beyond)) return false;
  return r.versionId === versionId || (r.rev !== undefined && revs.get(r.areaId) === r.rev);
}

export function createRouteSkeleton(options: { store?: KvStore; world?: string } = {}): RouteSkeleton {
  const { store } = options;
  const prefix = `${SKELETON_KEY_PREFIX}${options.world ?? 'default'}|`;
  let version: string | null = null;
  let revs: ReadonlyMap<string, string> = new Map();
  let held = new Map<string, Held>();
  let roomArea = new Map<string, string>();
  let hydrated: Promise<void> | null = null;
  let warming: Promise<WarmReport> | null = null;
  let excluded: ReadonlySet<string> = new Set();

  function keep(areaId: string, nodes: readonly RouteNode[], beyond: readonly (readonly [string, string])[], rev?: string): void {
    if (excluded.has(areaId)) return;
    held.set(areaId, { nodes: new Map(nodes.map((n) => [n.id, n] as const)), beyond, ...(rev === undefined ? {} : { rev }) });
    for (const n of nodes) roomArea.set(n.id, areaId);
    for (const [room, area] of beyond) if (!roomArea.has(room)) roomArea.set(room, area);
  }

  function adopt(versionId: string, newRevs?: ReadonlyMap<string, string>): void {
    if (version === versionId) {
      if (newRevs) revs = newRevs;
      return;
    }
    // a version that lists no revisions keeps no area: what an older list said says nothing about this one
    revs = newRevs ?? new Map();
    const before = held;
    version = versionId;
    held = new Map();
    roomArea = new Map();
    hydrated = null;
    // an area whose slice is the one it was read from needs nothing again
    for (const [areaId, area] of before)
      if (area.rev !== undefined && revs.get(areaId) === area.rev) keep(areaId, [...area.nodes.values()], area.beyond, area.rev);
  }

  function hydrate(): Promise<void> {
    if (version === null || !store) return Promise.resolve();
    const mine = version;
    hydrated ??= (async () => {
      try {
        for (const key of (await store.keys()).filter((k) => k.startsWith(prefix))) {
          const record = await store.get<AreaRecord>(key);
          if (version !== mine) return;
          // what neither this version nor an unchanged slice made is of no use now: it is dropped rather than carried
          if (!validRecord(record, mine, revs)) await store.delete(key);
          else if (!held.has(record.areaId)) keep(record.areaId, record.nodes, record.beyond, record.rev);
        }
      } catch {
        // an unreadable store only means the areas are loaded again
      }
    })();
    return hydrated;
  }

  function absorb(indexed: IndexedArea, areaIdByName: (name: string) => string | undefined): void {
    if (version === null || indexed.area.versionId !== version) return;
    const nodes = nodesOf(indexed);
    const beyond: [string, string][] = [];
    for (const room of indexed.area.beyond ?? []) {
      const area = areaIdByName(room.areaName);
      if (area !== undefined) beyond.push([room.id, area]);
    }
    const rev = revs.get(indexed.area.id);
    keep(indexed.area.id, nodes, beyond, rev);
    if (store && !excluded.has(indexed.area.id)) {
      const record: AreaRecord = {
        v: RECORD_VERSION,
        versionId: version,
        ...(rev === undefined ? {} : { rev }),
        areaId: indexed.area.id,
        nodes,
        beyond,
      };
      void store.set(`${prefix}${indexed.area.id}`, record).catch(() => undefined);
    }
  }

  async function warmUp(o: Parameters<RouteSkeleton['warm']>[0]): Promise<WarmReport> {
    adopt(o.index.versionId, revsOf(o.index));
    await hydrate();
    const byName = new Map(o.index.areas.map((a) => [a.name, a.id] as const));
    const queue = warmOrder(o.index, o.from).filter((id) => !held.has(id) && !excluded.has(id));
    let complete = true;
    const worker = async (): Promise<void> => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        if (o.signal.aborted) {
          complete = false;
          return;
        }
        const result = await o.api.getArea(id, o.signal, { keep: false });
        if (!result.ok) {
          complete = false;
          queue.length = 0;
          return;
        }
        absorb(indexArea(result.value), (name) => byName.get(name));
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? WARM_CONCURRENCY) }, worker));
    return { held: held.size, total: o.index.areas.length, complete: complete && !o.signal.aborted };
  }

  function exclude(areaIds: ReadonlySet<string>): void {
    excluded = new Set(areaIds);
    for (const areaId of excluded) {
      held.delete(areaId);
      // what an earlier session kept of the area goes too: it may hold a room the player has since removed
      void store?.delete(`${prefix}${areaId}`).catch(() => undefined);
    }
  }

  return {
    adopt,
    hydrate,
    exclude,
    node: (roomId) => {
      const area = roomArea.get(roomId);
      return area === undefined ? undefined : held.get(area)?.nodes.get(roomId);
    },
    areaOf: (roomId) => roomArea.get(roomId),
    has: (areaId) => held.has(areaId),
    absorb,
    stats: () => ({ areas: held.size, rooms: [...held.values()].reduce((sum, area) => sum + area.nodes.size, 0) }),
    warm(o) {
      warming ??= warmUp(o).finally(() => {
        warming = null;
      });
      return warming;
    },
  };
}
