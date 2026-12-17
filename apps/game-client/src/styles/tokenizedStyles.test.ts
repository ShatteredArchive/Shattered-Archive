/**
 * @jest-environment node
 */
import fs from 'fs';
import path from 'path';
import { compile } from 'sass-embedded';
import { UI_TOKEN_NAMES } from '../features/hudLayout/themeTokens';

// jsdom does not load a CSS module's stylesheet, so a component test cannot show that a stylesheet reads a token. This compiles the real
// stylesheets with Sass and checks what the browser would receive: every --sa-ui reference is a known token and carries its old colour as a
// fallback (so a page with no theme looks as before). The live check against the running client covers the cascade itself.
const stylesDir = __dirname;

function stylesheets(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'themes' ? [] : stylesheets(full);
    return entry.name.endsWith('.scss') && !entry.name.startsWith('_') ? [full] : [];
  });
}

const files = stylesheets(stylesDir);
const uiRefs = (css: string) => Array.from(css.matchAll(/var\(--sa-ui-([\w-]+)(\s*,)?/g)).map((m) => ({ name: m[1], hasFallback: Boolean(m[2]) }));

describe('tokenised stylesheets', () => {
  it('finds the stylesheets (so the checks below are not empty)', () => {
    expect(files.length).toBeGreaterThan(30);
  });

  it.each(files.map((f) => [path.relative(stylesDir, f).replace(/\\/g, '/'), f]))(
    '%s compiles, and every --sa-ui reference is a known token with a fallback',
    (_name, file) => {
      const css = compile(file).css;
      const refs = uiRefs(css);
      expect(refs.filter((r) => !UI_TOKEN_NAMES.includes(r.name)).map((r) => r.name)).toEqual([]);
      expect(refs.filter((r) => !r.hasFallback).map((r) => r.name)).toEqual([]);
    },
  );

  it.each(['LayoutShell', 'CommandInput', 'ChatPane', 'BottomPane', 'CompassBlock', 'MainMenuBar', 'EquipmentHotbar', 'Terminal'])(
    '%s (an always-visible surface, Group A) reads tokens',
    (name) => {
      expect(uiRefs(compile(path.join(stylesDir, name + '.module.scss')).css).length).toBeGreaterThan(5);
    },
  );

  // The world map window is a dark island: its picture must equal the renderer's label halo and every overlay is drawn over that dark
  // picture (plan amendment A15), so its color-scheme stays dark in every theme. Nothing else may pin a scheme (edge case TH-02).
  const DARK_ISLANDS = ['WorldMapWindow.module.scss', 'RouteWindow.module.scss']; // the route window is the map window's own dark chrome in a window of its own

  it('every color-scheme in the stylesheets reads the theme scheme token, except the dark-island map and route windows (TH-02)', () => {
    const pinned: string[] = [];
    for (const file of files) {
      const name = path.basename(file);
      const css = compile(file).css;
      for (const m of css.matchAll(/color-scheme:\s*([^;}\n]+)/g)) {
        if (!/^var\(--sa-ui-scheme,\s*(dark|light)\)$/.test(m[1].trim()) && !DARK_ISLANDS.includes(name)) pinned.push(`${name}: ${m[1].trim()}`);
      }
    }
    expect(pinned).toEqual([]);
  });

  it('the dark-island exemption is real: the map window does pin color-scheme: dark', () => {
    const css = compile(path.join(stylesDir, 'WorldMapWindow.module.scss')).css;
    expect(css).toMatch(/color-scheme:\s*dark/);
    expect(css).not.toContain('--sa-ui-scheme');
  });

  it("the Default shell's terminal surround follows the active theme's terminal colour and falls back to black", () => {
    const css = compile(path.join(stylesDir, 'LayoutShell.module.scss')).css;
    expect(css).toMatch(/\.playArea\s*\{[^}]*background: var\(--sa-terminal-bg, #000\)/);
  });
});
