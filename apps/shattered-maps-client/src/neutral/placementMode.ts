import type { LandMode } from './arrange';

/**
 * How a drop lands when the host allows free placement, kept in this browser under its own key (`shatteredmaps.placement`): a way of working,
 * not a document, so one choice serves every world (the draft keys stay per world). Only `free` is stored (SETTINGS-01/02): absent, or anything
 * else, is `snap`, so a later change of the default reaches everyone who never chose. A browser that refuses to read or write never breaks the page.
 */

export const PLACEMENT_KEY = 'shatteredmaps.placement';

export const DEFAULT_PLACEMENT: LandMode = 'snap';

/** The stored way: `free` only when the stored value is exactly that; a failing read gives the default. */
export function loadPlacement(storage: Pick<Storage, 'getItem'> = localStorage): LandMode {
  try {
    return storage.getItem(PLACEMENT_KEY) === 'free' ? 'free' : DEFAULT_PLACEMENT;
  } catch {
    return DEFAULT_PLACEMENT;
  }
}

/** Keep the way: `free` is written, `snap` removes the key. Returns whether the browser kept it (a refused write is not an error here). */
export function savePlacement(mode: LandMode, storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage): boolean {
  try {
    if (mode === 'free') storage.setItem(PLACEMENT_KEY, 'free');
    else storage.removeItem(PLACEMENT_KEY);
    return true;
  } catch {
    return false;
  }
}
