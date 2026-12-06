import { getAllPalettes, getPalette, HUD_PALETTE_KEYS, PALETTE_THEME_IDS, validatePalette, type ThemePalette } from './themePalettes';
import { contrastRows, contrastWarnings, luminance } from './themeContrast';
import { UI_TOKEN_NAMES } from './themeTokens';

const palettes = getAllPalettes();
const clone = (id: string): ThemePalette => JSON.parse(JSON.stringify(getPalette(id)));

describe('themePalettes', () => {
  it('has a palette for each of the eleven new themes, and nothing else is exported as one', () => {
    expect(PALETTE_THEME_IDS).toEqual(['level-9', 'dungeon-keep', 'level-1', 'level-3', 'overworld', 'death-mountain', 'powder-punch', 'sky-high', 'lilac-dusk', 'jungle-fever', 'high-contrast']);
    expect(Object.keys(palettes).sort()).toEqual([...PALETTE_THEME_IDS].sort());
  });

  it.each(PALETTE_THEME_IDS)('%s sets every ui token and every hud key', (id) => {
    const p = palettes[id];
    expect(Object.keys(p.ui).sort()).toEqual([...UI_TOKEN_NAMES].sort());
    expect(Object.keys(p.hud).sort()).toEqual([...HUD_PALETTE_KEYS].sort());
  });

  it('the shipped terminal colours are black with light text for all eleven (owner decision)', () => {
    for (const id of PALETTE_THEME_IDS) expect(palettes[id].terminal).toEqual({ background: '#000000', foreground: '#e0e0e0' });
  });

  it('light themes declare scheme light and the dark themes declare dark, so native controls follow', () => {
    const light = ['level-9', 'overworld', 'powder-punch', 'sky-high', 'lilac-dusk'];
    for (const id of PALETTE_THEME_IDS) expect([id, palettes[id].ui.scheme]).toEqual([id, light.includes(id) ? 'light' : 'dark']);
  });

  it.each(PALETTE_THEME_IDS)('%s meets the contrast floors (E8)', (id) => {
    // the rules live in themeContrast.ts, the one source this test and the theme creator share (the creator shows a warning for each row below its floor)
    expect(contrastRows(palettes[id]).length).toBeGreaterThan(50);
    const below = contrastWarnings(palettes[id]).map((row) => `${row.name} is ${row.ratio.toFixed(2)}, needs ${row.floor}`);
    expect(below).toEqual([]);
  });

  it('High Contrast goes well beyond the floors: every text row reaches 7 (AAA), every row that needs 3 reaches 4.5, and it is a dark theme with white borders', () => {
    const p = palettes['high-contrast'];
    const short = contrastRows(p)
      .filter((row) => row.ratio < (row.floor >= 4.5 ? 7 : 4.5))
      .map((row) => `${row.name} is ${row.ratio.toFixed(2)}`);
    expect(short).toEqual([]);
    expect(p.ui.scheme).toBe('dark');
    expect(p.ui.borderStrong).toBe('#ffffff');
    expect(p.hud.panelBorder).toBe('#ffffff');
  });

  it('the dark themes step up in lightness from the page and the light themes step the page below the panel', () => {
    for (const id of ['dungeon-keep', 'level-1', 'level-3', 'death-mountain', 'jungle-fever', 'high-contrast'] as const) {
      const d = palettes[id].ui;
      expect(luminance(d.bg)).toBeLessThan(luminance(d.surface1));
      expect(luminance(d.surface1)).toBeLessThan(luminance(d.surface2));
      expect(luminance(d.surface2)).toBeLessThan(luminance(d.surface3));
    }
    for (const id of ['level-9', 'overworld', 'powder-punch', 'sky-high', 'lilac-dusk'] as const) {
      const u = palettes[id].ui;
      expect(luminance(u.bg)).toBeLessThan(luminance(u.surface1));
    }
  });

  it('rejects a missing ui token, naming the palette and the token', () => {
    const p = clone('sky-high');
    delete p.ui.surface2;
    expect(() => validatePalette('sky-high', p)).toThrow('theme palette "sky-high": ui.surface2 is missing');
  });

  it('rejects a malformed hex, a short hex and a missing hud key', () => {
    const bad = clone('level-9');
    bad.ui.text = '#12345';
    expect(() => validatePalette('level-9', bad)).toThrow('ui.text is not a valid #rrggbb colour: "#12345"');
    const named = clone('level-9');
    named.ui.bg = 'silver';
    expect(() => validatePalette('level-9', named)).toThrow('ui.bg is not a valid #rrggbb colour');
    const noHud = clone('level-9');
    delete (noHud.hud as Partial<typeof noHud.hud>).panelBg;
    expect(() => validatePalette('level-9', noHud)).toThrow('hud.panelBg is missing');
  });

  it('rejects a bad rgb triplet, a bad scheme, a bad glow and a bad terminal colour', () => {
    const triplet = clone('powder-punch');
    triplet.ui['shade-rgb'] = '0,0,0';
    expect(() => validatePalette('powder-punch', triplet)).toThrow('ui.shade-rgb must be an "r g b" triplet');
    const big = clone('powder-punch');
    big.ui['tint-rgb'] = '300 0 0';
    expect(() => validatePalette('powder-punch', big)).toThrow('ui.tint-rgb must be an "r g b" triplet');
    const scheme = clone('powder-punch');
    scheme.ui.scheme = 'sepia';
    expect(() => validatePalette('powder-punch', scheme)).toThrow('ui.scheme must be "dark" or "light"');
    const glow = clone('powder-punch');
    glow.hud.accentGlow = '#c2185b';
    expect(() => validatePalette('powder-punch', glow)).toThrow('hud.accentGlow is not a valid rgba() colour');
    const term = clone('powder-punch');
    term.terminal.foreground = 'white';
    expect(() => validatePalette('powder-punch', term)).toThrow('terminal.foreground is not a valid #rrggbb colour');
    const noLabel = clone('powder-punch');
    noLabel.label = '';
    expect(() => validatePalette('powder-punch', noLabel)).toThrow('label is missing');
  });

  it('rejects a bad hud hex with the #rrggbb wording, and a palette with no hud or no terminal object at all', () => {
    const hex = clone('sky-high');
    hex.hud.accent = 'blue';
    expect(() => validatePalette('sky-high', hex)).toThrow('hud.accent is not a valid #rrggbb colour: "blue"');
    const noHud = clone('sky-high') as Partial<ThemePalette>;
    delete noHud.hud;
    expect(() => validatePalette('sky-high', noHud as ThemePalette)).toThrow('hud.accent is missing');
    const noTerminal = clone('sky-high') as Partial<ThemePalette>;
    delete noTerminal.terminal;
    expect(() => validatePalette('sky-high', noTerminal as ThemePalette)).toThrow('terminal.background is not a valid #rrggbb colour: "undefined"');
    const noUi = clone('sky-high') as Partial<ThemePalette>;
    delete noUi.ui;
    expect(() => validatePalette('sky-high', noUi as ThemePalette)).toThrow('ui.bg is missing');
  });

  it('getPalette refuses an id with no palette', () => {
    expect(() => getPalette('slate-amber')).toThrow('no theme palette for "slate-amber"');
  });
});
