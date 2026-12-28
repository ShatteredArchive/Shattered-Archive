// apps/game-client/src/hooks/useRememberedOpen.ts
//
// Whether a window was open when the page last closed, so a restart brings back the windows the player had up (the map, the route window, the
// Quest window). One localStorage record (name → true); a name that is closed is removed. Storage that is blocked or damaged reads as "closed".

import { useCallback, useState } from 'react';

export const OPEN_WINDOWS_KEY = 'shatteredarchive:windows-open:v1';

export type RememberedWindow = 'map' | 'route' | 'quest';

function read(): Record<string, true> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(OPEN_WINDOWS_KEY) ?? '{}');
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, true> = {};
    for (const [name, value] of Object.entries(parsed)) if (value === true) out[name] = true;
    return out;
  } catch {
    return {};
  }
}

export function wasOpen(name: RememberedWindow): boolean {
  return read()[name] === true;
}

/** Writes the window's state; returns false when storage refused (the state then lasts until the page closes). */
export function rememberOpen(name: RememberedWindow, open: boolean): boolean {
  try {
    const all = read();
    if (open) all[name] = true;
    else delete all[name];
    if (Object.keys(all).length === 0) window.localStorage.removeItem(OPEN_WINDOWS_KEY);
    else window.localStorage.setItem(OPEN_WINDOWS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** Like useState(false) for a window, but the first value is what the last visit left and every change is written back. */
export function useRememberedOpen(name: RememberedWindow): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => wasOpen(name));
  const set = useCallback(
    (next: boolean) => {
      rememberOpen(name, next);
      setOpen(next);
    },
    [name],
  );
  return [open, set];
}
