/**
 * The viewer's own choices about how the picture is drawn, kept in this browser (`shatteredmaps.view`).
 * Only a value that differs from the default is stored (SETTINGS-01/02), so a later change of the default reaches everyone who never chose;
 * garbage in storage reads as the default, and a browser that refuses to read or write never breaks the page.
 */

export const VIEW_KEY = 'shatteredmaps.view';

/** Which other floors show faintly behind the drawn one: none, the nearest two above and below, or every floor (the renderer draws up to 8). */
export type FloorsMode = 'this' | 'near' | 'all';

export const FLOORS_MODES: readonly FloorsMode[] = ['this', 'near', 'all'];

/** How many floors above and below each mode asks the renderer for (the game client's window uses the same three). */
export const GHOSTS_BY_MODE: Readonly<Record<FloorsMode, number>> = { this: 0, near: 2, all: 8 };

/** How the area finder shows the areas: a list of names under their continents, or a picture of a continent. */
export type FinderMode = 'list' | 'map';

export const FINDER_MODES: readonly FinderMode[] = ['list', 'map'];

export interface ViewSettings {
  floors: FloorsMode;
  finder: FinderMode;
}

export const DEFAULT_VIEW: Readonly<ViewSettings> = { floors: 'near', finder: 'list' };

const isFloorsMode = (value: unknown): value is FloorsMode => typeof value === 'string' && (FLOORS_MODES as readonly string[]).includes(value);
const isFinderMode = (value: unknown): value is FinderMode => typeof value === 'string' && (FINDER_MODES as readonly string[]).includes(value);

/** The stored choices merged over the defaults: an unknown value, a wrong type, a bad record or a failing read gives the default. */
export function loadView(storage: Pick<Storage, 'getItem'> = localStorage): ViewSettings {
  try {
    const raw = storage.getItem(VIEW_KEY);
    const saved: unknown = raw ? JSON.parse(raw) : null;
    const record = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {};
    return { floors: isFloorsMode(record.floors) ? record.floors : DEFAULT_VIEW.floors, finder: isFinderMode(record.finder) ? record.finder : DEFAULT_VIEW.finder };
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

/**
 * Keep a choice: the change is laid over what is stored NOW (two parts of the page each hold a copy of the settings, and the one that saves last
 * must not undo the other's choice), only what differs from the default is written, and when nothing differs the key is removed. A value of the wrong
 * type is ignored. Returns the settings the page should now run with, which are what a reload would read (SETTINGS-03), and whether the browser kept
 * them (a refused write is not an error here).
 */
export function saveView(change: Partial<ViewSettings>, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage): { view: ViewSettings; kept: boolean } {
  const current = loadView(storage);
  const view: ViewSettings = {
    floors: isFloorsMode(change.floors) ? change.floors : current.floors,
    finder: isFinderMode(change.finder) ? change.finder : current.finder,
  };
  const differs: Partial<ViewSettings> = {};
  if (view.floors !== DEFAULT_VIEW.floors) differs.floors = view.floors;
  if (view.finder !== DEFAULT_VIEW.finder) differs.finder = view.finder;
  try {
    if (Object.keys(differs).length === 0) storage.removeItem(VIEW_KEY);
    else storage.setItem(VIEW_KEY, JSON.stringify(differs));
    return { view, kept: true };
  } catch {
    return { view, kept: false };
  }
}
