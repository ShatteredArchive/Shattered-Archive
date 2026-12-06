import { removeCustomTheme, resetCustomThemeStoreForTests, upsertCustomTheme } from './customThemeStore';
import type { CustomTheme } from './customThemeTypes';
import { HUD_THEME_IDS } from './hudThemeStore';
import { activeThemeGroup, builtInThemeGroup, groupThemeChoices, listThemeChoices, THEME_GROUP_LABELS } from './themeGroups';
import { getPalette, PALETTE_THEME_IDS } from './themePalettes';

const ID_A = 'custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c';

function custom(scheme: 'light' | 'dark', over: Partial<CustomTheme> = {}): CustomTheme {
  const palette = JSON.parse(JSON.stringify(getPalette(scheme === 'light' ? 'level-9' : 'dungeon-keep')));
  return { id: ID_A, name: 'Mine', palette, updatedAt: 1, ...over };
}

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

describe('which list a theme belongs to', () => {
  it('puts each palette theme in the list its own scheme names, and Default and Slate & Amber in the dark list', () => {
    for (const id of PALETTE_THEME_IDS) expect(builtInThemeGroup(id)).toBe(getPalette(id).ui.scheme);
    expect(builtInThemeGroup('default')).toBe('dark');
    expect(builtInThemeGroup('slate-amber')).toBe('dark');
  });

  it('matches the owner list: Level 9, Level 1, Overworld... as read from the palettes (light ones are light, the rest dark)', () => {
    const light = PALETTE_THEME_IDS.filter((id) => builtInThemeGroup(id) === 'light');
    const dark = PALETTE_THEME_IDS.filter((id) => builtInThemeGroup(id) === 'dark');
    expect(light.length + dark.length).toBe(PALETTE_THEME_IDS.length);
    expect(light).toContain('level-9');
    expect(light).toContain('sky-high');
    expect(dark).toContain('dungeon-keep');
  });
});

describe('listThemeChoices and groupThemeChoices', () => {
  it('lists every built-in theme once in registry order, then custom themes, each with its list', () => {
    upsertCustomTheme(custom('light', { name: 'Pale' }));
    const choices = listThemeChoices();
    expect(choices.slice(0, HUD_THEME_IDS.length).map((c) => c.id)).toEqual([...HUD_THEME_IDS]);
    expect(choices.slice(0, HUD_THEME_IDS.length).every((c) => !c.custom)).toBe(true);
    const mine = choices[choices.length - 1];
    expect(mine).toMatchObject({ id: ID_A, label: 'Pale', group: 'light', custom: true });
  });

  it('puts a custom theme in the list of its own scheme and keeps order inside each list', () => {
    upsertCustomTheme(custom('dark', { name: 'Night' }));
    const groups = groupThemeChoices(listThemeChoices());
    expect(groups.dark[groups.dark.length - 1].label).toBe('Night');
    expect(groups.light.some((c) => c.id === ID_A)).toBe(false);
    expect(groups.light.length + groups.dark.length).toBe(HUD_THEME_IDS.length + 1);
    expect(groups.dark[0].id).toBe('default');
  });

  it('forgets a custom theme once it is removed', () => {
    upsertCustomTheme(custom('light'));
    removeCustomTheme(ID_A);
    expect(listThemeChoices().some((c) => c.id === ID_A)).toBe(false);
  });
});

describe('activeThemeGroup', () => {
  it('names the list holding the theme in use, and null for a theme that is in neither', () => {
    const choices = listThemeChoices();
    expect(activeThemeGroup(choices, 'default')).toBe('dark');
    expect(activeThemeGroup(choices, 'level-9')).toBe('light');
    expect(activeThemeGroup(choices, ID_A)).toBeNull();
  });

  it('has the two list names the owner asked for', () => {
    expect(THEME_GROUP_LABELS).toEqual({ light: 'Light themes', dark: 'Dark themes' });
  });
});
