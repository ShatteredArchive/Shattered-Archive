import { HUD_THEME_CHANGED_EVENT, HUD_THEME_IDS, getHudThemeId, setHudThemeId } from './hudThemeStore';
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { removeCustomTheme, resetCustomThemeStoreForTests, upsertCustomTheme } from './customThemeStore';
import { makeCustomThemeId } from './customThemeTypes';
import { getPalette } from './themePalettes';

const KEY = 'shatteredArchive.hudTheme.id.v1';

describe('hudThemeStore', () => {
  beforeEach(() => window.localStorage.removeItem(KEY));

  it('reads as default, and does not throw, when the browser will not let the client read its storage', () => {
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(getHudThemeId()).toBe('default');
    } finally {
      spy.mockRestore();
    }
  });

  it('defaults to default when nothing is stored', () => {
    expect(getHudThemeId()).toBe('default');
  });

  it('round-trips slate-amber', () => {
    setHudThemeId('slate-amber');
    expect(getHudThemeId()).toBe('slate-amber');
  });

  it('round-trips every id in HUD_THEME_IDS, each stored as its own text (E1)', () => {
    for (const id of HUD_THEME_IDS) {
      setHudThemeId(id);
      expect(window.localStorage.getItem(KEY)).toBe(id);
      expect(getHudThemeId()).toBe(id);
    }
  });

  it('ignores a corrupt stored value and falls back to default', () => {
    window.localStorage.setItem(KEY, 'not-a-real-theme');
    expect(getHudThemeId()).toBe('default');
  });

  it('falls back to default for an id of a theme that does not exist (a plausible future name) and for a wrong-case id', () => {
    window.localStorage.setItem(KEY, 'midnight-library');
    expect(getHudThemeId()).toBe('default');
    window.localStorage.setItem(KEY, 'Level-9');
    expect(getHudThemeId()).toBe('default');
    window.localStorage.setItem(KEY, 'Slate-Amber');
    expect(getHudThemeId()).toBe('default');
  });

  it('lists default first, so the fallback is always the first id', () => {
    expect(HUD_THEME_IDS[0]).toBe('default');
  });

  it('announces a change with the new id', () => {
    const seen: string[] = [];
    const off = ListenEvent<{ id: string }>(HUD_THEME_CHANGED_EVENT, (p) => seen.push(p.id));
    setHudThemeId('slate-amber');
    off();
    setHudThemeId('default');
    expect(seen).toEqual(['slate-amber']);
  });
});

describe('hudThemeStore with custom themes', () => {
  const custom = () => ({ id: makeCustomThemeId(), name: 'Mine', palette: JSON.parse(JSON.stringify(getPalette('sky-high'))), updatedAt: 1 });
  beforeEach(() => {
    window.localStorage.clear();
    resetCustomThemeStoreForTests();
  });

  it('round-trips the id of a custom theme that exists, stored as its own text', () => {
    const mine = custom();
    upsertCustomTheme(mine);
    setHudThemeId(mine.id);
    expect(window.localStorage.getItem(KEY)).toBe(mine.id);
    expect(getHudThemeId()).toBe(mine.id);
  });

  it('reads a stored custom id whose theme was deleted as default (E1, E16)', () => {
    const mine = custom();
    upsertCustomTheme(mine);
    setHudThemeId(mine.id);
    removeCustomTheme(mine.id);
    expect(getHudThemeId()).toBe('default');
  });

  it('refuses to store a custom id that has no theme, and an id that is not a theme at all, leaving the stored choice as it was', () => {
    setHudThemeId('slate-amber');
    setHudThemeId('custom-00000000-0000-4000-8000-000000000000');
    setHudThemeId('nonsense' as never);
    expect(getHudThemeId()).toBe('slate-amber');
  });

  it('announces a custom selection like a built-in one', () => {
    const mine = custom();
    upsertCustomTheme(mine);
    const seen: string[] = [];
    const off = ListenEvent<{ id: string }>(HUD_THEME_CHANGED_EVENT, (p) => seen.push(p.id));
    setHudThemeId(mine.id);
    off();
    expect(seen).toEqual([mine.id]);
  });
});
