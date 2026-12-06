import { tripletToHex } from './themeContrast';
import type { ThemePalette } from './themePalettes';

/** How a token's value is written: a #rrggbb colour, an "r g b" triplet, rgba(r, g, b, a), or the dark/light scheme word. */
export type TokenKind = 'hex' | 'triplet' | 'rgba' | 'scheme';

export interface TokenField {
  /** The palette key: `ui.bg`, `hud.accentGlow`, `terminal.foreground`. */
  key: string;
  label: string;
  kind: TokenKind;
  /** One line saying what the colour is used for. */
  hint: string;
}

export interface TokenGroup {
  title: string;
  fields: TokenField[];
}

const f = (key: string, label: string, kind: TokenKind, hint: string): TokenField => ({ key, label, kind, hint });

/**
 * Every colour a theme sets, in the groups the editor shows. themeEditorModel.test.ts checks that this list holds each ui token, hud key
 * and terminal colour exactly once, so a token added to themeTokens.json fails there until it is given a place here.
 */
export const TOKEN_GROUPS: readonly TokenGroup[] = [
  {
    title: 'Surfaces',
    fields: [
      f('ui.bg', 'Page', 'hex', 'The page and the deepest surface'),
      f('ui.surface1', 'Panel', 'hex', 'Panels and window bodies'),
      f('ui.surface2', 'Header and input', 'hex', 'Headers, inputs and rows'),
      f('ui.surface3', 'Button and hover', 'hex', 'Buttons and hovered rows'),
      f('ui.strong', 'Strong fill', 'hex', 'Light buttons and toggles on a dark theme'),
    ],
  },
  {
    title: 'Text',
    fields: [
      f('ui.text', 'Text', 'hex', 'Main text'),
      f('ui.textMuted', 'Muted text', 'hex', 'Secondary text'),
      f('ui.textDim', 'Dim text', 'hex', 'Hints and disabled text'),
      f('ui.textInverse', 'Text on a fill', 'hex', 'Text on the strong fill and on the accent'),
    ],
  },
  {
    title: 'Borders',
    fields: [
      f('ui.borderSubtle', 'Faint border', 'hex', 'Dividers'),
      f('ui.border', 'Border', 'hex', 'Normal borders'),
      f('ui.borderStrong', 'Strong border', 'hex', 'Prominent borders and scrollbar thumbs'),
    ],
  },
  {
    title: 'Accents and states',
    fields: [
      f('ui.accent', 'Accent', 'hex', 'Active and primary states, links'),
      f('ui.danger', 'Danger', 'hex', 'Errors and destructive actions'),
      f('ui.ok', 'Success', 'hex', 'Success states'),
      f('ui.warn', 'Warning', 'hex', 'Warnings and work in progress'),
    ],
  },
  {
    title: 'Shade, tint and scheme',
    fields: [
      f('ui.shade-rgb', 'Shadow', 'triplet', 'Shadows and the dim behind a window'),
      f('ui.tint-rgb', 'Tint', 'triplet', 'Hover and selection tint, and light text on dark fills'),
      f('ui.accent-rgb', 'Accent (soft fills)', 'triplet', 'The accent as a translucent fill'),
      f('ui.scheme', 'Light or dark', 'scheme', 'Makes scrollbars and native controls follow the theme'),
    ],
  },
  {
    title: 'Game screen (HUD)',
    fields: [
      f('hud.accent', 'HUD accent', 'hex', 'Panel titles and highlights'),
      f('hud.accentGlow', 'HUD glow', 'rgba', 'The soft glow around the accent'),
      f('hud.panelBg', 'HUD panel', 'hex', 'Behind the vitals, room and chat panels'),
      f('hud.panelBorder', 'HUD panel border', 'hex', 'Edges of the HUD panels'),
      f('hud.shellBg', 'HUD background', 'hex', 'Behind all the panels'),
      f('hud.warning', 'HUD warning', 'hex', 'Warning values in the HUD'),
      f('hud.critical', 'HUD critical', 'hex', 'Critical values in the HUD'),
    ],
  },
  {
    title: 'Terminal',
    fields: [
      f('terminal.background', 'Terminal background', 'hex', 'Behind the game text'),
      f('terminal.foreground', 'Terminal text', 'hex', 'The default game text colour'),
    ],
  },
];

export const ALL_TOKEN_FIELDS: readonly TokenField[] = TOKEN_GROUPS.flatMap((g) => g.fields);

const HEX = /^#[0-9a-f]{6}$/i;
const TRIPLET = /^\d{1,3} \d{1,3} \d{1,3}$/;
const RGBA = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+)\s*\)$/;

export function isHex(value: string): boolean {
  return HEX.test(value);
}

export function isValidTokenValue(kind: TokenKind, value: string): boolean {
  switch (kind) {
    case 'hex':
      return HEX.test(value);
    case 'triplet':
      return TRIPLET.test(value) && value.split(' ').every((n) => Number(n) <= 255);
    case 'rgba': {
      const m = RGBA.exec(value);
      return m !== null && [m[1], m[2], m[3]].every((n) => Number(n) <= 255);
    }
    case 'scheme':
      return value === 'dark' || value === 'light';
  }
}

export function getTokenValue(palette: ThemePalette, key: string): string {
  const [section, name] = key.split('.');
  const bag = (palette as unknown as Record<string, Record<string, string>>)[section];
  return bag?.[name] ?? '';
}

/** A copy of the palette with one value changed. The value is not checked here: the caller checks it with isValidTokenValue. */
export function setTokenValue(palette: ThemePalette, key: string, value: string): ThemePalette {
  const [section, name] = key.split('.');
  const copy = JSON.parse(JSON.stringify(palette)) as ThemePalette;
  (copy as unknown as Record<string, Record<string, string>>)[section][name] = value;
  return copy;
}

/** "#rrggbb" to the "r g b" triplet the rgb tokens store; '' when it is not a colour. */
export function hexToTriplet(hex: string): string {
  if (!HEX.test(hex)) return '';
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** The colour part of a value, as the #rrggbb a colour input needs; '' when the value has none (the scheme, or an unreadable value). */
export function tokenToHex(kind: TokenKind, value: string): string {
  if (kind === 'hex') return HEX.test(value) ? value.toLowerCase() : '';
  if (kind === 'triplet') return tripletToHex(value);
  if (kind === 'rgba') {
    const m = RGBA.exec(value);
    if (!m) return '';
    return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  }
  return '';
}

/** The alpha of an rgba() value (1 when it is not one). */
export function rgbaAlpha(value: string): number {
  const m = RGBA.exec(value);
  return m ? Number(m[4]) : 1;
}

/** rgba(r, g, b, a) from a #rrggbb colour and an alpha of 0 to 1 (clamped, two decimals). */
export function formatRgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToTriplet(hex).split(' ');
  const a = Math.round(Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1)) * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** The value a token takes when its colour is chosen as #rrggbb: the hex itself, the triplet, or rgba keeping the old alpha. */
export function valueFromHex(kind: TokenKind, hex: string, previous: string): string {
  const lower = hex.toLowerCase();
  if (kind === 'triplet') return hexToTriplet(lower);
  if (kind === 'rgba') return formatRgba(lower, rgbaAlpha(previous));
  return lower;
}
