import { HUD_PALETTE_KEYS, validatePalette, type HudPaletteKey, type ThemePalette } from './themePalettes';
import { UI_TOKENS } from './themeTokens';
import ansiLight from './themeAnsiLight.json';

/**
 * The look of a custom theme at run time. A built-in theme's variables come from a generated stylesheet; a custom theme's cannot (it did not
 * exist when the client was built), so they are written into ONE <style id="sa-custom-theme"> element, gated behind the single attribute value
 * `custom`, next to the static custom.theme.scss that holds the shared HUD rules gated behind the same value. No skin selector depends on the theme's
 * id, so one set of rules serves every custom theme (and the id, which the player's data carries, never reaches a selector).
 *
 * The text is built only from values that passed validatePalette (#rrggbb, rgba(), "r g b" triplets, dark|light), and the palette is validated
 * again here, so nothing but those shapes is ever written into CSS (E17, E14). The variable list is the generator's
 * (scripts/generate-theme-skins.mjs renderSkin); customThemeSkin.test.ts compares the two so they cannot drift.
 */

/** The attribute value every custom theme sets on <html data-hud-theme>. */
export const CUSTOM_THEME_ATTRIBUTE = 'custom';
export const CUSTOM_THEME_STYLE_ID = 'sa-custom-theme';

const HUD_VARS: Record<HudPaletteKey, string> = {
  accent: '--sa-accent',
  accentGlow: '--sa-accent-glow',
  panelBg: '--sa-panel-bg',
  panelBorder: '--sa-panel-border',
  shellBg: '--sa-shell-bg',
  warning: '--sa-warning',
  critical: '--sa-critical',
};

/** The colours of a "dark island" (a window over a fixed picture) on a light theme: the Default dark pair, as the generator writes them. */
const ISLAND_ON_LIGHT = { bg: '#121212', border: '#2b2b2b', accent: '#e0a94a' };

/**
 * The custom properties a palette sets, in the order the generator writes them (the HUD names, the terminal background, the island colours,
 * then every ui token). Validated first: throws (naming the key) when a value is not one of the allowed shapes. The theme creator's previews
 * put these on a wrapper element instead of the page, so a draft is drawn without being applied.
 */
export function customThemeVariables(palette: ThemePalette): Array<[string, string]> {
  validatePalette('custom theme', palette);
  const light = palette.ui.scheme === 'light';
  const vars: Array<[string, string]> = HUD_PALETTE_KEYS.map((key) => [HUD_VARS[key], palette.hud[key]]);
  vars.push(
    ['--sa-terminal-bg', palette.terminal.background],
    ['--sa-island-bg', light ? ISLAND_ON_LIGHT.bg : palette.hud.panelBg],
    ['--sa-island-border', light ? ISLAND_ON_LIGHT.border : palette.hud.panelBorder],
    ['--sa-island-accent', light ? ISLAND_ON_LIGHT.accent : palette.hud.accent],
  );
  if (light) ansiLight.colors.forEach((c, i) => vars.push([`--sa-ansi-${i}`, c.light]));
  for (const token of UI_TOKENS) vars.push([`--sa-ui-${token.name}`, palette.ui[token.name]]);
  return vars;
}

/** The CSS text for a palette; throws (naming the key) when a value is not one of the allowed shapes. */
export function customThemeCss(palette: ThemePalette): string {
  const vars = customThemeVariables(palette);
  const lines: string[] = [`:root[data-hud-theme='${CUSTOM_THEME_ATTRIBUTE}'] {`, `  color-scheme: ${palette.ui.scheme};`];
  for (const [name, value] of vars) lines.push(`  ${name}: ${value};`);
  lines.push('}', '');
  return lines.join('\n');
}

function styleElement(): HTMLStyleElement | null {
  try {
    return document.getElementById(CUSTOM_THEME_STYLE_ID) as HTMLStyleElement | null;
  } catch {
    return null;
  }
}

/** Writes (or replaces) the custom theme's variables. Returns false, writing nothing, when the palette is not valid. */
export function applyCustomTheme(palette: ThemePalette): boolean {
  let css: string;
  try {
    css = customThemeCss(palette);
  } catch {
    return false;
  }
  try {
    let el = styleElement();
    if (!el) {
      el = document.createElement('style');
      el.id = CUSTOM_THEME_STYLE_ID;
      document.head.appendChild(el);
    }
    // textContent, never innerHTML: the text is CSS, not markup
    el.textContent = css;
    return true;
  } catch {
    return false;
  }
}

/** Removes the custom theme's variables (another theme became active); a no-op when there are none. */
export function removeCustomThemeStyle(): void {
  try {
    styleElement()?.remove();
  } catch {
    // non-browser environment
  }
}
