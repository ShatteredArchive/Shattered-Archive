import {
  CUSTOM_THEMES_BROKEN_KEY,
  CUSTOM_THEMES_CHANGED_EVENT,
  CUSTOM_THEMES_KEY,
  getCustomTheme,
  hasCustomTheme,
  isCustomThemesLoaded,
  listCustomThemes,
  removeCustomTheme,
  resetCustomThemeStoreForTests,
  subscribeCustomThemes,
  upsertCustomTheme,
} from './customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, makeCustomThemeId, type CustomTheme } from './customThemeTypes';
import { getPalette } from './themePalettes';

const ID_A = 'custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c';

function theme(over: Partial<CustomTheme> = {}): CustomTheme {
  const palette = JSON.parse(JSON.stringify(getPalette('sky-high')));
  return { id: ID_A, name: 'Mine', palette, updatedAt: 1, ...over };
}

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

describe('customThemeStore reading', () => {
  it('reads as empty and loaded when nothing is stored, and does not write a broken copy', () => {
    expect(listCustomThemes()).toEqual([]);
    expect(isCustomThemesLoaded()).toBe(true);
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBeNull();
  });

  it('reads valid stored themes', () => {
    window.localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify([theme()]));
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Mine']);
    expect(getCustomTheme(ID_A)?.palette.ui.bg).toBe(getPalette('sky-high').ui.bg);
    expect(hasCustomTheme(ID_A)).toBe(true);
    expect(hasCustomTheme('custom-00000000-0000-4000-8000-000000000000')).toBe(false);
    expect(hasCustomTheme('default')).toBe(false);
  });

  it('reads a corrupt value as an empty list and keeps its text under the .broken key (E15)', () => {
    window.localStorage.setItem(CUSTOM_THEMES_KEY, '{not json');
    expect(listCustomThemes()).toEqual([]);
    expect(isCustomThemesLoaded()).toBe(true);
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBe('{not json');
    // the value itself is not rewritten by a read
    expect(window.localStorage.getItem(CUSTOM_THEMES_KEY)).toBe('{not json');
  });

  it('does not overwrite a broken copy that is already kept', () => {
    window.localStorage.setItem(CUSTOM_THEMES_BROKEN_KEY, 'first');
    window.localStorage.setItem(CUSTOM_THEMES_KEY, '[nope');
    listCustomThemes();
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBe('first');
  });

  it('reads a value that is not a list, and one over the size cap, as empty and keeps the text', () => {
    window.localStorage.setItem(CUSTOM_THEMES_KEY, '{"a":1}');
    expect(listCustomThemes()).toEqual([]);
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBe('{"a":1}');

    window.localStorage.clear();
    resetCustomThemeStoreForTests();
    const huge = JSON.stringify([theme()]) + ' '.repeat(300 * 1024);
    window.localStorage.setItem(CUSTOM_THEMES_KEY, huge);
    expect(listCustomThemes()).toEqual([]);
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBe(huge);
  });

  it('keeps the valid entries of a list that holds a bad one and a duplicate, and keeps the raw text', () => {
    const bad = theme({ id: makeCustomThemeId() });
    bad.palette.ui.accent = 'nope';
    const raw = JSON.stringify([theme(), bad, theme({ name: 'Duplicate id' })]);
    window.localStorage.setItem(CUSTOM_THEMES_KEY, raw);
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Mine']);
    expect(window.localStorage.getItem(CUSTOM_THEMES_BROKEN_KEY)).toBe(raw);
  });

  it('reads at most 30 themes of a longer list', () => {
    const many = Array.from({ length: CUSTOM_THEME_MAX_COUNT + 3 }, (_, i) => theme({ id: makeCustomThemeId(), name: `T${i}` }));
    window.localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(many));
    expect(listCustomThemes()).toHaveLength(CUSTOM_THEME_MAX_COUNT);
  });

  it('stays not loaded when the storage cannot be read, and refuses a save and a delete until a read has worked (PORT-02)', () => {
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(listCustomThemes()).toEqual([]);
      expect(isCustomThemesLoaded()).toBe(false);
      expect(upsertCustomTheme(theme())).toEqual({ ok: false, reason: 'not-loaded' });
      expect(removeCustomTheme(ID_A)).toEqual({ ok: false, reason: 'not-loaded' });
    } finally {
      spy.mockRestore();
    }
    // once the storage works the same store loads and accepts a save
    expect(isCustomThemesLoaded()).toBe(true);
    expect(upsertCustomTheme(theme()).ok).toBe(true);
  });
});

