import fs from 'node:fs';
import path from 'node:path';
import { ansiToHtml } from '@shatteredarchive/utils-client/ansi-to-html';
import ansiLight from './themeAnsiLight.json';
import { customThemeCss, customThemeVariables } from './customThemeSkin';
import { contrastRatio } from './themeContrast';
import { getAllPalettes, getPalette, PALETTE_THEME_IDS } from './themePalettes';

const SGR = [30, 31, 32, 33, 34, 35, 36, 37, 90, 91, 92, 93, 94, 95, 96, 97];
const LIGHT_IDS = PALETTE_THEME_IDS.filter((id) => getPalette(id).ui.scheme === 'light');
const skinsDir = path.join(__dirname, '..', '..', 'styles', 'hud', 'themes');

function saturation(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

describe('themeAnsiLight (game colours on a light theme, E24)', () => {
  it('lists the 16 colours ansi-to-html really writes, in ANSI order', () => {
    expect(ansiLight.colors).toHaveLength(16);
    ansiLight.colors.forEach((c, i) => {
      const html = ansiToHtml(`\u001b[${SGR[i]}mx`);
      expect([i, html.toLowerCase()]).toEqual([i, expect.stringContaining(`color:${c.from}`)]);
    });
  });

  it('there are five light palettes to hold the table to', () => {
    expect(LIGHT_IDS).toHaveLength(5);
  });

  it.each(LIGHT_IDS)('every colour reaches 4.5 on every surface the chat and the opponent label sit on in %s', (id) => {
    const p = getPalette(id);
    const surfaces = [p.ui.bg, p.ui.surface1, p.ui.surface2, p.ui.surface3, p.hud.panelBg, p.hud.shellBg];
    const short: string[] = [];
    ansiLight.colors.forEach((c, i) => {
      for (const s of surfaces) {
        const r = contrastRatio(c.light, s);
        if (r < 4.5) short.push(`colour ${i} (${c.light}) on ${s} is ${r.toFixed(2)}`);
      }
    });
    expect(short).toEqual([]);
  });

  it('keeps each hue (lightness only changes), so red stays red; the near-greys have no hue to keep', () => {
    ansiLight.colors.forEach((c, i) => {
      if (c.from === c.light || saturation(c.from) < 0.1) return;
      const diff = Math.abs(hue(c.from) - hue(c.light));
      expect([i, Math.min(diff, 360 - diff) <= 6]).toEqual([i, true]);
    });
  });

  it('the generated skin of every light theme sets --sa-ansi-0 to 15 to the table, and no dark theme sets any', () => {
    for (const id of Object.keys(getAllPalettes())) {
      const text = fs.readFileSync(path.join(skinsDir, `${id}.theme.scss`), 'utf8');
      const isLight = getPalette(id as (typeof PALETTE_THEME_IDS)[number]).ui.scheme === 'light';
      if (isLight) ansiLight.colors.forEach((c, i) => expect(text).toContain(`--sa-ansi-${i}: ${c.light};`));
      else expect(text).not.toContain('--sa-ansi-');
    }
  });

  it('a custom theme sets the variables only when its scheme is light', () => {
    const light = JSON.parse(JSON.stringify(getPalette('level-9')));
    const dark = JSON.parse(JSON.stringify(getPalette('dungeon-keep')));
    const names = (p: typeof light) => customThemeVariables(p).map(([n]) => n).filter((n) => n.startsWith('--sa-ansi-'));
    expect(names(light)).toEqual(ansiLight.colors.map((_, i) => `--sa-ansi-${i}`));
    expect(names(dark)).toEqual([]);
    expect(customThemeCss(light)).toContain(`--sa-ansi-1: ${ansiLight.colors[1].light};`);
    expect(customThemeCss(dark)).not.toContain('--sa-ansi-');
  });

  it('the shared skin rules match every colour the game sends, only at the start of the style or after a semicolon, and fall back to it', () => {
    const scss = fs.readFileSync(path.join(skinsDir, '_hudSkin.scss'), 'utf8');
    for (const c of ansiLight.colors) expect(scss).toContain(`'${c.from}'`);
    expect(scss).toContain("[data-ansi='themed'] span[style^='color:#{$from}' i],");
    expect(scss).toContain("[data-ansi='themed'] span[style*=';color:#{$from}' i] {");
    expect(scss).toContain('color: var(--sa-ansi-#{$i}, #{$from}) !important;');
  });

  it('the three places that show game-coloured text carry the marker the rules look for', () => {
    const src = path.join(__dirname, '..', '..', 'components');
    for (const file of ['ChatPane.tsx', 'hud/CompactVitalsRow.tsx', 'RightSidebar.tsx']) {
      const text = fs.readFileSync(path.join(src, file), 'utf8');
      expect([file, /data-ansi="themed" dangerouslySetInnerHTML/.test(text)]).toEqual([file, true]);
    }
  });
});
