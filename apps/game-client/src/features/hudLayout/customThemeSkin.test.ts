import { CUSTOM_THEME_STYLE_ID, applyCustomTheme, customThemeCss, removeCustomThemeStyle } from './customThemeSkin';
import { getPalette, type ThemePalette } from './themePalettes';
import { UI_TOKEN_NAMES } from './themeTokens';

function palette(id = 'level-9'): ThemePalette {
  return JSON.parse(JSON.stringify(getPalette(id)));
}

const style = () => document.getElementById(CUSTOM_THEME_STYLE_ID);

afterEach(() => removeCustomThemeStyle());

describe('customThemeCss', () => {
  it('sets every ui token once, the HUD names, the terminal background and the scheme, gated behind the single value custom', () => {
    const css = customThemeCss(palette());
    expect(css.startsWith(":root[data-hud-theme='custom'] {")).toBe(true);
    for (const name of UI_TOKEN_NAMES) expect(css.split(`--sa-ui-${name}:`).length).toBe(2);
    for (const name of ['--sa-accent', '--sa-accent-glow', '--sa-panel-bg', '--sa-panel-border', '--sa-shell-bg', '--sa-warning', '--sa-critical', '--sa-terminal-bg']) {
      expect(css).toContain(`  ${name}: `);
    }
    expect(css).toContain(`color-scheme: ${getPalette('level-9').ui.scheme};`);
    expect(css.match(/data-hud-theme/g)).toHaveLength(1);
  });

  it('writes only values of the allowed shapes: every declaration value is a hex colour, an rgba(), a triplet or dark/light', () => {
    const css = customThemeCss(palette('powder-punch'));
    const values = css
      .split('\n')
      .filter((line) => line.startsWith('  ') && line.includes(':'))
      .map((line) => line.slice(line.indexOf(':') + 1).replace(/;$/, '').trim());
    expect(values.length).toBeGreaterThan(30);
    for (const value of values) expect(value).toMatch(/^(#[0-9a-f]{6}|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*[\d.]+\s*\)|\d{1,3} \d{1,3} \d{1,3}|dark|light)$/i);
  });

  it('refuses a palette with a value outside those shapes, naming the key, and writes nothing (E14, E17)', () => {
    const bad = palette();
    bad.ui.accent = 'red; } body { display: none';
    expect(() => customThemeCss(bad)).toThrow(/ui\.accent/);
    expect(applyCustomTheme(bad)).toBe(false);
    expect(style()).toBeNull();
  });

  it('gives a dark island its own panel colours on a dark theme and the Default dark pair on a light theme, as the generator does', () => {
    const dark = customThemeCss(palette('dungeon-keep'));
    expect(dark).toContain(`--sa-island-bg: ${getPalette('dungeon-keep').hud.panelBg};`);
    const light = customThemeCss(palette('level-9'));
    expect(light).toContain('--sa-island-bg: #121212;');
    expect(light).toContain('--sa-island-accent: #e0a94a;');
  });
});

describe('applyCustomTheme and removeCustomThemeStyle', () => {
  it('writes one style element, replaces its text on the next call instead of adding another, and removes it on request (E17)', () => {
    expect(applyCustomTheme(palette('level-9'))).toBe(true);
    const first = style();
    expect(first?.textContent).toContain(`--sa-ui-bg: ${getPalette('level-9').ui.bg};`);
    expect(applyCustomTheme(palette('sky-high'))).toBe(true);
    expect(document.querySelectorAll(`#${CUSTOM_THEME_STYLE_ID}`)).toHaveLength(1);
    expect(style()).toBe(first);
    expect(style()?.textContent).toContain(`--sa-ui-bg: ${getPalette('sky-high').ui.bg};`);
    expect(style()?.textContent).not.toContain(getPalette('level-9').ui.bg);
    removeCustomThemeStyle();
    expect(style()).toBeNull();
  });

  it('removing when there is no style element is a no-op', () => {
    expect(() => removeCustomThemeStyle()).not.toThrow();
  });

  it('says false, and throws nothing, when the document cannot be written to or read from (E17)', () => {
    const append = jest.spyOn(document.head, 'appendChild').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(applyCustomTheme(palette())).toBe(false);
    } finally {
      append.mockRestore();
    }
    const lookup = jest.spyOn(document, 'getElementById').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      // a failed look-up reads as "no element yet", so a new one is written; removing never throws
      expect(applyCustomTheme(palette())).toBe(true);
      expect(() => removeCustomThemeStyle()).not.toThrow();
    } finally {
      lookup.mockRestore();
    }
    expect(style()?.textContent).toContain('--sa-ui-bg');
  });

  it('puts the text in as text, not markup', () => {
    applyCustomTheme(palette());
    expect(style()?.children).toHaveLength(0);
  });
});
