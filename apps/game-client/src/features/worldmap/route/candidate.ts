// apps/game-client/src/features/worldmap/route/candidate.ts
//
// The room (or the area) the map window has selected, offered to the route window as the place the Route button would go to. The map publishes it and
// clears it when the selection goes or the map closes; the route window only reads it. In memory only, and it writes nothing anywhere: selecting a room
// is not choosing it as a destination, and neither is a visit (MAPID-04). The destination is built only when Route is pressed, so an area with thousands of
// rooms is not expanded on every selection.

import { useSyncExternalStore } from 'react';
import type { Destination } from './destination';

export interface Candidate {
  /** Says which selection this is: the same key is the same selection, so a new picture of it does not announce a change. */
  key: string;
  /** What the route window calls it. */
  label: string;
  kind: 'room' | 'area';
  /** The destination for it, or null when it has no room to go to. */
  build: () => Destination | null;
}

export interface CandidateStore {
  get(): Candidate | null;
  set(candidate: Candidate | null): void;
  subscribe(listener: () => void): () => void;
}

export function createCandidateStore(): CandidateStore {
  let current: Candidate | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(candidate) {
      const unchanged =
        current === candidate || (current !== null && candidate !== null && current.key === candidate.key);
      // the same selection keeps its place in the store (and the readers' snapshot) but takes the newest way to build it
      if (unchanged && current !== null && candidate !== null) current.build = candidate.build;
      if (unchanged) return;
      current = candidate;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const shared = createCandidateStore();

/** The one store the page uses. */
export const sharedCandidate = (): CandidateStore => shared;

/** The selection the map offers, or null. */
export function useCandidate(store: CandidateStore = shared): Candidate | null {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
