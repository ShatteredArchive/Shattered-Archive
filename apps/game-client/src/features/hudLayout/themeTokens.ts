import tokensJson from './themeTokens.json';

/**
 * The colour tokens a theme can set. The JSON beside this file is the single list: the colour scripts in `scripts/` (tokenize, verify,
 * skin generator) read the same file. `ui` tokens are the `--sa-ui-<name>` variables stylesheets read; `hud` names are the older
 * `--sa-*` variables of the HUD shell skin and are never used as ui tokens (edge case TH-06).
 */
export interface UiTokenDefinition {
  name: string;
  role: string;
  kind?: 'rgb' | 'scheme';
}

export const UI_TOKENS: readonly UiTokenDefinition[] = tokensJson.ui as UiTokenDefinition[];
export const HUD_TOKEN_NAMES: readonly string[] = tokensJson.hud;

export const UI_TOKEN_NAMES: readonly string[] = UI_TOKENS.map((t) => t.name);

/** `var(--sa-ui-<name>, <fallback>)`: for a colour chosen in code, so it follows the theme and keeps today's value as the fallback. */
export function uiVar(name: string, fallback: string): string {
  if (!UI_TOKEN_NAMES.includes(name)) throw new Error(`unknown ui token: ${name}`);
  return `var(--sa-ui-${name}, ${fallback})`;
}

/** The value a theme sets for a token, as a custom property declaration name. */
export function uiPropertyName(name: string): string {
  if (!UI_TOKEN_NAMES.includes(name)) throw new Error(`unknown ui token: ${name}`);
  return `--sa-ui-${name}`;
}
