import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { hasCustomTheme } from './customThemeStore';
import type { CustomThemeId } from './customThemeTypes';

/**
 * Every theme id the app knows. A new id is appended in the same change that adds its THEME_REGISTRY entry (the registry is a
 * Record over this type, so the compiler refuses one without the other); themeRegistry.test.ts fails when the two lists differ.
 */
export const HUD_THEME_IDS = ['default', 'slate-amber', 'level-9', 'dungeon-keep', 'level-1', 'level-3', 'overworld', 'death-mountain', 'powder-punch', 'sky-high', 'lilac-dusk', 'jungle-fever', 'high-contrast'] as const;

export type HudThemeId = (typeof HUD_THEME_IDS)[number];

/** What can be selected: a built-in theme or one the player made (`custom-<uuid>`, which must exist in customThemeStore). */
export type ActiveThemeId = HudThemeId | CustomThemeId;

const KEY = 'shatteredArchive.hudTheme.id.v1';
const VALID: readonly string[] = HUD_THEME_IDS;

/** Fired whenever setHudThemeId changes the value — same-tab live reactivity.
 * (localStorage's own native `storage` event only fires cross-tab, never for
 * a change made in the tab that called setItem, so MainContainer can't rely
 * on that alone to switch live.) */
export const HUD_THEME_CHANGED_EVENT = 'shatteredarchive:hud-theme-changed';

export function getHudThemeId(): ActiveThemeId {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (VALID.includes(raw as string)) return raw as HudThemeId;
    // a stored custom id whose theme was deleted (or never existed here) is Default, never an error (E1, E16)
    return hasCustomTheme(raw) ? raw : 'default';
  } catch {
    return 'default';
  }
}

export function setHudThemeId(id: ActiveThemeId): void {
  // an id that is neither built in nor an existing custom theme is refused, so the stored value is always one the app can show
  if (!VALID.includes(id) && !hasCustomTheme(id)) return;
  try {
    window.localStorage.setItem(KEY, id);
  } catch {
    // ignore
  }
  DispatchEvent(HUD_THEME_CHANGED_EVENT, { id });
}
