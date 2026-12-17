// apps/game-client/src/features/worldmap/route/routeWindow.ts
//
// Whether the route window is open. The window is its own window, independent of the map window (it stays when the map closes), so the map, the menu
// and the page all ask this one place. In memory only: a reload starts with it closed, and the destination it shows is in memory too.

import { useSyncExternalStore } from 'react';

export interface RouteWindowStore {
  get(): boolean;
  subscribe(listener: () => void): () => void;
  open(): void;
  close(): void;
  toggle(): void;
}

export function createRouteWindowStore(): RouteWindowStore {
  let isOpen = false;
  const listeners = new Set<() => void>();
  const set = (next: boolean): void => {
    if (next === isOpen) return;
    isOpen = next;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => isOpen,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    open: () => set(true),
    close: () => set(false),
    toggle: () => set(!isOpen),
  };
}

const shared = createRouteWindowStore();

/** The one store the page uses. */
export const sharedRouteWindow = (): RouteWindowStore => shared;

/** True while the route window is open. */
export function useRouteWindowOpen(store: RouteWindowStore = shared): boolean {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
