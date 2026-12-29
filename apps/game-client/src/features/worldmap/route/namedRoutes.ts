// apps/game-client/src/features/worldmap/route/namedRoutes.ts
//
// The player's named routes, kept in this browser: one record per world under `routes|<world>`, in the same store as their own rooms and portals. A record that
// no longer reads is treated as empty and a copy is kept under `routes|<world>|unreadable`. Storage failures never throw: a change that cannot be saved is refused.

import { SUBMISSION_LIMITS, mintId, readNamedRoute, type NamedRoute } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';
import { sharedMineKv } from '../mine/shared';

export const ROUTE_KEY_PREFIX = 'routes|';
export const ROUTE_UNREADABLE_SUFFIX = '|unreadable';
export const ROUTE_STORAGE_WARNING = '[worldmap] your named routes could not be read from or saved to this browser';
/** More than this and the list stops being one a person keeps. */
export const MAX_NAMED_ROUTES = 200;

export type NamedRouteSpec = Omit<NamedRoute, 'id'>;
export type NamedRouteRefusal = 'invalid' | 'duplicate' | 'full' | 'missing' | 'storage';
export type SaveRouteResult = { ok: true; route: NamedRoute } | { ok: false; reason: NamedRouteRefusal };

export interface NamedRouteStore {
  list(world: string): Promise<readonly NamedRoute[]>;
  add(world: string, spec: NamedRouteSpec): Promise<SaveRouteResult>;
  /** Changes a saved route, under the same rules as adding one; it keeps its id. */
  update(world: string, routeId: string, spec: NamedRouteSpec): Promise<SaveRouteResult>;
  remove(world: string, routeId: string): Promise<boolean>;
  subscribe(listener: (world: string) => void): () => void;
}

export function createNamedRouteStore(kv: KvStore, random: () => number = Math.random): NamedRouteStore {
  const loaded = new Map<string, readonly NamedRoute[]>();
  const listeners = new Set<(world: string) => void>();
  let queue: Promise<unknown> = Promise.resolve();

  async function read(world: string): Promise<readonly NamedRoute[] | null> {
    const have = loaded.get(world);
    if (have) return have;
    try {
      const stored = await kv.get<unknown>(ROUTE_KEY_PREFIX + world);
      const good = Array.isArray(stored) && stored.every((entry) => readNamedRoute(entry).ok);
      if (stored !== null && !good) {
        console.warn(ROUTE_STORAGE_WARNING);
        await kv.set(`${ROUTE_KEY_PREFIX}${world}${ROUTE_UNREADABLE_SUFFIX}`, stored);
      }
      return loaded.get(world) ?? (loaded.set(world, good ? (stored as NamedRoute[]) : []), loaded.get(world) as readonly NamedRoute[]);
    } catch {
      console.warn(ROUTE_STORAGE_WARNING);
      return null;
    }
  }

  async function write(world: string, routes: readonly NamedRoute[]): Promise<boolean> {
    try {
      await kv.set(ROUTE_KEY_PREFIX + world, routes);
    } catch {
      console.warn(ROUTE_STORAGE_WARNING);
      return false;
    }
    loaded.set(world, routes);
    for (const listener of [...listeners]) listener(world);
    return true;
  }

  function serial<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  }

  const save = (world: string, spec: NamedRouteSpec, replacing: string | null): Promise<SaveRouteResult> =>
    serial(async (): Promise<SaveRouteResult> => {
      const before = await read(world);
      if (!before) return { ok: false, reason: 'storage' };
      if (replacing !== null && !before.some((r) => r.id === replacing)) return { ok: false, reason: 'missing' };
      if (replacing === null && before.length >= MAX_NAMED_ROUTES) return { ok: false, reason: 'full' };
      const name = spec.name.trim().slice(0, SUBMISSION_LIMITS.routeName);
      const checked = readNamedRoute({ ...spec, name, id: replacing ?? mintId('l', new Set(before.map((r) => r.id)), random) });
      if (!checked.ok) return { ok: false, reason: 'invalid' };
      if (before.some((r) => r.id !== replacing && r.name.toLowerCase() === name.toLowerCase())) return { ok: false, reason: 'duplicate' };
      const route = checked.value;
      const after = replacing === null ? [...before, route] : before.map((r) => (r.id === replacing ? route : r));
      return (await write(world, after)) ? { ok: true, route } : { ok: false, reason: 'storage' };
    });

  return {
    list: async (world) => (await read(world)) ?? [],
    add: (world, spec) => save(world, spec, null),
    update: (world, routeId, spec) => save(world, spec, routeId),
    remove: (world, routeId) =>
      serial(async () => {
        const before = await read(world);
        if (!before) return false;
        const after = before.filter((r) => r.id !== routeId);
        return after.length === before.length ? true : write(world, after);
      }),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let shared: NamedRouteStore | undefined;

/** The page's one store of named routes. */
export function sharedNamedRoutes(): NamedRouteStore {
  shared ??= createNamedRouteStore(sharedMineKv());
  return shared;
}

/** Test-only: forget the shared store. */
export function __resetSharedNamedRoutesForTests(): void {
  shared = undefined;
}
