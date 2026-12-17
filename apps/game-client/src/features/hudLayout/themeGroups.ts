import { getCustomTheme, listCustomThemes } from './customThemeStore';
import { HUD_THEME_IDS, type ActiveThemeId } from './hudThemeStore';
import { getPalette, PALETTE_THEME_IDS, type PaletteThemeId, type ThemePalette } from './themePalettes';
import { THEME_REGISTRY } from './themeRegistry';

/** The two lists every theme picker shows side by side. A theme belongs to the list its colour scheme names. */
export type ThemeGroupKey = 'light' | 'dark';

export const THEME_GROUP_LABELS: Record<ThemeGroupKey, string> = { light: 'Light themes', dark: 'Dark themes' };

/** One selectable theme: its id, the name shown and the list it belongs to. */
export interface ThemeChoice {
  id: ActiveThemeId;
  label: string;
  group: ThemeGroupKey;
  custom: boolean;
}

// Default and Slate & Amber predate the palette file and have no palette to read a scheme from; both are dark (their surfaces are
// #101010 to #2a2a2a and #111113), so they are listed here rather than guessed from a stylesheet.
const LEGACY_DARK: readonly string[] = ['default', 'slate-amber'];

function isPaletteId(id: string): id is PaletteThemeId {
  return (PALETTE_THEME_IDS as readonly string[]).includes(id);
}

/** The list a built-in theme belongs to; a palette theme reads its own `scheme`, the two older themes are dark. */
export function builtInThemeGroup(id: string): ThemeGroupKey {
  if (isPaletteId(id)) return getPalette(id).ui.scheme === 'light' ? 'light' : 'dark';
  return 'dark';
}

/** Every theme the user can pick: the built-in themes in registry order, then the custom themes in the order they were made. */
export function listThemeChoices(): ThemeChoice[] {
  const builtIn: ThemeChoice[] = HUD_THEME_IDS.map((id) => ({
    id,
    label: THEME_REGISTRY[id].label,
    group: LEGACY_DARK.includes(id) ? 'dark' : builtInThemeGroup(id),
    custom: false,
  }));
  const custom: ThemeChoice[] = listCustomThemes().map((theme) => ({
    id: theme.id,
    label: theme.name,
    group: theme.palette.ui.scheme === 'light' ? 'light' : 'dark',
    custom: true,
  }));
  return [...builtIn, ...custom];
}

export interface ThemeGroups {
  light: ThemeChoice[];
  dark: ThemeChoice[];
}

/** Splits choices into the two lists, keeping their order inside each list. */
export function groupThemeChoices(choices: readonly ThemeChoice[]): ThemeGroups {
  return {
    light: choices.filter((c) => c.group === 'light'),
    dark: choices.filter((c) => c.group === 'dark'),
  };
}

/** The list that holds the theme in use, or null when the id is in neither (a theme that was deleted reads as Default elsewhere). */
export function activeThemeGroup(choices: readonly ThemeChoice[], activeId: ActiveThemeId): ThemeGroupKey | null {
  return choices.find((c) => c.id === activeId)?.group ?? null;
}

/** The palette behind a theme id: a custom theme's own, a palette theme's, or null for Default and Slate & Amber (and an unknown id). */
export function paletteForThemeId(id: string): ThemePalette | null {
  const custom = getCustomTheme(id);
  if (custom) return custom.palette;
  return isPaletteId(id) ? getPalette(id) : null;
}
