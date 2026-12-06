import palettesJson from './themePalettes.json';
import { UI_TOKENS } from './themeTokens';

/** The ids of the themes that have a palette in themePalettes.json (the eleven themes of the new-themes item). */
export const PALETTE_THEME_IDS = ['level-9', 'dungeon-keep', 'level-1', 'level-3', 'overworld', 'death-mountain', 'powder-punch', 'sky-high', 'lilac-dusk', 'jungle-fever', 'high-contrast'] as const;
export type PaletteThemeId = (typeof PALETTE_THEME_IDS)[number];

export const HUD_PALETTE_KEYS = ['accent', 'accentGlow', 'panelBg', 'panelBorder', 'shellBg', 'warning', 'critical'] as const;
export type HudPaletteKey = (typeof HUD_PALETTE_KEYS)[number];

export interface ThemePalette {
  label: string;
  hud: Record<HudPaletteKey, string>;
  ui: Record<string, string>;
  terminal: { background: string; foreground: string };
}

const HEX = /^#[0-9a-f]{6}$/i;
const RGBA = /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)$/;
const TRIPLET = /^\d{1,3} \d{1,3} \d{1,3}$/;

function fail(id: string, where: string, problem: string): never {
  throw new Error(`theme palette "${id}": ${where} ${problem}`);
}

function checkTriplet(id: string, name: string, value: string): void {
  if (!TRIPLET.test(value) || value.split(' ').some((n) => Number(n) > 255)) fail(id, `ui.${name}`, `must be an "r g b" triplet of 0-255, got "${value}"`);
}

/** Throws a clear error for a missing token or a malformed colour, so a bad edit of the JSON fails the build and the tests. */
export function validatePalette(id: string, palette: ThemePalette): ThemePalette {
  if (!palette.label) fail(id, 'label', 'is missing');
  for (const key of HUD_PALETTE_KEYS) {
    const value = palette.hud?.[key];
    if (value === undefined) fail(id, `hud.${key}`, 'is missing');
    const ok = key === 'accentGlow' ? RGBA.test(value) : HEX.test(value);
    if (!ok) fail(id, `hud.${key}`, `is not a valid ${key === 'accentGlow' ? 'rgba() colour' : '#rrggbb colour'}: "${value}"`);
  }
  for (const token of UI_TOKENS) {
    const value = palette.ui?.[token.name];
    if (value === undefined) fail(id, `ui.${token.name}`, 'is missing');
    if (token.kind === 'rgb') checkTriplet(id, token.name, value);
    else if (token.kind === 'scheme') {
      if (value !== 'dark' && value !== 'light') fail(id, `ui.${token.name}`, `must be "dark" or "light", got "${value}"`);
    } else if (!HEX.test(value)) fail(id, `ui.${token.name}`, `is not a valid #rrggbb colour: "${value}"`);
  }
  for (const key of ['background', 'foreground'] as const) {
    if (!HEX.test(palette.terminal?.[key] ?? '')) fail(id, `terminal.${key}`, `is not a valid #rrggbb colour: "${palette.terminal?.[key]}"`);
  }
  return palette;
}

const RAW = palettesJson.palettes as Record<string, ThemePalette>;

/** The validated palette of a theme; throws for an id with no palette. */
export function getPalette(id: string): ThemePalette {
  const palette = RAW[id];
  if (!palette) throw new Error(`no theme palette for "${id}"`);
  return validatePalette(id, palette);
}

export function getAllPalettes(): Record<PaletteThemeId, ThemePalette> {
  const out = {} as Record<PaletteThemeId, ThemePalette>;
  for (const id of PALETTE_THEME_IDS) out[id] = getPalette(id);
  return out;
}
