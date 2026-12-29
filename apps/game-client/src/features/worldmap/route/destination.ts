// apps/game-client/src/features/worldmap/route/destination.ts
//
// Where the player wants to go: one destination per world, in memory only (a reload forgets it, on purpose: a stale goal after a restart would
// send the player somewhere they no longer mean). Setting one writes nothing to the visit store or its backup: a route may name rooms the
// player has not seen, and choosing them must not count as having been there (MAPID-04).

export type DestinationSource = 'map' | 'search' | 'area' | 'quest' | 'quest-master' | 'tale' | 'named';

export interface Destination {
  /** The rooms that count as arriving: one room, or every room of an area. Empty for a continent. */
  roomIds: string[];
  /** A whole continent: any room of it counts. It is a rule and not a list, since a continent can hold more rooms than a destination may. */
  continentId?: string;
  /** The area when the player chose an area, or when every room is in one. */
  areaId?: string;
  /** What the panel calls it. */
  label: string;
  source: DestinationSource;
  /** A named route: the rooms to pass, in order, ending at `roomIds[0]`. */
  via?: string[];
  /** With `via`: once on it, each room must follow from the one before by a single way. */
  exact?: boolean;
  /** With `via`: the areas the way lies in, which are what a search loads. */
  areaIds?: string[];
}

export const MAX_DESTINATION_ROOMS = 5000;
const MAX_LABEL = 120;
const SOURCES: readonly DestinationSource[] = ['map', 'search', 'area', 'quest', 'quest-master', 'tale', 'named'];

export interface DestinationStore {
  get(): Destination | null;
  /** False, and nothing changes, when the destination names neither rooms nor a continent (or both), a room that is not a string, or an unknown source. */
  set(destination: Destination): boolean;
  clear(): void;
  subscribe(listener: () => void): () => void;
}

function normalize(d: Destination): Destination | null {
  if (!SOURCES.includes(d.source)) return null;
  if (!Array.isArray(d.roomIds)) return null;
  if (!d.roomIds.every((id) => typeof id === 'string' && id !== '')) return null;
  const continentId = typeof d.continentId === 'string' && d.continentId !== '' ? d.continentId : undefined;
  if ((d.roomIds.length === 0) !== (continentId !== undefined)) return null;
  const label = (typeof d.label === 'string' ? d.label : '').trim().slice(0, MAX_LABEL);
  const via = Array.isArray(d.via) && d.via.every((id) => typeof id === 'string' && id !== '') && d.via.length > 0 ? d.via.slice(0, MAX_DESTINATION_ROOMS) : undefined;
  return {
    ...(via !== undefined ? { via, exact: d.exact === true, areaIds: Array.isArray(d.areaIds) ? d.areaIds.filter((id) => typeof id === 'string' && id !== '') : [] } : {}),
    roomIds: [...new Set(d.roomIds)].slice(0, MAX_DESTINATION_ROOMS),
    ...(typeof d.areaId === 'string' && d.areaId !== '' ? { areaId: d.areaId } : {}),
    ...(continentId !== undefined ? { continentId } : {}),
    label: label === '' ? 'Destination' : label,
    source: d.source,
  };
}

function same(a: Destination, b: Destination): boolean {
  return (
    a.source === b.source &&
    a.label === b.label &&
    a.areaId === b.areaId &&
    a.continentId === b.continentId &&
    a.roomIds.length === b.roomIds.length &&
    a.roomIds.every((id, i) => id === b.roomIds[i]) &&
    a.exact === b.exact &&
    (a.via ?? []).join(' ') === (b.via ?? []).join(' ')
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
