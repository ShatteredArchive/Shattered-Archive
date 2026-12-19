// apps/game-client/src/features/worldmap/route/destination.ts
//
// Where the player wants to go: one destination per world, in memory only (a reload forgets it, on purpose: a stale goal after a restart would
// send the player somewhere they no longer mean). Setting one writes nothing to the visit store or its backup: a route may name rooms the
// player has not seen, and choosing them must not count as having been there (MAPID-04).

export type DestinationSource = 'map' | 'search' | 'area' | 'quest' | 'quest-master' | 'tale';

export interface Destination {
  /** The rooms that count as arriving: one room, or every room of an area. */
  roomIds: string[];
  /** The area when the player chose an area, or when every room is in one. */
  areaId?: string;
  /** What the panel calls it. */
  label: string;
  source: DestinationSource;
}

export const MAX_DESTINATION_ROOMS = 5000;
const MAX_LABEL = 120;
const SOURCES: readonly DestinationSource[] = ['map', 'search', 'area', 'quest', 'quest-master', 'tale'];

export interface DestinationStore {
  get(): Destination | null;
  /** False, and nothing changes, when the destination has no room, a room that is not a string, or an unknown source. */
  set(destination: Destination): boolean;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

function normalize(d: Destination): Destination | null {
  if (!SOURCES.includes(d.source)) return null;
  if (!Array.isArray(d.roomIds) || d.roomIds.length === 0) return null;
  if (!d.roomIds.every((id) => typeof id === 'string' && id !== '')) return null;
  const label = (typeof d.label === 'string' ? d.label : '').trim().slice(0, MAX_LABEL);
  return {
    roomIds: [...new Set(d.roomIds)].slice(0, MAX_DESTINATION_ROOMS),
    ...(typeof d.areaId === 'string' && d.areaId !== '' ? { areaId: d.areaId } : {}),
    label: label === '' ? 'Destination' : label,
    source: d.source,
  };
}

function same(a: Destination, b: Destination): boolean {
  return (
    a.source === b.source &&
    a.label === b.label &&
    a.areaId === b.areaId &&
    a.roomIds.length === b.roomIds.length &&
    a.roomIds.every((id, i) => id === b.roomIds[i])
  );
}

export function createDestinationStore(): DestinationStore {
  let current: Destination | null = null;
  const listeners = new Set<() => void>();
  const announce = (): void => listeners.forEach((listener) => listener());
  return {
    get: () => current,
    set(destination) {
      const next = normalize(destination);
      if (next === null) return false;
      if (current !== null && same(current, next)) return true;
      current = next;
      announce();
      return true;
    },
    clear() {
      if (current === null) return;
      current = null;
      announce();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const shared = new Map<string, DestinationStore>();

/** The page's one destination of a world: the map window, the quest line and the tales all set and read this one. */
export function sharedDestination(worldId: string): DestinationStore {
  let store = shared.get(worldId);
  if (store === undefined) {
    store = createDestinationStore();
    shared.set(worldId, store);
  }
  return store;
}

/** Test-only: forget the shared destinations. */
export function __resetSharedDestinationsForTests(): void {
  shared.clear();
}
