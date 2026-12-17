import type { ThemePalette } from './themePalettes';

/**
 * A theme the player made (Theme Creator, work item 2026-12-04_four-new-themes-level-9-and-more). Its id always starts with `custom-`, which no
 * built-in id does, so a custom id can never clash with a built-in one (E9). The palette has exactly the shape of a built-in palette, so one
 * validator and one skin writer serve both.
 */
export interface CustomTheme {
  id: CustomThemeId;
  /** Plain text, trimmed, at most CUSTOM_THEME_NAME_MAX characters; shown as the theme's label. */
  name: string;
  palette: ThemePalette;
  /** Milliseconds since the epoch of the last edit; the later one wins when two copies meet (account sync, import). */
  updatedAt: number;
}

export type CustomThemeId = `custom-${string}`;

/** The document a theme file holds (Export / Import, and what account sync carries per theme). */
export const CUSTOM_THEME_FORMAT = 'shattered-archive-themes';
export const CUSTOM_THEME_VERSION = 1;

export interface CustomThemeDocument {
  format: typeof CUSTOM_THEME_FORMAT;
  version: typeof CUSTOM_THEME_VERSION;
  themes: CustomTheme[];
}

/** The caps every path enforces (store, import, sync): a custom theme is data the player or a friend typed, so it is bounded. */
export const CUSTOM_THEME_NAME_MAX = 40;
export const CUSTOM_THEME_MAX_COUNT = 30;
export const CUSTOM_THEME_DOCUMENT_MAX_CHARS = 256 * 1024;

const ID_PATTERN = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** True for an id this feature made (`custom-` and a UUID); an id of any other shape is not a custom theme. */
export function isCustomThemeId(value: unknown): value is CustomThemeId {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

/** A fresh id. `crypto.randomUUID` is in every browser the client supports; the fallback keeps tests and old webviews working. */
export function makeCustomThemeId(): CustomThemeId {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/[x]/g, () => Math.floor(Math.random() * 16).toString(16));
  return `custom-${uuid.toLowerCase()}`;
}

/** The name as stored: control characters removed, trimmed, cut to the cap. Markup is kept as text (it is only ever rendered as text). */
export function cleanThemeName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  // \u0080-\u009f too: the server (CustomThemeRecords) refuses every control character, C1 included
  return raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CUSTOM_THEME_NAME_MAX);
}
