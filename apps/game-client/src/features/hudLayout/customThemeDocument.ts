import {
  CUSTOM_THEME_DOCUMENT_MAX_CHARS,
  CUSTOM_THEME_FORMAT,
  CUSTOM_THEME_MAX_COUNT,
  CUSTOM_THEME_VERSION,
  cleanThemeName,
  isCustomThemeId,
  makeCustomThemeId,
  type CustomTheme,
  type CustomThemeDocument,
} from './customThemeTypes';
import { HUD_PALETTE_KEYS, validatePalette, type ThemePalette } from './themePalettes';
import { UI_TOKENS } from './themeTokens';

/**
 * Reading a theme from text someone else may have written (a pasted file, a cloud copy, our own storage). The rules, each tested:
 *  - nothing is spread or merged from the input: a fresh object is built from the KNOWN keys only, so `__proto__`, `constructor` and any extra
 *    key are dropped and cannot reach a prototype or later code;
 *  - every colour then goes through the same strict validator as the built-in palettes (#rrggbb, rgba(), "r g b" triplets), so a value
 *    written into CSS later is always one of those shapes;
 *  - one bad theme is rejected with a reason and its siblings are kept (E13).
 */

export interface RejectedTheme {
  /** Position in the document's `themes` array; -1 for a problem with the document as a whole. */
  index: number;
  reason: string;
}

export interface ParsedThemeDocument {
  themes: CustomTheme[];
  rejected: RejectedTheme[];
  /** Set when the document as a whole is refused (not JSON, wrong format, too big, newer version, too many themes); `themes` is then empty. */
  error?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function own(source: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
}

function ownString(source: unknown, key: string): string | undefined {
  if (!isPlainObject(source)) return undefined;
  const value = own(source, key);
  return typeof value === 'string' ? value : undefined;
}

/** A palette built from the known keys of `raw` only (missing or non-string values become '' so the validator names them). */
function copyPalette(raw: unknown, label: string): ThemePalette {
  const rawObject = isPlainObject(raw) ? raw : {};
  const hud = {} as ThemePalette['hud'];
  for (const key of HUD_PALETTE_KEYS) hud[key] = ownString(own(rawObject, 'hud'), key) ?? '';
  const ui: Record<string, string> = {};
  for (const token of UI_TOKENS) ui[token.name] = ownString(own(rawObject, 'ui'), token.name) ?? '';
  const terminal = {
    background: ownString(own(rawObject, 'terminal'), 'background') ?? '',
    foreground: ownString(own(rawObject, 'terminal'), 'foreground') ?? '',
  };
  return { label, hud, ui, terminal };
}

/**
 * One theme from untrusted data: a fresh, validated CustomTheme, or the reason it was refused. An id that is not a custom id (or is missing)
 * is replaced by a new one; `updatedAt` that is not a finite number becomes `fallbackUpdatedAt`.
 */
export function sanitizeCustomTheme(raw: unknown, fallbackUpdatedAt: number): { theme: CustomTheme } | { reason: string } {
  if (!isPlainObject(raw)) return { reason: 'is not an object' };
  const name = cleanThemeName(own(raw, 'name'));
  if (!name) return { reason: 'has no name' };
  const rawId = own(raw, 'id');
  const id = isCustomThemeId(rawId) ? rawId : makeCustomThemeId();
  const rawUpdated = own(raw, 'updatedAt');
  const updatedAt = typeof rawUpdated === 'number' && Number.isFinite(rawUpdated) && rawUpdated >= 0 ? rawUpdated : fallbackUpdatedAt;
  const palette = copyPalette(own(raw, 'palette'), name);
  try {
    validatePalette(id, palette);
  } catch (error) {
    return { reason: error instanceof Error ? error.message : 'is not a valid palette' };
  }
  return { theme: { id, name, palette, updatedAt } };
}

/** Parses the text of a theme file. Never throws. */
export function parseCustomThemeDocument(text: unknown, now: number = Date.now()): ParsedThemeDocument {
  const refuse = (error: string): ParsedThemeDocument => ({ themes: [], rejected: [{ index: -1, reason: error }], error });
  if (typeof text !== 'string') return refuse('The theme file is not text.');
  if (text.length > CUSTOM_THEME_DOCUMENT_MAX_CHARS) return refuse('The theme file is too big (over 256 KiB).');
  let parsed: unknown;
  try {
    // a file saved by Windows tools can start with a byte order mark, which JSON.parse refuses
    parsed = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return refuse('The theme file is not valid JSON.');
  }
  if (!isPlainObject(parsed) || own(parsed, 'format') !== CUSTOM_THEME_FORMAT) return refuse('This is not a Shattered Archive theme file.');
  const version = own(parsed, 'version');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return refuse('The theme file has no valid version.');
  if (version > CUSTOM_THEME_VERSION) return refuse('This theme file was made by a newer version of the client. Update the client to read it.');
  const list = own(parsed, 'themes');
  if (!Array.isArray(list)) return refuse('The theme file has no list of themes.');
  if (list.length > CUSTOM_THEME_MAX_COUNT) return refuse(`The theme file holds more than ${CUSTOM_THEME_MAX_COUNT} themes.`);

  const themes: CustomTheme[] = [];
  const rejected: RejectedTheme[] = [];
  list.forEach((entry, index) => {
    const result = sanitizeCustomTheme(entry, now);
    if ('theme' in result) themes.push(result.theme);
    else rejected.push({ index, reason: result.reason });
  });
  return { themes, rejected };
}

/** The text of a theme file for these themes (what Export writes and sync carries). */
export function serializeCustomThemeDocument(themes: readonly CustomTheme[]): string {
  const doc: CustomThemeDocument = { format: CUSTOM_THEME_FORMAT, version: CUSTOM_THEME_VERSION, themes: themes.map((t) => ({ ...t, palette: { ...t.palette } })) };
  return JSON.stringify(doc, null, 2);
}
