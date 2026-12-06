import { THEME_REGISTRY, resolveActiveTheme } from './themeRegistry';
import { HUD_THEME_IDS, type HudThemeId } from './hudThemeStore';
import { DEFAULT_TERMINAL_COLORS, TERMINAL_COLORS_CHANGED_EVENT, getActiveTerminalColors, setActiveTerminalColors } from '../terminal/terminalColors';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { PALETTE_THEME_IDS, getPalette } from './themePalettes';



describe('resolveActiveTheme', () => {
  it('resolves default to its own shell regardless of viewport width', () => {
    expect(resolveActiveTheme('default', 1440).theme.id).toBe('default');
    expect(resolveActiveTheme('default', 600).theme.id).toBe('default');
  });

  it('resolves slate-amber to its own shell at desktop widths', () => {
    const resolved = resolveActiveTheme('slate-amber', 1440);
    expect(resolved.theme.id).toBe('slate-amber');
    expect(resolved.ShellComponent).toBe(THEME_REGISTRY['slate-amber'].ShellComponent);
    expect(resolved.isNarrow).toBe(false);
  });

  it('resolves slate-amber to ITS OWN narrow shell (and styles) below its breakpoint, not a fallback to default', () => {
    const resolved = resolveActiveTheme('slate-amber', 600);
    expect(resolved.theme.id).toBe('slate-amber');
    expect(resolved.ShellComponent).toBe(THEME_REGISTRY['slate-amber'].NarrowShellComponent);
    expect(resolved.ShellComponent).not.toBe(THEME_REGISTRY['slate-amber'].ShellComponent);
    expect(resolved.isNarrow).toBe(true);
  });

  it('falls back to default (shell and styles) for a theme with no NarrowShellComponent of its own', () => {
    // Proves the generic fallback path itself still works, for whichever
    // future theme doesn't define a narrow variant — exercised here by
    // temporarily removing slate-amber's, not a hypothetical.
    const real = THEME_REGISTRY['slate-amber'].NarrowShellComponent;
    delete THEME_REGISTRY['slate-amber'].NarrowShellComponent;
    try {
      const resolved = resolveActiveTheme('slate-amber', 600);
      expect(resolved.theme.id).toBe('default');
      expect(resolved.ShellComponent).toBe(THEME_REGISTRY.default.ShellComponent);
      expect(resolved.isNarrow).toBe(true);
    } finally {
      THEME_REGISTRY['slate-amber'].NarrowShellComponent = real;
    }
  });

  it('treats exactly the breakpoint width as narrow (matches the original > 900 desktop check)', () => {
    expect(resolveActiveTheme('slate-amber', 900).isNarrow).toBe(true);
    expect(resolveActiveTheme('slate-amber', 901).isNarrow).toBe(false);
  });

  it('falls back to default for an unknown/corrupt theme id', () => {
    const resolved = resolveActiveTheme('not-a-real-theme' as never, 1440);
    expect(resolved.theme.id).toBe('default');
  });
});

// Every theme built from a palette (themePalettes.json) is registered by generatedTheme and behaves the same way; each theme phase adds its id here.
const GENERATED_THEMES: Array<[Exclude<HudThemeId, 'default' | 'slate-amber'>, string]> = [
  ['level-9', 'Level 9'],
  ['dungeon-keep', 'Dungeon Keep'],
  ['level-1', 'Level 1'],
  ['level-3', 'Level 3'],
  ['overworld', 'Overworld'],
  ['death-mountain', 'Death Mountain'],
  ['powder-punch', 'Powder Punch'],
  ['sky-high', 'Sky High'],
  ['lilac-dusk', 'Lilac Dusk'],
  ['jungle-fever', 'Jungle Fever'],
  ['high-contrast', 'High Contrast'],
];

