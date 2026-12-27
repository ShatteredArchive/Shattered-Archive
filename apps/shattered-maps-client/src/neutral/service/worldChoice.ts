import { isWorldId, type WorldId, type WorldInfo } from './serviceClient';

/**
 * Which world the page opens first. The only thing this browser remembers about worlds is the id of the one opened last, under one key,
 * and it is checked against the closed list of worlds on the way back in (a value that is not one is the same as none).
 */

export const LAST_WORLD_KEY = 'shatteredmaps.service.world';

/** The world opened last in this browser, or `null` (never opened one, a value that is not a world, or storage that will not answer). */
export function readLastWorld(storage: Pick<Storage, 'getItem'> = localStorage): WorldId | null {
  try {
    const value = storage.getItem(LAST_WORLD_KEY);
    return isWorldId(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeLastWorld(world: WorldId, storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(LAST_WORLD_KEY, world);
  } catch {
    // the choice is only a convenience: the next visit picks the first world that has a map
  }
}

/** A world there is a map to open in: it has a stored copy and the copy can be read. */
export const hasMap = (world: WorldInfo): boolean => !world.empty && !world.unreadable;

/**
 * The world to open without being asked: the last one used if it still has a map, otherwise the first that has one, otherwise `null`
 * (every world is empty or unreadable, so the page shows the home screen).
 */
export function pickWorld(worlds: readonly WorldInfo[], last: WorldId | null): WorldId | null {
  const remembered = last === null ? undefined : worlds.find((w) => w.id === last);
  if (remembered && hasMap(remembered)) return remembered.id;
  return worlds.find(hasMap)?.id ?? null;
}
