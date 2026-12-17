/**
 * @jest-environment node
 */
import path from 'path';
import { compile } from 'sass-embedded';
import { getAllPalettes } from '../../../features/hudLayout/themePalettes';
import { UI_TOKEN_NAMES } from '../../../features/hudLayout/themeTokens';
import { customThemeCss } from '../../../features/hudLayout/customThemeSkin';

// The generated skins are not imported by anything until their theme is registered (Phases 10-13), so the build would never compile them.
// This compiles every one with the real Sass compiler, so a broken mixin or a bad palette value fails here.
const dir = __dirname;
const css = (file: string) => compile(path.join(dir, file)).css;

function selectors(compiled: string, id: string): string[] {
  const gate = `:root[data-hud-theme=${id}]`;
  const found = compiled
    .split('}')
    .map((block) => block.split('{')[0].trim())
    .filter(Boolean)
    .flatMap((group) => group.split(',').map((s) => s.trim()))
    .map((s) => s.split(gate).join(':root[data-hud-theme=ID]'));
  return Array.from(new Set(found)).sort();
}

describe('generated theme skins', () => {
  const palettes = getAllPalettes();

  it.each(Object.keys(palettes))('%s compiles, sets every token from its palette, and gates every rule behind its own id', (id) => {
    const compiled = css(`${id}.theme.scss`);
    const p = palettes[id as keyof typeof palettes];

    for (const name of UI_TOKEN_NAMES) {
      expect(compiled).toContain(`--sa-ui-${name}: ${p.ui[name as keyof typeof p.ui]};`);
    }
    expect(compiled).toContain(`--sa-accent: ${p.hud.accent};`);
    expect(compiled).toContain(`--sa-terminal-bg: ${p.terminal.background};`);
    expect(compiled).toContain(`color-scheme: ${p.ui.scheme};`);

    const rules = selectors(compiled, id);
    expect(rules.length).toBeGreaterThan(5);
    for (const rule of rules) expect(rule.startsWith(':root[data-hud-theme=ID]')).toBe(true);
    // No other theme's id appears: a skin is inert unless its own attribute is set.
    const gates = compiled.match(/data-hud-theme=[\w-]+/g) ?? [];
    expect(new Set(gates)).toEqual(new Set([`data-hud-theme=${id}`]));
  });

  it('the terminal panel is filled from the terminal token, so it matches the terminal and shows no seam', () => {
    const compiled = css('level-9.theme.scss');
    expect(compiled).toMatch(/\.sa-hud-terminal-panel \{[^}]*background: var\(--sa-terminal-bg, #000\);/);
  });

  it('the shared mixin covers every rule the hand-written Slate & Amber skin has (so a rule added there is noticed here)', () => {
    const slate = selectors(css('slateAmber.theme.scss'), 'slate-amber');
    const all = selectors(css('level-9.theme.scss'), 'level-9');
    // the game-colour rules are for light themes only (Slate & Amber is dark and keeps the colours the game sends): 16 colours, two selectors each
    const ansi = all.filter((rule) => rule.includes('data-ansi'));
    expect(ansi).toHaveLength(32);
    expect(all.filter((rule) => !rule.includes('data-ansi'))).toEqual(slate);
  });
});

describe('the custom theme skin', () => {
  const allPalettes = getAllPalettes();

  it('custom.theme.scss compiles, sets no variable, gates every rule behind the single value custom, and has every rule of the generated skins', () => {
    const compiled = css('custom.theme.scss');
    // rules may read variables (var(--sa-...)) but the static file never declares one
    expect(compiled).not.toMatch(/--sa-[a-z0-9-]+\s*:/);
    const rules = selectors(compiled, 'custom');
    expect(rules.length).toBeGreaterThan(5);
    for (const rule of rules) expect(rule.startsWith(':root[data-hud-theme=ID]')).toBe(true);
    expect(new Set(compiled.match(/data-hud-theme=[\w-]+/g) ?? [])).toEqual(new Set(['data-hud-theme=custom']));
    // the generated skins also hold the bare :root block of variables; a custom theme writes those at run time instead
    const generatedRules = selectors(css('level-9.theme.scss'), 'level-9').filter((rule) => rule !== ':root[data-hud-theme=ID]');
    expect(rules).toEqual(generatedRules);
    expect(rules.filter((rule) => rule.includes('data-ansi'))).toHaveLength(32);
  });

  // The run-time variables are written by customThemeSkin.ts, the generated ones by scripts/generate-theme-skins.mjs: one palette must give
  // the same variable declarations either way, or a custom theme would look different from the built-in theme it copies.
  it.each(Object.keys(allPalettes))('writes at run time the same variables the generator writes for %s', (id) => {
    const declarations = (text: string) => {
      const block = text.slice(text.indexOf('{') + 1, text.indexOf('}'));
      return block
        .split(';')
        .map((d) => d.trim())
        .filter((d) => /^(--sa-|color-scheme)/.test(d))
        .sort();
    };
    const generated = declarations(css(id + '.theme.scss'));
    const runtime = declarations(customThemeCss(allPalettes[id as keyof typeof allPalettes]));
    expect(generated.length).toBeGreaterThan(30);
    expect(runtime).toEqual(generated);
  });
});
