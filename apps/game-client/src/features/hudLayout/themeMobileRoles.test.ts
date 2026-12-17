import rolesJson from './themeMobileRoles.json';
import { getTokenValue } from './themeEditorModel';
import { MOBILE_ROLE_NAMES, MOBILE_TRANSLUCENT_NAMES, mobileRoleKey, paletteToMobileRoles } from './themeMobileRoles';
import { getPalette, PALETTE_THEME_IDS, type ThemePalette } from './themePalettes';

const clone = (id: string): ThemePalette => JSON.parse(JSON.stringify(getPalette(id)));

describe('themeMobileRoles.json', () => {
  it('names only palette keys that exist in every palette (an unknown token fails here, E19)', () => {
    for (const id of PALETTE_THEME_IDS) {
      const palette = getPalette(id);
      for (const name of MOBILE_ROLE_NAMES) expect([id, name, getTokenValue(palette, mobileRoleKey(name)) !== '']).toEqual([id, name, true]);
      for (const name of MOBILE_TRANSLUCENT_NAMES) expect([id, name, getTokenValue(palette, rolesJson.translucent[name].token) !== '']).toEqual([id, name, true]);
    }
  });

  it('keeps the translucent alphas between 0 and 1 and reads only rgb tokens for them', () => {
    for (const name of MOBILE_TRANSLUCENT_NAMES) {
      const { token, alpha } = rolesJson.translucent[name];
      expect(token).toMatch(/^ui\.[a-z]+-rgb$/);
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});

describe('paletteToMobileRoles', () => {
  it('gives every role a colour for all ten built-in palettes', () => {
    for (const id of PALETTE_THEME_IDS) {
      const roles = paletteToMobileRoles(getPalette(id));
      expect(Object.keys(roles.colors)).toEqual([...MOBILE_ROLE_NAMES]);
      for (const value of Object.values(roles.colors)) expect(value).toMatch(/^#[0-9a-f]{6}$|^rgba\(/i);
      for (const value of Object.values(roles.translucent)) expect(value).toMatch(/^rgba\(\d+, \d+, \d+, [\d.]+\)$/);
    }
  });

  it('reads the phone roles the phone app reads: page is bg, tab bar and header are surface1, card is surface2, scrim is shade at 0.6', () => {
    const p = getPalette('powder-punch');
    const roles = paletteToMobileRoles(p);
    expect(roles.colors.page).toBe(p.ui.bg);
    expect(roles.colors.tabBar).toBe(p.ui.surface1);
    expect(roles.colors.header).toBe(p.ui.surface1);
    expect(roles.colors.card).toBe(p.ui.surface2);
    expect(roles.colors.accent).toBe(p.ui.accent);
    expect(roles.colors.terminalBackground).toBe(p.terminal.background);
    expect(roles.colors.hudPanel).toBe(p.hud.panelBg);
    const [r, g, b] = p.ui['shade-rgb'].split(' ');
    expect(roles.translucent.scrim).toBe(`rgba(${r}, ${g}, ${b}, 0.6)`);
  });

  it('sets the status bar icons light on a dark theme and dark on a light one', () => {
    expect(paletteToMobileRoles(getPalette('dungeon-keep'))).toMatchObject({ statusBar: 'light', scheme: 'dark' });
    expect(paletteToMobileRoles(getPalette('level-9'))).toMatchObject({ statusBar: 'dark', scheme: 'light' });
  });

  it('follows an edit: a changed accent changes the accent role and the soft accent fill', () => {
    const p = clone('level-9');
    p.ui.accent = '#aa3366';
    p.ui['accent-rgb'] = '170 51 102';
    const roles = paletteToMobileRoles(p);
    expect(roles.colors.accent).toBe('#aa3366');
    expect(roles.translucent.accentFill).toBe('rgba(170, 51, 102, 0.16)');
  });

  it('throws, naming the role and the key, when the palette lacks the key a role reads', () => {
    const p = clone('level-9');
    delete (p.ui as Record<string, string>).warn;
    expect(() => paletteToMobileRoles(p)).toThrow(/phone role "warn" reads ui\.warn/);
    const q = clone('level-9');
    delete (q.ui as Record<string, string>)['shade-rgb'];
    expect(() => paletteToMobileRoles(q)).toThrow(/phone fill "scrim" reads ui\.shade-rgb/);
  });
});
