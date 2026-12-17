import {
  ALL_TOKEN_FIELDS,
  formatRgba,
  getTokenValue,
  hexToTriplet,
  isHex,
  isValidTokenValue,
  rgbaAlpha,
  setTokenValue,
  TOKEN_GROUPS,
  tokenToHex,
  valueFromHex,
} from './themeEditorModel';
import { getPalette, HUD_PALETTE_KEYS, validatePalette } from './themePalettes';
import { UI_TOKEN_NAMES } from './themeTokens';

describe('the token groups', () => {
  it('hold every ui token, every hud key and both terminal colours exactly once, so a new token cannot be left out of the editor', () => {
    const expected = [...UI_TOKEN_NAMES.map((n) => `ui.${n}`), ...HUD_PALETTE_KEYS.map((k) => `hud.${k}`), 'terminal.background', 'terminal.foreground'];
    expect(ALL_TOKEN_FIELDS.map((f) => f.key).sort()).toEqual([...expected].sort());
  });

  it('are the six groups the editor shows plus the terminal, and every field has a label and a hint', () => {
    expect(TOKEN_GROUPS.map((g) => g.title)).toEqual(['Surfaces', 'Text', 'Borders', 'Accents and states', 'Shade, tint and scheme', 'Game screen (HUD)', 'Terminal']);
    for (const field of ALL_TOKEN_FIELDS) {
      expect(field.label.length).toBeGreaterThan(2);
      expect(field.hint.length).toBeGreaterThan(2);
    }
  });

  it('give each kind to the right tokens: triplets for the rgb tokens, rgba for the glow, scheme for the scheme', () => {
    const kind = (key: string) => ALL_TOKEN_FIELDS.find((f) => f.key === key)?.kind;
    expect(kind('ui.shade-rgb')).toBe('triplet');
    expect(kind('ui.tint-rgb')).toBe('triplet');
    expect(kind('ui.accent-rgb')).toBe('triplet');
    expect(kind('hud.accentGlow')).toBe('rgba');
    expect(kind('ui.scheme')).toBe('scheme');
    expect(kind('ui.bg')).toBe('hex');
  });

  it('every shipped palette value is valid for the kind its field has', () => {
    const palette = getPalette('powder-punch');
    for (const field of ALL_TOKEN_FIELDS) expect([field.key, isValidTokenValue(field.kind, getTokenValue(palette, field.key))]).toEqual([field.key, true]);
  });
});

describe('isValidTokenValue', () => {
  it('accepts only #rrggbb for a hex token (no short form, no alpha, no name, no trailing text)', () => {
    expect(isValidTokenValue('hex', '#a1B2c3')).toBe(true);
    for (const bad of ['#abc', '#abcdef12', 'abcdef', 'red', '#abcdeg', '#abcdef;', '']) expect(isValidTokenValue('hex', bad)).toBe(false);
  });

  it('checks a triplet for three numbers of 0 to 255 and an rgba for its alpha range', () => {
    expect(isValidTokenValue('triplet', '0 128 255')).toBe(true);
    expect(isValidTokenValue('triplet', '0 128 256')).toBe(false);
    expect(isValidTokenValue('triplet', '0,128,255')).toBe(false);
    expect(isValidTokenValue('rgba', 'rgba(1, 2, 3, 0.5)')).toBe(true);
    expect(isValidTokenValue('rgba', 'rgba(1, 2, 3, 1.5)')).toBe(false);
    expect(isValidTokenValue('rgba', 'rgba(1, 2, 300, 0.5)')).toBe(false);
    expect(isValidTokenValue('scheme', 'dark')).toBe(true);
    expect(isValidTokenValue('scheme', 'light')).toBe(true);
    expect(isValidTokenValue('scheme', 'dim')).toBe(false);
  });
});

describe('reading and writing one value', () => {
  it('reads a value by key and gives an empty string for an unknown key', () => {
    const palette = getPalette('level-9');
    expect(getTokenValue(palette, 'ui.bg')).toBe(palette.ui.bg);
    expect(getTokenValue(palette, 'hud.panelBg')).toBe(palette.hud.panelBg);
    expect(getTokenValue(palette, 'terminal.foreground')).toBe(palette.terminal.foreground);
    expect(getTokenValue(palette, 'ui.nothing')).toBe('');
  });

  it('writes into a copy: the source palette is untouched and the copy still validates', () => {
    const palette = getPalette('level-9');
    const before = palette.ui.accent;
    const next = setTokenValue(palette, 'ui.accent', '#123456');
    expect(next.ui.accent).toBe('#123456');
    expect(palette.ui.accent).toBe(before);
    expect(() => validatePalette('x', next)).not.toThrow();
    expect(setTokenValue(palette, 'hud.accentGlow', 'rgba(1, 2, 3, 0.4)').hud.accentGlow).toBe('rgba(1, 2, 3, 0.4)');
    expect(setTokenValue(palette, 'terminal.background', '#101010').terminal.background).toBe('#101010');
  });
});

describe('colour conversions', () => {
  it('round-trips a hex colour through a triplet', () => {
    expect(hexToTriplet('#101018')).toBe('16 16 24');
    expect(valueFromHex('triplet', '#101018', '0 0 0')).toBe('16 16 24');
    expect(tokenToHex('triplet', '16 16 24')).toBe('#101018');
    expect(hexToTriplet('nope')).toBe('');
  });

  it('keeps the alpha of an rgba value when only its colour is chosen, and clamps a given alpha', () => {
    expect(rgbaAlpha('rgba(1, 2, 3, 0.35)')).toBe(0.35);
    expect(rgbaAlpha('not rgba')).toBe(1);
    expect(valueFromHex('rgba', '#0a141e', 'rgba(1, 2, 3, 0.35)')).toBe('rgba(10, 20, 30, 0.35)');
    expect(formatRgba('#ffffff', 5)).toBe('rgba(255, 255, 255, 1)');
    expect(formatRgba('#ffffff', -1)).toBe('rgba(255, 255, 255, 0)');
    expect(formatRgba('#ffffff', Number.NaN)).toBe('rgba(255, 255, 255, 1)');
    expect(formatRgba('#ffffff', 0.456)).toBe('rgba(255, 255, 255, 0.46)');
    expect(tokenToHex('rgba', 'rgba(10, 20, 30, 0.5)')).toBe('#0a141e');
    expect(tokenToHex('rgba', 'garbage')).toBe('');
  });

  it('gives the lower-case hex for a hex token and nothing for a scheme or an unreadable value', () => {
    expect(tokenToHex('hex', '#ABCDEF')).toBe('#abcdef');
    expect(tokenToHex('hex', 'x')).toBe('');
    expect(tokenToHex('scheme', 'dark')).toBe('');
    expect(valueFromHex('hex', '#ABCDEF', '')).toBe('#abcdef');
    expect(isHex('#abcdef')).toBe(true);
    expect(isHex('abcdef')).toBe(false);
  });
});
