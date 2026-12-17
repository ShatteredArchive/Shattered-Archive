import type { ThemePalette } from './themePalettes';

/**
 * The contrast rules a theme must meet. One source for themePalettes.test.ts (the built-in palettes must pass every row) and for the
 * theme creator (a custom palette shows a warning beside each row that fails; warnings never block saving).
 */
export interface ContrastRow {
  /** Human wording, e.g. "text on surface1". */
  name: string;
  /** The palette keys the row reads, as `ui.text` / `hud.panelBg` / `terminal.foreground`, so a warning can sit beside them. */
  keys: string[];
  ratio: number;
  floor: number;
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance (0 to 1) of a #rrggbb colour. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

const HEX = /^#[0-9a-f]{6}$/i;

/** WCAG contrast ratio of two #rrggbb colours (1 to 21). A value that is not #rrggbb gives 0, so a half-typed colour is never "fine". */
export function contrastRatio(a: string, b: string): number {
  if (!HEX.test(a) || !HEX.test(b)) return 0;
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** "r g b" triplet as #rrggbb; '' when it is not a triplet. */
export function tripletToHex(triplet: string): string {
  const parts = triplet.split(' ').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return '';
  return `#${parts.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** Every contrast rule for a palette, with its measured ratio. */
export function contrastRows(palette: ThemePalette): ContrastRow[] {
  const { ui, hud, terminal } = palette;
  const rows: ContrastRow[] = [];
  const add = (name: string, a: string, b: string, floor: number, keys: string[]) => rows.push({ name, keys, ratio: contrastRatio(a, b), floor });

  // Every colour text can sit on: the four UI surfaces and the two HUD ones. The dim colour is used at 11-12 px (footer, hints), so it
  // meets the same 4.5 floor as body text (plan amendment A17).
  const surfaces: Array<[string, string, string]> = [
    ['bg', ui.bg, 'ui.bg'],
    ['surface1', ui.surface1, 'ui.surface1'],
    ['surface2', ui.surface2, 'ui.surface2'],
    ['surface3', ui.surface3, 'ui.surface3'],
    ['hud shellBg', hud.shellBg, 'hud.shellBg'],
    ['hud panelBg', hud.panelBg, 'hud.panelBg'],
  ];
  for (const [name, colour, key] of surfaces) {
    add(`text on ${name}`, ui.text, colour, 4.5, ['ui.text', key]);
    add(`textMuted on ${name}`, ui.textMuted, colour, 4.5, ['ui.textMuted', key]);
    add(`textDim on ${name}`, ui.textDim, colour, 4.5, ['ui.textDim', key]);
  }

  // accent, danger, ok and warn are used as text colours (links, errors, status, badges): 4.5 where text normally sits, 3 on the third
  // surface and the shell, which carry fills and large text (plan amendment A17).
  for (const name of ['accent', 'danger', 'ok', 'warn']) {
    for (const [where, colour, key] of [
      ['bg', ui.bg, 'ui.bg'],
      ['surface1', ui.surface1, 'ui.surface1'],
      ['surface2', ui.surface2, 'ui.surface2'],
      ['hud panelBg', hud.panelBg, 'hud.panelBg'],
    ] as Array<[string, string, string]>) {
      add(`${name} on ${where}`, ui[name], colour, 4.5, [`ui.${name}`, key]);
    }
    for (const [where, colour, key] of [
      ['surface3', ui.surface3, 'ui.surface3'],
      ['hud shellBg', hud.shellBg, 'hud.shellBg'],
    ] as Array<[string, string, string]>) {
      add(`${name} on ${where}`, ui[name], colour, 3, [`ui.${name}`, key]);
    }
  }
  add('textInverse on strong', ui.textInverse, ui.strong, 4.5, ['ui.textInverse', 'ui.strong']);
  add('textInverse on accent', ui.textInverse, ui.accent, 4.5, ['ui.textInverse', 'ui.accent']);

  // The HUD names are text too: the panel title is the accent, widget values are warning and critical.
  add('hud accent on panelBg', hud.accent, hud.panelBg, 4.5, ['hud.accent', 'hud.panelBg']);
  add('hud accent on shellBg', hud.accent, hud.shellBg, 3, ['hud.accent', 'hud.shellBg']);
  add('hud warning on panelBg', hud.warning, hud.panelBg, 4.5, ['hud.warning', 'hud.panelBg']);
  add('hud critical on panelBg', hud.critical, hud.panelBg, 4.5, ['hud.critical', 'hud.panelBg']);

  // The tint colour is used as text too (white-with-alpha text became rgb(tint / 0.92)).
  for (const [where, colour, key] of [
    ['bg', ui.bg, 'ui.bg'],
    ['surface1', ui.surface1, 'ui.surface1'],
    ['surface2', ui.surface2, 'ui.surface2'],
    ['hud panelBg', hud.panelBg, 'hud.panelBg'],
  ] as Array<[string, string, string]>) {
    add(`tint on ${where}`, tripletToHex(ui['tint-rgb']), colour, 4.5, ['ui.tint-rgb', key]);
  }
  add('terminal foreground on background', terminal.foreground, terminal.background, 7, ['terminal.foreground', 'terminal.background']);
  return rows;
}

/** The rows that fall below their floor. */
export function contrastWarnings(palette: ThemePalette): ContrastRow[] {
  return contrastRows(palette).filter((row) => row.ratio < row.floor);
}

/** The warnings that involve one palette key (`ui.text`), for the line beside that token. */
export function warningsForKey(warnings: readonly ContrastRow[], key: string): ContrastRow[] {
  return warnings.filter((w) => w.keys.includes(key));
}
