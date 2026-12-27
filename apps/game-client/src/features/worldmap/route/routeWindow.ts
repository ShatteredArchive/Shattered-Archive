// apps/game-client/src/features/worldmap/route/routeWindow.ts
//
// Whether the route window is open. The window is its own window, independent of the map window (it stays when the map closes), so the map, the menu
// and the page all ask this one place. The page's one store remembers whether it was open (hooks/useRememberedOpen.ts), so a restart brings the window back; the destination it shows is in memory only.

import { useSyncExternalStore } from 'react';
import { rememberOpen, wasOpen } from '../../../hooks/useRememberedOpen';

export interface RouteWindowStore {
  get(): boolean;
  subscribe(listener: () => void): () => void;
  open(): void;
  close(): void;
  toggle(): void;
}

export function createRouteWindowStore(initiallyOpen = false): RouteWindowStore {
  let isOpen = initiallyOpen;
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

const shared = createRouteWindowStore(wasOpen('route'));
shared.subscribe(() => void rememberOpen('route', shared.get()));

/** The one store the page uses. */
export const sharedRouteWindow = (): RouteWindowStore => shared;

/** True while the route window is open. */
export function useRouteWindowOpen(store: RouteWindowStore = shared): boolean {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
