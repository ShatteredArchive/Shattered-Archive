import React from 'react';
import type { HudShellBaseProps } from '../../components/hud/LayoutShellProps';
import { pluginHost } from '../plugins/pluginHost';
import type { ActiveThemeId, HudThemeId } from './hudThemeStore';
import { applyCustomTheme, CUSTOM_THEME_ATTRIBUTE, removeCustomThemeStyle } from './customThemeSkin';
import { getCustomTheme } from './customThemeStore';
import type { CustomTheme } from './customThemeTypes';
import { DEFAULT_TERMINAL_COLORS, setActiveTerminalColors, type TerminalColors } from '../terminal/terminalColors';
import { getPalette, type PaletteThemeId } from './themePalettes';

export type { ActiveThemeId, HudThemeId } from './hudThemeStore';

const DEFAULT_NARROW_BREAKPOINT = 900;

export interface ThemeDefinition {
  id: ActiveThemeId;
  label: string;
  /** Changes when the theme's content does (a custom theme's updatedAt), so a caller re-applies the styles of an edited theme. Absent for built-ins. */
  revision?: number;
  ShellComponent: React.LazyExoticComponent<React.ComponentType<HudShellBaseProps>>;
  /**
   * A theme's own narrow-viewport variant, styled with that theme's own
   * color scheme. If a theme doesn't define one, resolveActiveTheme falls
   * back to 'default's shell (and styles) at narrow widths — today's
   * behavior for any theme that hasn't built its own narrow layout yet.
   */
  NarrowShellComponent?: React.LazyExoticComponent<React.ComponentType<HudShellBaseProps>>;
  /** Width at/below which NarrowShellComponent (or the fallback) applies. */
  narrowBreakpoint?: number;
  /** The terminal's background and foreground under this theme; absent means the default black on light grey. Applied by loadStyles. */
  terminal?: TerminalColors;
  /** Applies this theme's visual skin and terminal colours. Called whenever it becomes active. */
  loadStyles?: () => void;
  /**
   * Called once whenever this theme becomes the resolved active theme
   * (MainContainer calls it AFTER core plugins are registered —
   * pluginHost.enable silently no-ops on an unregistered id otherwise).
   * Separate from loadStyles: this is theme→plugin lifecycle, not visual
   * application. Never auto-DISABLES anything — pluginHost.enable() is
   * idempotent, and a user's own explicit choice (via the Plugins list)
   * always wins since pluginHost.syncInstalled only reconciles plugins
   * present in plugins.installed, leaving anything enabled from here alone.
   */
  onActivate?: () => void;
}

/**
 * Themes apply via a `data-hud-theme` attribute on the root element, not a
 * swapped <link>. A theme's own CSS (e.g. slateAmber.theme.scss) is gated
 * entirely behind `:root[data-hud-theme='<id>']`, and is loaded onto the
 * page as a side effect of its ShellComponent's own lazy chunk — this just
 * flips the attribute that makes those already-loaded rules take effect.
 */
function setActiveThemeAttribute(id: HudThemeId | typeof CUSTOM_THEME_ATTRIBUTE): void {
  try {
    document.documentElement.setAttribute('data-hud-theme', id);
  } catch {
    // non-browser environment (SSR/tests) — nothing to set
  }
}

type ShellModule = { default: React.ComponentType<HudShellBaseProps> };

/**
 * A lazy shell that loads the theme's skin stylesheet BEFORE the shell chunk, so no frame ever shows the shell without its skin
 * (edge case E3). A failing skin import rejects the lazy component, so the error boundary around the shell shows it instead of a
 * half-themed page. Used by every generated theme (Slate & Amber's skin is imported by its shell files, as before).
 */
export function lazyThemedShell(
  loadSkin: () => Promise<unknown>,
  loadShell: () => Promise<ShellModule>,
): React.LazyExoticComponent<React.ComponentType<HudShellBaseProps>> {
  return React.lazy(async () => {
    await loadSkin();
    return loadShell();
  });
}

/** What every theme's loadStyles does: flip the attribute that enables its skin, then hand the terminal its colours. */
function applyTheme(id: HudThemeId): void {
  removeCustomThemeStyle();
  setActiveThemeAttribute(id);
  setActiveTerminalColors(THEME_REGISTRY[id].terminal ?? DEFAULT_TERMINAL_COLORS);
}

/**
 * A theme built from a palette in themePalettes.json: the label and terminal colours come from the palette, the look from its generated
 * skin (styles/hud/themes/<id>.theme.scss, loaded before the shell chunk, E3), and the layout from the compact shells (reused as they are).
 * `loadSkin` is passed in because Vite needs the literal import path.
 */
function generatedTheme(id: PaletteThemeId & HudThemeId, loadSkin: () => Promise<unknown>): ThemeDefinition {
  const palette = getPalette(id);
  return {
    id,
    label: palette.label,
    ShellComponent: lazyThemedShell(loadSkin, () => import('../../components/hud/CompactLayoutShell')),
    NarrowShellComponent: lazyThemedShell(loadSkin, () => import('../../components/hud/CompactLayoutShellNarrow')),
    narrowBreakpoint: DEFAULT_NARROW_BREAKPOINT,
    terminal: palette.terminal,
    loadStyles: () => applyTheme(id),
  };
}

