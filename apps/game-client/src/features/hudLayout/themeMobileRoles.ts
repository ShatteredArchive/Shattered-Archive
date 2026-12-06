import rolesJson from './themeMobileRoles.json';
import { getTokenValue } from './themeEditorModel';
import type { ThemePalette } from './themePalettes';

/** The colour roles of a phone screen, in the order themeMobileRoles.json lists them. */
export const MOBILE_ROLE_NAMES = Object.keys(rolesJson.roles) as Array<keyof typeof rolesJson.roles>;
export type MobileRoleName = keyof typeof rolesJson.roles;
export const MOBILE_TRANSLUCENT_NAMES = Object.keys(rolesJson.translucent) as Array<keyof typeof rolesJson.translucent>;
export type MobileTranslucentName = keyof typeof rolesJson.translucent;

/** What the phone draws a palette with: every role as a colour, the three translucent fills, and the status bar icon style. */
export interface MobileRoles {
  colors: Record<MobileRoleName, string>;
  translucent: Record<MobileTranslucentName, string>;
  /** Light icons on a dark theme, dark icons on a light one (what the phone's statusBarStyleFor does). */
  statusBar: 'light' | 'dark';
  scheme: 'light' | 'dark';
}

/** The palette key a role reads (`ui.accent`). */
export function mobileRoleKey(name: MobileRoleName): string {
  return rolesJson.roles[name];
}

function rgba(triplet: string, alpha: number): string {
  const [r, g, b] = triplet.split(' ');
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * The one mapping from a palette to the phone app's colour roles. Throws for a role whose key the palette does not have (a table entry that
 * names an unknown token fails the tests, E19, PORT-04) so a typo can never draw a blank.
 */
export function paletteToMobileRoles(palette: ThemePalette): MobileRoles {
  const colors = {} as Record<MobileRoleName, string>;
  for (const name of MOBILE_ROLE_NAMES) {
    const value = getTokenValue(palette, mobileRoleKey(name));
    if (!value) throw new Error(`phone role "${name}" reads ${mobileRoleKey(name)}, which the palette does not have`);
    colors[name] = value;
  }
  const translucent = {} as Record<MobileTranslucentName, string>;
  for (const name of MOBILE_TRANSLUCENT_NAMES) {
    const { token, alpha } = rolesJson.translucent[name];
    const triplet = getTokenValue(palette, token);
    if (!triplet) throw new Error(`phone fill "${name}" reads ${token}, which the palette does not have`);
    translucent[name] = rgba(triplet, alpha);
  }
  const scheme = palette.ui.scheme === 'light' ? 'light' : 'dark';
  return { colors, translucent, statusBar: scheme === 'dark' ? 'light' : 'dark', scheme };
}
