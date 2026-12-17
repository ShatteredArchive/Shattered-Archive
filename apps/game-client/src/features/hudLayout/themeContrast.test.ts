import { contrastRatio, contrastRows, contrastWarnings, tripletToHex, warningsForKey } from './themeContrast';
import { getPalette, PALETTE_THEME_IDS, type ThemePalette } from './themePalettes';

const clone = (id: string): ThemePalette => JSON.parse(JSON.stringify(getPalette(id)));

describe('contrastRatio', () => {
  it('is 21 for black on white (either order), 1 for the same colour, and known mid values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('gives 0 for a value that is not #rrggbb, so a half-typed colour is never counted as fine', () => {
    expect(contrastRatio('#fff', '#000000')).toBe(0);
    expect(contrastRatio('red', '#000000')).toBe(0);
    expect(contrastRatio('#000000', '')).toBe(0);
  });
});

describe('tripletToHex', () => {
  it('turns an "r g b" triplet into #rrggbb and gives an empty string for anything else', () => {
    expect(tripletToHex('16 16 24')).toBe('#101018');
    expect(tripletToHex('255 0 128')).toBe('#ff0080');
    expect(tripletToHex('1 2')).toBe('');
    expect(tripletToHex('300 0 0')).toBe('');
    expect(tripletToHex('a b c')).toBe('');
  });
});

describe('contrastRows and contrastWarnings', () => {
  it('lists 53 rules for a palette, each naming the palette keys it reads', () => {
    const rows = contrastRows(getPalette('level-9'));
    expect(rows).toHaveLength(53);
    expect(rows.find((r) => r.name === 'text on bg')).toMatchObject({ keys: ['ui.text', 'ui.bg'], floor: 4.5 });
    expect(rows.find((r) => r.name === 'terminal foreground on background')).toMatchObject({ floor: 7, keys: ['terminal.foreground', 'terminal.background'] });
    expect(rows.find((r) => r.name === 'accent on surface3')?.floor).toBe(3);
  });

  it('finds no warning in any of the ten shipped palettes (the same rules the palette test enforces)', () => {
    for (const id of PALETTE_THEME_IDS) expect(contrastWarnings(getPalette(id)).map((w) => w.name)).toEqual([]);
  });

  it('warns, with the ratio and the keys, when a colour is moved close to its surface', () => {
    const palette = clone('level-9');
    palette.ui.text = palette.ui.bg;
    const warnings = contrastWarnings(palette);
    const names = warnings.map((w) => w.name);
    expect(names).toContain('text on bg');
    expect(warnings.find((w) => w.name === 'text on bg')?.ratio).toBeCloseTo(1, 5);
    expect(warningsForKey(warnings, 'ui.text').length).toBeGreaterThan(0);
    expect(warningsForKey(warnings, 'ui.danger')).toEqual([]);
  });

  it('counts a half-typed colour as a warning rather than skipping it', () => {
    const palette = clone('level-9');
    palette.ui.text = '#12';
    expect(contrastWarnings(palette).some((w) => w.name === 'text on surface1')).toBe(true);
  });

  it('reads the tint colour from its triplet', () => {
    const palette = clone('level-9');
    palette['ui']['tint-rgb'] = '255 255 255';
    expect(contrastWarnings(palette).some((w) => w.name === 'tint on bg')).toBe(true);
  });
});