export const THEME_REGISTRY: Record<HudThemeId, ThemeDefinition> = {
  default: {
    id: 'default',
    label: 'Default',
    ShellComponent: React.lazy(() => import('../../components/hud/DefaultThemeShell')),
    loadStyles: () => applyTheme('default'),
  },
  'slate-amber': {
    id: 'slate-amber',
    label: 'Slate & Amber',
    ShellComponent: React.lazy(() => import('../../components/hud/CompactLayoutShell')),
    NarrowShellComponent: React.lazy(() => import('../../components/hud/CompactLayoutShellNarrow')),
    narrowBreakpoint: DEFAULT_NARROW_BREAKPOINT,
    loadStyles: () => applyTheme('slate-amber'),
    onActivate: () => pluginHost.enable('world-time-and-identity'),
  },
  'level-9': generatedTheme('level-9', () => import('../../styles/hud/themes/level-9.theme.scss')),
  'dungeon-keep': generatedTheme('dungeon-keep', () => import('../../styles/hud/themes/dungeon-keep.theme.scss')),
  'level-1': generatedTheme('level-1', () => import('../../styles/hud/themes/level-1.theme.scss')),
  'level-3': generatedTheme('level-3', () => import('../../styles/hud/themes/level-3.theme.scss')),
  'overworld': generatedTheme('overworld', () => import('../../styles/hud/themes/overworld.theme.scss')),
  'death-mountain': generatedTheme('death-mountain', () => import('../../styles/hud/themes/death-mountain.theme.scss')),
  'powder-punch': generatedTheme('powder-punch', () => import('../../styles/hud/themes/powder-punch.theme.scss')),
  'sky-high': generatedTheme('sky-high', () => import('../../styles/hud/themes/sky-high.theme.scss')),
  'lilac-dusk': generatedTheme('lilac-dusk', () => import('../../styles/hud/themes/lilac-dusk.theme.scss')),
  'jungle-fever': generatedTheme('jungle-fever', () => import('../../styles/hud/themes/jungle-fever.theme.scss')),
  'high-contrast': generatedTheme('high-contrast', () => import('../../styles/hud/themes/high-contrast.theme.scss')),
};

// The shells of every custom theme: the compact pair, with the one static custom skin (the variables come from the run-time style element).
// Built once, because a new React.lazy on every render would remount the shell.
const CUSTOM_SHELL = lazyThemedShell(
  () => import('../../styles/hud/themes/custom.theme.scss'),
  () => import('../../components/hud/CompactLayoutShell'),
);
const CUSTOM_NARROW_SHELL = lazyThemedShell(
  () => import('../../styles/hud/themes/custom.theme.scss'),
  () => import('../../components/hud/CompactLayoutShellNarrow'),
);

// One definition per custom theme and edit: resolveActiveTheme runs on every render, and callers compare definitions by id and revision.
const customDefinitions = new Map<string, ThemeDefinition>();

function customThemeDefinition(theme: CustomTheme): ThemeDefinition {
  const known = customDefinitions.get(theme.id);
  if (known && known.revision === theme.updatedAt && known.label === theme.name) return known;
  const definition: ThemeDefinition = {
    id: theme.id,
    label: theme.name,
    revision: theme.updatedAt,
    ShellComponent: CUSTOM_SHELL,
    NarrowShellComponent: CUSTOM_NARROW_SHELL,
    narrowBreakpoint: DEFAULT_NARROW_BREAKPOINT,
    terminal: theme.palette.terminal,
    loadStyles: () => {
      applyCustomTheme(theme.palette);
      setActiveThemeAttribute(CUSTOM_THEME_ATTRIBUTE);
      setActiveTerminalColors(theme.palette.terminal);
    },
  };
  customDefinitions.set(theme.id, definition);
  return definition;
}

export interface ResolvedTheme {
  /** The theme whose STYLES should apply — matches ShellComponent below (may
   *  differ from the originally-selected theme id when falling back at a
   *  narrow width). */
  theme: ThemeDefinition;
  ShellComponent: React.LazyExoticComponent<React.ComponentType<HudShellBaseProps>>;
  isNarrow: boolean;
}

/**
 * Resolves which shell (and whose styles) should actually render for a given
 * selected theme id and viewport width. Pure and synchronous — safe to call
 * every render, no memoization needed.
 */
export function resolveActiveTheme(themeId: ActiveThemeId, viewportWidth: number): ResolvedTheme {
  // a custom id resolves through the custom store; one whose theme is gone resolves to Default (E1, E16)
  // own properties only: an id such as toString or __proto__ must not resolve to something inherited from Object.prototype
  const builtIn = Object.prototype.hasOwnProperty.call(THEME_REGISTRY, themeId);
  const custom = builtIn ? undefined : getCustomTheme(themeId);
  const selected = custom
    ? customThemeDefinition(custom)
    : ((builtIn ? (THEME_REGISTRY as Record<string, ThemeDefinition>)[themeId] : undefined) ?? THEME_REGISTRY.default);
  const breakpoint = selected.narrowBreakpoint ?? DEFAULT_NARROW_BREAKPOINT;
  const isNarrow = viewportWidth <= breakpoint;

  if (isNarrow) {
    if (selected.NarrowShellComponent) {
      return { theme: selected, ShellComponent: selected.NarrowShellComponent, isNarrow: true };
    }
    const fallback = THEME_REGISTRY.default;
    return { theme: fallback, ShellComponent: fallback.ShellComponent, isNarrow: true };
  }

  return { theme: selected, ShellComponent: selected.ShellComponent, isNarrow: false };
}
