import tokensJson from './themeTokens.json';
import { HUD_TOKEN_NAMES, UI_TOKENS, UI_TOKEN_NAMES, uiPropertyName, uiVar } from './themeTokens';

describe('themeTokens', () => {
  it('every ui token has a unique CSS-safe name and a role description', () => {
    expect(new Set(UI_TOKEN_NAMES).size).toBe(UI_TOKENS.length);
    for (const t of UI_TOKENS) {
      expect(t.name).toMatch(/^[a-zA-Z][\w-]*$/);
      expect(t.role.length).toBeGreaterThan(10);
    }
  });

  it('rgb tokens end in -rgb and the scheme token is named scheme', () => {
    for (const t of UI_TOKENS.filter((x) => x.kind === 'rgb')) expect(t.name).toMatch(/-rgb$/);
    expect(UI_TOKENS.find((t) => t.name === 'scheme')?.kind).toBe('scheme');
  });

  it('the HUD shell names are all --sa- names and none of them is a ui token (TH-06)', () => {
    for (const hud of HUD_TOKEN_NAMES) {
      expect(hud).toMatch(/^--sa-[a-z-]+$/);
      expect(hud.startsWith('--sa-ui-')).toBe(false);
      expect(UI_TOKEN_NAMES.map((n) => `--sa-ui-${n}`)).not.toContain(hud);
    }
    expect(HUD_TOKEN_NAMES).toContain('--sa-accent');
    expect(HUD_TOKEN_NAMES).toContain('--sa-terminal-bg');
  });

  it('the game-colour names are --sa-ansi-0 to 15, a third list that is neither a ui token nor a HUD name (TH-06, E24)', () => {
    expect(tokensJson.ansi).toEqual(Array.from({ length: 16 }, (_, i) => `--sa-ansi-${i}`));
    for (const name of tokensJson.ansi) {
      expect(HUD_TOKEN_NAMES).not.toContain(name);
      expect(name.startsWith('--sa-ui-')).toBe(false);
    }
  });

  it('uiVar keeps the fallback and refuses an unknown token', () => {
    expect(uiVar('surface1', '#181818')).toBe('var(--sa-ui-surface1, #181818)');
    expect(() => uiVar('surfce1', '#181818')).toThrow('unknown ui token: surfce1');
  });

  it('uiPropertyName gives the custom property a theme sets and refuses an unknown token', () => {
    expect(uiPropertyName('text')).toBe('--sa-ui-text');
    expect(() => uiPropertyName('nope')).toThrow('unknown ui token: nope');
  });
});