describe('customThemeStore with storage that is not there', () => {
  it('reads as empty and not loaded, and refuses a save, when window.localStorage itself throws (blocked storage)', () => {
    const spy = jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    try {
      expect(listCustomThemes()).toEqual([]);
      expect(isCustomThemesLoaded()).toBe(false);
      expect(upsertCustomTheme(theme())).toEqual({ ok: false, reason: 'not-loaded' });
    } finally {
      spy.mockRestore();
    }
  });

  it('reports write-failed, and keeps the list, when the storage has been read once and then becomes unreachable', () => {
    expect(upsertCustomTheme(theme()).ok).toBe(true);
    const spy = jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    try {
      expect(upsertCustomTheme(theme({ name: 'Changed' }))).toEqual({ ok: false, reason: 'write-failed' });
      expect(removeCustomTheme(ID_A)).toEqual({ ok: false, reason: 'write-failed' });
    } finally {
      spy.mockRestore();
    }
    expect(getCustomTheme(ID_A)?.name).toBe('Mine');
  });
});

describe('customThemeStore saving', () => {
  it('adds a theme, stamps updatedAt, announces the change and keeps it after a fresh read', () => {
    let announced = 0;
    const off = subscribeCustomThemes(() => (announced += 1));
    const result = upsertCustomTheme(theme({ updatedAt: 5 }), { now: 12345 });
    off();
    expect(result.ok).toBe(true);
    expect(announced).toBe(1);
    expect(getCustomTheme(ID_A)?.updatedAt).toBe(12345);
    resetCustomThemeStoreForTests();
    expect(listCustomThemes().map((t) => [t.id, t.updatedAt])).toEqual([[ID_A, 12345]]);
  });

  it('keeps the incoming updatedAt when asked (sync and import carry the time of their copy)', () => {
    upsertCustomTheme(theme({ updatedAt: 777 }), { keepUpdatedAt: true });
    expect(getCustomTheme(ID_A)?.updatedAt).toBe(777);
  });

  it('replaces a theme with the same id instead of adding a second', () => {
    upsertCustomTheme(theme({ name: 'First' }));
    upsertCustomTheme(theme({ name: 'Second' }));
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Second']);
  });

  it('cleans the name and refuses a theme with a bad palette or an empty name, saving nothing', () => {
    expect(upsertCustomTheme(theme({ name: '  Spaced   out  ' })).ok).toBe(true);
    expect(getCustomTheme(ID_A)?.name).toBe('Spaced out');
    const bad = theme({ id: makeCustomThemeId() });
    bad.palette.ui.bg = 'blue';
    const refused = upsertCustomTheme(bad);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.reason).toBe('bad-theme');
      expect(refused.message).toMatch(/ui\.bg/);
    }
    expect(upsertCustomTheme(theme({ id: makeCustomThemeId(), name: '   ' })).ok).toBe(false);
    expect(listCustomThemes()).toHaveLength(1);
  });

  it('refuses a 31st theme but still lets an existing one be edited', () => {
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) expect(upsertCustomTheme(theme({ id: makeCustomThemeId(), name: `T${i}` })).ok).toBe(true);
    const refused = upsertCustomTheme(theme({ id: makeCustomThemeId() }));
    expect(refused).toEqual({ ok: false, reason: 'too-many' });
    const first = listCustomThemes()[0];
    expect(upsertCustomTheme({ ...first, name: 'Edited' }).ok).toBe(true);
    expect(listCustomThemes()).toHaveLength(CUSTOM_THEME_MAX_COUNT);
  });

  it('reports a failing write and keeps the list as it was', () => {
    upsertCustomTheme(theme());
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(upsertCustomTheme(theme({ name: 'Changed' }))).toEqual({ ok: false, reason: 'write-failed' });
      expect(removeCustomTheme(ID_A)).toEqual({ ok: false, reason: 'write-failed' });
    } finally {
      spy.mockRestore();
    }
    expect(getCustomTheme(ID_A)?.name).toBe('Mine');
  });
});

describe('customThemeStore removing and subscribing', () => {
  it('removes a theme, announces it, and says not-found for an unknown id', () => {
    upsertCustomTheme(theme());
    let announced = 0;
    const off = subscribeCustomThemes(() => (announced += 1));
    expect(removeCustomTheme(ID_A)).toEqual({ ok: true });
    expect(removeCustomTheme(ID_A)).toEqual({ ok: false, reason: 'not-found' });
    off();
    expect(announced).toBe(1);
    expect(listCustomThemes()).toEqual([]);
  });

  it('keeps several subscribers at once and stops one when it unsubscribes', () => {
    const a = jest.fn();
    const b = jest.fn();
    const offA = subscribeCustomThemes(a);
    const offB = subscribeCustomThemes(b);
    upsertCustomTheme(theme());
    offA();
    upsertCustomTheme(theme({ name: 'Again' }));
    offB();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('announces with the shared event name', () => {
    expect(CUSTOM_THEMES_CHANGED_EVENT).toBe('shatteredarchive:custom-themes-changed');
  });
});
