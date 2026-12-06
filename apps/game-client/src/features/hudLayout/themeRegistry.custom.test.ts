import { THEME_REGISTRY, resolveActiveTheme } from './themeRegistry';
import { CUSTOM_THEME_ATTRIBUTE, CUSTOM_THEME_STYLE_ID, removeCustomThemeStyle } from './customThemeSkin';
import { removeCustomTheme, resetCustomThemeStoreForTests, upsertCustomTheme } from './customThemeStore';
import { makeCustomThemeId, type CustomTheme } from './customThemeTypes';
import { getPalette } from './themePalettes';
import { DEFAULT_TERMINAL_COLORS, getActiveTerminalColors, setActiveTerminalColors } from '../terminal/terminalColors';

function theme(over: Partial<CustomTheme> = {}): CustomTheme {
  const palette = JSON.parse(JSON.stringify(getPalette('jungle-fever')));
  return { id: makeCustomThemeId(), name: 'Mine', palette, updatedAt: 1, ...over };
}

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
  setActiveTerminalColors(DEFAULT_TERMINAL_COLORS);
  document.documentElement.removeAttribute('data-hud-theme');
});
afterEach(() => removeCustomThemeStyle());

describe('resolveActiveTheme with a custom id', () => {
  it('resolves a stored custom theme at 1440 and at 600 to the compact shells and its own name', () => {
    const mine = theme({ name: 'Moss' });
    expect(upsertCustomTheme(mine).ok).toBe(true);
    const wide = resolveActiveTheme(mine.id, 1440);
    const narrow = resolveActiveTheme(mine.id, 600);
    expect(wide.theme.id).toBe(mine.id);
    expect(wide.theme.label).toBe('Moss');
    expect(wide.isNarrow).toBe(false);
    expect(narrow.theme.id).toBe(mine.id);
    expect(narrow.isNarrow).toBe(true);
    expect(narrow.ShellComponent).not.toBe(wide.ShellComponent);
    // the same shells for every custom theme, so a switch between two custom themes does not remount a different component type
    const other = theme({ name: 'Other' });
    upsertCustomTheme(other);
    expect(resolveActiveTheme(other.id, 1440).ShellComponent).toBe(wide.ShellComponent);
  });

  it('resolves a custom id whose theme was deleted, or never existed here, to Default at both widths (E1, E16)', () => {
    const mine = theme();
    upsertCustomTheme(mine);
    removeCustomTheme(mine.id);
    expect(resolveActiveTheme(mine.id, 1440).theme.id).toBe('default');
    expect(resolveActiveTheme(mine.id, 600).theme.id).toBe('default');
    expect(resolveActiveTheme('custom-00000000-0000-4000-8000-000000000000', 1440).theme.id).toBe('default');
  });

  it('does not take a name from the object prototype for a theme (an id such as toString or __proto__ is Default)', () => {
    for (const id of ['toString', '__proto__', 'constructor', 'hasOwnProperty']) {
      expect(resolveActiveTheme(id as never, 1440).theme.id).toBe('default');
    }
  });

  it('still resolves a built-in id to its own definition, wide and narrow, when custom themes exist', () => {
    upsertCustomTheme(theme());
    expect(resolveActiveTheme('sky-high', 1440).theme.id).toBe('sky-high');
    expect(resolveActiveTheme('sky-high', 1440).isNarrow).toBe(false);
    expect(resolveActiveTheme('sky-high', 600).isNarrow).toBe(true);
    expect(resolveActiveTheme('default', 1440).theme.id).toBe('default');
  });

  it('returns the same definition while the theme is unchanged and a new one with a new revision after an edit, so the caller re-applies its styles', () => {
    const mine = theme({ name: 'One' });
    upsertCustomTheme(mine, { now: 100 });
    const first = resolveActiveTheme(mine.id, 1440).theme;
    expect(resolveActiveTheme(mine.id, 1440).theme).toBe(first);
    expect(first.revision).toBe(100);
    upsertCustomTheme({ ...mine, name: 'Two' }, { now: 200 });
    const second = resolveActiveTheme(mine.id, 1440).theme;
    expect(second).not.toBe(first);
    expect(second.revision).toBe(200);
    expect(second.label).toBe('Two');
  });

  it('applying a custom theme writes its variables, sets the single attribute value custom and hands the terminal the theme colours', () => {
    const mine = theme();
    mine.palette.terminal = { background: '#101820', foreground: '#f0e0d0' };
    upsertCustomTheme(mine);
    resolveActiveTheme(mine.id, 1440).theme.loadStyles?.();
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe(CUSTOM_THEME_ATTRIBUTE);
    expect(document.getElementById(CUSTOM_THEME_STYLE_ID)?.textContent).toContain('--sa-terminal-bg: #101820;');
    expect(getActiveTerminalColors()).toEqual({ background: '#101820', foreground: '#f0e0d0' });
  });

  it('switching to a built-in theme removes the custom style element and sets that theme as the attribute', () => {
    const mine = theme();
    upsertCustomTheme(mine);
    resolveActiveTheme(mine.id, 1440).theme.loadStyles?.();
    expect(document.getElementById(CUSTOM_THEME_STYLE_ID)).not.toBeNull();
    THEME_REGISTRY['level-9'].loadStyles?.();
    expect(document.getElementById(CUSTOM_THEME_STYLE_ID)).toBeNull();
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe('level-9');
  });
});
