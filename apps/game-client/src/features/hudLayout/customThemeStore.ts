import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { sanitizeCustomTheme } from './customThemeDocument';
import {
  CUSTOM_THEME_DOCUMENT_MAX_CHARS,
  CUSTOM_THEME_MAX_COUNT,
  cleanThemeName,
  isCustomThemeId,
  type CustomTheme,
  type CustomThemeId,
} from './customThemeTypes';

/**
 * The themes the player made, kept in localStorage (one key, a JSON array). Same shape as hudThemeStore plus the rules a store of
 * player-made data needs:
 *  - a save made before a read has succeeded is refused, so a value that was only unreadable for a moment is never overwritten (PORT-02);
 *  - a stored value that is not valid JSON, is over the size cap or has bad entries reads as what is valid in it (nothing, for broken JSON),
 *    and the raw text is kept once under `<key>.broken` so it can be recovered; it is never overwritten silently (E15, SETTINGS-06);
 *  - every upsert sets `updatedAt`, and the caps (name, count, total size) hold on every path.
 */

export const CUSTOM_THEMES_KEY = 'shatteredArchive.customThemes.v1';
export const CUSTOM_THEMES_BROKEN_KEY = `${CUSTOM_THEMES_KEY}.broken`;

/** Fired after every change to the list (same-tab live reactivity, like HUD_THEME_CHANGED_EVENT). Payload: none. */
export const CUSTOM_THEMES_CHANGED_EVENT = 'shatteredarchive:custom-themes-changed';

export type SaveRefusal = 'not-loaded' | 'too-many' | 'bad-theme' | 'write-failed';
export type SaveResult = { ok: true; theme: CustomTheme } | { ok: false; reason: SaveRefusal; message?: string };
export type RemoveResult = { ok: true } | { ok: false; reason: 'not-loaded' | 'not-found' | 'write-failed' };

let cache: CustomTheme[] = [];
let loaded = false;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function keepBroken(store: Storage, raw: string): void {
  try {
    if (store.getItem(CUSTOM_THEMES_BROKEN_KEY) === null) store.setItem(CUSTOM_THEMES_BROKEN_KEY, raw);
  } catch {
    // the copy is best effort
  }
}

function readFrom(store: Storage): CustomTheme[] | null {
  let raw: string | null;
  try {
    raw = store.getItem(CUSTOM_THEMES_KEY);
  } catch {
    return null;
  }
  if (raw === null) return [];
  if (raw.length > CUSTOM_THEME_DOCUMENT_MAX_CHARS) {
    keepBroken(store, raw);
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    keepBroken(store, raw);
    return [];
  }
  if (!Array.isArray(parsed)) {
    keepBroken(store, raw);
    return [];
  }
  const out: CustomTheme[] = [];
  const seen = new Set<string>();
  let dropped = false;
  for (const entry of parsed.slice(0, CUSTOM_THEME_MAX_COUNT)) {
    const result = sanitizeCustomTheme(entry, 0);
    if ('theme' in result && !seen.has(result.theme.id)) {
      seen.add(result.theme.id);
      out.push(result.theme);
    } else dropped = true;
  }
  if (dropped || parsed.length > CUSTOM_THEME_MAX_COUNT) keepBroken(store, raw);
  return out;
}

/** Reads the stored list (once; later calls return the cached list). A failing read leaves the store "not loaded" and the list empty. */
export function loadCustomThemes(): readonly CustomTheme[] {
  if (loaded) return cache;
  const store = storage();
  const read = store ? readFrom(store) : null;
  if (read) {
    cache = read;
    loaded = true;
  }
  return cache;
}

/** True once a read has succeeded (absent, corrupt and valid values all count: they were read). */
export function isCustomThemesLoaded(): boolean {
  loadCustomThemes();
  return loaded;
}

export function listCustomThemes(): readonly CustomTheme[] {
  return loadCustomThemes();
}

export function getCustomTheme(id: string): CustomTheme | undefined {
  if (!isCustomThemeId(id)) return undefined;
  return loadCustomThemes().find((t) => t.id === id);
}

/** True when `id` is a custom id that exists in the store (the picker and the registry only accept these). */
export function hasCustomTheme(id: unknown): id is CustomThemeId {
  return typeof id === 'string' && getCustomTheme(id) !== undefined;
}

function write(next: CustomTheme[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(CUSTOM_THEMES_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

function announce(): void {
  DispatchEvent(CUSTOM_THEMES_CHANGED_EVENT, {});
}

/**
 * Adds or replaces a theme (matched by id). The theme is re-validated, its name cleaned and `updatedAt` set to `now` (pass the incoming
 * `updatedAt` through `options.keepUpdatedAt` for sync and import, which keep the time of the copy they carry).
 */
export function upsertCustomTheme(theme: CustomTheme, options: { now?: number; keepUpdatedAt?: boolean } = {}): SaveResult {
  const list = loadCustomThemes();
  if (!loaded) return { ok: false, reason: 'not-loaded' };
  const updatedAt = options.keepUpdatedAt ? theme.updatedAt : (options.now ?? Date.now());
  const result = sanitizeCustomTheme({ ...theme, name: cleanThemeName(theme.name), updatedAt }, updatedAt);
  if (!('theme' in result)) return { ok: false, reason: 'bad-theme', message: result.reason };
  const clean = { ...result.theme, id: theme.id };
  const exists = list.some((t) => t.id === clean.id);
  if (!exists && list.length >= CUSTOM_THEME_MAX_COUNT) return { ok: false, reason: 'too-many' };
  const next = exists ? list.map((t) => (t.id === clean.id ? clean : t)) : [...list, clean];
  if (!write(next)) return { ok: false, reason: 'write-failed' };
  cache = next;
  announce();
  return { ok: true, theme: clean };
}

export function removeCustomTheme(id: string): RemoveResult {
  const list = loadCustomThemes();
  if (!loaded) return { ok: false, reason: 'not-loaded' };
  if (!list.some((t) => t.id === id)) return { ok: false, reason: 'not-found' };
  const next = list.filter((t) => t.id !== id);
  if (!write(next)) return { ok: false, reason: 'write-failed' };
  cache = next;
  announce();
  return { ok: true };
}

let subscriberCount = 0;

/** The event registry keeps ONE listener per key, so every subscriber gets its own key (a shared one would replace the previous subscriber). */
export function subscribeCustomThemes(listener: () => void): () => void {
  subscriberCount += 1;
  return ListenEvent(CUSTOM_THEMES_CHANGED_EVENT, () => listener(), { key: `custom-themes-store:${subscriberCount}` });
}

/** Test seam: forget what was read, so the next call reads storage again. */
export function resetCustomThemeStoreForTests(): void {
  cache = [];
  loaded = false;
}