describe.each(GENERATED_THEMES)('%s (a generated theme on the compact shells)', (id, label) => {
  it('is labelled from its palette and resolves to its own shells at desktop and narrow widths, never the default shell (E2)', () => {
    const def = THEME_REGISTRY[id];
    expect(def.label).toBe(getPalette(id).label);
    expect(def.label).toBe(label);
    const desktop = resolveActiveTheme(id, 1440);
    expect(desktop.theme.id).toBe(id);
    expect(desktop.ShellComponent).toBe(def.ShellComponent);
    expect(desktop.isNarrow).toBe(false);
    const narrow = resolveActiveTheme(id, 600);
    expect(narrow.theme.id).toBe(id);
    expect(narrow.ShellComponent).toBe(def.NarrowShellComponent);
    expect(narrow.ShellComponent).not.toBe(def.ShellComponent);
    expect(narrow.ShellComponent).not.toBe(THEME_REGISTRY.default.ShellComponent);
    expect(resolveActiveTheme(id, 900).isNarrow).toBe(true);
    expect(resolveActiveTheme(id, 901).isNarrow).toBe(false);
  });

  it("hands the terminal the palette's colours and sets its own attribute when its styles load", () => {
    expect(THEME_REGISTRY[id].terminal).toEqual(getPalette(id).terminal);
    THEME_REGISTRY[id].loadStyles?.();
    try {
      expect(document.documentElement.getAttribute('data-hud-theme')).toBe(id);
      expect(getActiveTerminalColors()).toEqual(getPalette(id).terminal);
    } finally {
      THEME_REGISTRY.default.loadStyles?.();
      document.documentElement.removeAttribute('data-hud-theme');
    }
  });

  it('does not run the slate-amber plugin hook', () => {
    expect(THEME_REGISTRY[id].onActivate).toBeUndefined();
  });
});

describe('loadStyles', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-hud-theme');
  });

  it("sets data-hud-theme to the theme's own id, for every registered theme", () => {
    THEME_REGISTRY.default.loadStyles?.();
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe('default');

    THEME_REGISTRY['slate-amber'].loadStyles?.();
    expect(document.documentElement.getAttribute('data-hud-theme')).toBe('slate-amber');
  });
});

describe('registry, id list and palettes agree (E9)', () => {
  it('HUD_THEME_IDS and the registry keys are the same set, and each entry carries its own id and a label', () => {
    expect(Object.keys(THEME_REGISTRY).sort()).toEqual([...HUD_THEME_IDS].sort());
    for (const id of HUD_THEME_IDS) {
      expect(THEME_REGISTRY[id].id).toBe(id);
      expect(THEME_REGISTRY[id].label.length).toBeGreaterThan(0);
    }
  });

  it('every registered theme other than default and slate-amber has a palette', () => {
    for (const id of HUD_THEME_IDS) {
      if (id === 'default' || id === 'slate-amber') continue;
      expect(PALETTE_THEME_IDS).toContain(id);
    }
  });

  it('every registered theme but default and slate-amber is covered by the generated-theme tests above', () => {
    const registered = HUD_THEME_IDS.filter((id) => id !== 'default' && id !== 'slate-amber');
    expect([...registered].sort()).toEqual(GENERATED_THEMES.map(([id]) => id).sort());
  });

  it('every palette has a registry entry: no theme is left pending (the id list, the registry and the palettes are one set)', () => {
    const unregistered = PALETTE_THEME_IDS.filter((id) => !(HUD_THEME_IDS as readonly string[]).includes(id));
    expect(unregistered).toEqual([]);
    expect([...PALETTE_THEME_IDS, 'default', 'slate-amber'].sort()).toEqual([...HUD_THEME_IDS].sort());
  });

  it('the built-in labels are distinct, so the picker never shows two alike', () => {
    const labels = Object.values(THEME_REGISTRY).map((t) => t.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('terminal colours (loadStyles)', () => {
  afterEach(() => {
    setActiveTerminalColors(DEFAULT_TERMINAL_COLORS);
    document.documentElement.removeAttribute('data-hud-theme');
  });

  it('every registered theme gives the terminal black on light grey (owner decision), by default or explicitly', () => {
    for (const id of HUD_THEME_IDS) {
      THEME_REGISTRY[id].loadStyles?.();
      expect(getActiveTerminalColors()).toEqual({ background: '#000000', foreground: '#e0e0e0' });
    }
  });

  it('a theme that declares terminal colours hands them to the terminal when its styles load, and the next theme resets them', () => {
    const light = { background: '#f4f1ea', foreground: '#1b1b1b' };
    THEME_REGISTRY['slate-amber'].terminal = light; // test-only: no shipped theme is light
    try {
      const seen: unknown[] = [];
      const off = ListenEvent<unknown>(TERMINAL_COLORS_CHANGED_EVENT, (p) => seen.push(p));
      THEME_REGISTRY['slate-amber'].loadStyles?.();
      expect(getActiveTerminalColors()).toEqual(light);
      expect(document.documentElement.getAttribute('data-hud-theme')).toBe('slate-amber');

      THEME_REGISTRY.default.loadStyles?.();
      off();
      expect(getActiveTerminalColors()).toEqual(DEFAULT_TERMINAL_COLORS);
      expect(seen).toEqual([light, DEFAULT_TERMINAL_COLORS]);
    } finally {
      delete THEME_REGISTRY['slate-amber'].terminal;
    }
  });
});
