import { ACCESSIBILITY_SETTINGS_KEY } from './accessibility-settings-store';
import { getHudThemeId, setHudThemeId } from '../hudLayout/hudThemeStore';
import { removeHighContrastBlock } from '../userStyles/userStyleOverrideStore';

/**
 * "Prefer high contrast UI" was an Accessibility checkbox that injected green text on everything (and, with it on a light theme, about 1.3:1).
 * High Contrast is a theme now (work item 2026-12-04_four-new-themes-level-9-and-more, plan amendment A34), so an older stored flag is moved
 * ONCE: when it was on, the injected block is removed from the player's CSS (the rest of their CSS is untouched) and High Contrast is chosen when
 * the theme is still Default; then the flag is dropped from the stored settings. Runs before the first render, so the page never paints twice.
 * The flag is dropped last, so a failed write only repeats the (harmless) steps at the next start. Returns true when a stored flag was on.
 */
export function migrateHighContrastPreference(): boolean {
  let parsed: Record<string, unknown>;
  try {
    const raw = localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY);
    if (!raw) return false;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    parsed = value as Record<string, unknown>;
  } catch {
    return false;
  }
  if (!('preferHighContrast' in parsed)) return false;

  const wasOn = parsed.preferHighContrast === true;
  if (wasOn) {
    if (getHudThemeId() === 'default') setHudThemeId('high-contrast');
    removeHighContrastBlock();
  }
  delete parsed.preferHighContrast;
  try {
    localStorage.setItem(ACCESSIBILITY_SETTINGS_KEY, JSON.stringify(parsed));
  } catch {
    // the next start repeats the steps above, which change nothing a second time
  }
  return wasOn;
}
