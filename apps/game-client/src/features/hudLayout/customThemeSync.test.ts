import { loadThemesFromCloud, prepareThemesForSave } from './customThemeSync';
import { getCustomTheme, isCustomThemesLoaded, listCustomThemes, resetCustomThemeStoreForTests, upsertCustomTheme } from './customThemeStore';
import { CUSTOM_THEME_MAX_COUNT, makeCustomThemeId, type CustomTheme } from './customThemeTypes';
import { getPalette } from './themePalettes';

function theme(name: string, updatedAt: number, id: string = makeCustomThemeId()): CustomTheme {
  return { id: id as CustomTheme['id'], name, updatedAt, palette: { ...JSON.parse(JSON.stringify(getPalette('sky-high'))), label: name } };
}

beforeEach(() => {
  window.localStorage.clear();
  resetCustomThemeStoreForTests();
});

function withUnreadableStorage<T>(run: () => T): T {
  const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  try {
    return run();
  } finally {
    spy.mockRestore();
  }
}

describe('prepareThemesForSave (Account Save)', () => {
  it('skips the themes when this browser would not let the client read them, and changes nothing', () => {
    const plan = withUnreadableStorage(() => prepareThemesForSave([theme('Cloud', 5)]));
    expect(plan).toEqual({ kind: 'skip' });
  });

  it('uploads the union of the cloud copy and this device and keeps the cloud theme on this device', () => {
    const mine = theme('Mine', 10);
    upsertCustomTheme(mine, { keepUpdatedAt: true });
    const cloud = theme('Cloud', 5);

    const plan = prepareThemesForSave([cloud]);

    expect(plan.kind).toBe('ready');
    if (plan.kind !== 'ready') return;
    expect(plan.themes.map((t) => t.name).sort()).toEqual(['Cloud', 'Mine']);
    expect(getCustomTheme(cloud.id)?.name).toBe('Cloud');
  });

  it('uploads this device alone when the cloud holds nothing, or an answer that is not a list', () => {
    upsertCustomTheme(theme('Mine', 10), { keepUpdatedAt: true });
    for (const cloud of [[], null, { not: 'a list' }]) {
      const plan = prepareThemesForSave(cloud);
      expect(plan.kind).toBe('ready');
      if (plan.kind === 'ready') expect(plan.themes.map((t) => t.name)).toEqual(['Mine']);
    }
  });

  it('stops before any upload when the cloud holds a theme this client cannot read, and changes nothing here', () => {
    upsertCustomTheme(theme('Mine', 10), { keepUpdatedAt: true });
    const plan = prepareThemesForSave([theme('Good', 5), { id: 'custom-not-a-uuid', name: 'Odd' }]);

    expect(plan.kind).toBe('stop');
    if (plan.kind === 'stop') expect(plan.message).toMatch(/1 theme\(s\) in the cloud cannot be read.*Nothing was changed in the cloud/);
    expect(listCustomThemes().map((t) => t.name)).toEqual(['Mine']);
  });

  it('stops when the union would pass the limit of 30, and changes nothing here', () => {
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) upsertCustomTheme(theme(`Local ${i}`, i + 1), { keepUpdatedAt: true });
    const plan = prepareThemesForSave([theme('One too many', 99)]);

    expect(plan.kind).toBe('stop');
    if (plan.kind === 'stop') expect(plan.message).toMatch(/limit of 30.*Nothing was changed in the cloud/);
    expect(listCustomThemes()).toHaveLength(CUSTOM_THEME_MAX_COUNT);
  });

  it('stops and names the reason when a cloud theme cannot be stored on this device', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      const plan = prepareThemesForSave([theme('Cloud', 5)]);
      expect(plan.kind).toBe('stop');
      if (plan.kind === 'stop') expect(plan.message).toMatch(/could not be stored on this device \(write-failed\)/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('loadThemesFromCloud (Account Load)', () => {
  it('says why nothing happened when the saved themes cannot be read', () => {
    const result = withUnreadableStorage(() => loadThemesFromCloud([theme('Cloud', 5)]));
    expect(result.changed).toBe(false);
    expect(result.text).toMatch(/would not let the client read its saved themes/);
  });

  it('adds a new cloud theme and replaces an older local copy with a newer cloud one, and reports both counts', () => {
    const shared = theme('Old name', 1);
    upsertCustomTheme(shared, { keepUpdatedAt: true });

    const result = loadThemesFromCloud([{ ...shared, name: 'New name', updatedAt: 50 }, theme('Fresh', 7)]);

    expect(result).toEqual({ text: 'Custom themes: 1 added, 1 updated.', changed: true });
    expect(getCustomTheme(shared.id)?.name).toBe('New name');
    expect(listCustomThemes()).toHaveLength(2);
  });

  it('has nothing to say and changes nothing when the cloud is empty or identical', () => {
    const mine = theme('Mine', 10);
    upsertCustomTheme(mine, { keepUpdatedAt: true });
    expect(loadThemesFromCloud([])).toEqual({ text: '', changed: false });
    expect(loadThemesFromCloud([mine])).toEqual({ text: '', changed: false });
    expect(listCustomThemes()).toHaveLength(1);
  });

  it('keeps the local copy when the cloud copy is older', () => {
    const mine = theme('Mine', 100);
    upsertCustomTheme(mine, { keepUpdatedAt: true });
    const result = loadThemesFromCloud([{ ...mine, name: 'Older cloud', updatedAt: 5 }]);
    expect(result.changed).toBe(false);
    expect(getCustomTheme(mine.id)?.name).toBe('Mine');
  });

  it('leaves over-limit cloud themes in the cloud and says so', () => {
    for (let i = 0; i < CUSTOM_THEME_MAX_COUNT; i += 1) upsertCustomTheme(theme(`Local ${i}`, i + 1), { keepUpdatedAt: true });
    const result = loadThemesFromCloud([theme('One too many', 99)]);
    expect(result.changed).toBe(false);
    expect(result.text).toBe('1 theme(s) from the cloud did not fit under the limit of 30 and were left there.');
    expect(listCustomThemes()).toHaveLength(CUSTOM_THEME_MAX_COUNT);
  });

  it('counts the entries it cannot read, still takes the good ones, and reports a failed write', () => {
    const unreadable = loadThemesFromCloud([theme('Good', 5), { id: 'nope' }, 42]);
    expect(unreadable.changed).toBe(true);
    expect(unreadable.text).toBe('Custom themes: 1 added. 2 theme(s) in the cloud cannot be read by this version of the client.');

    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      const failed = loadThemesFromCloud([theme('Another', 9)]);
      expect(failed.changed).toBe(false);
      expect(failed.text).toBe('1 theme(s) could not be stored on this device (write-failed).');
    } finally {
      spy.mockRestore();
    }
    expect(isCustomThemesLoaded()).toBe(true);
  });
});
