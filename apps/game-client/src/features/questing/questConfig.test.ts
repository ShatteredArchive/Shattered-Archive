import { pruneRecordOverrides } from '../plugins/pluginConfigOverrides';
import {
  CHARACTER_LAYER_PREFIX,
  clearConfigField,
  MIGRATION_MARKER_KEY,
  migratePluginRecord,
  normalizeConfig,
  QUEST_DEFAULTS,
  resetConfigCacheForTests,
  resolveConfig,
  saveConfigPatch,
  sourceOf,
  subscribeConfig,
  USER_LAYER_KEY,
} from './questConfig';

const USER = { kind: 'user' } as const;
const ann = { kind: 'character', characterKey: 'conn::ann' } as const;
const bea = { kind: 'character', characterKey: 'conn::bea' } as const;
const PLUGINS_KEY = 'shatteredArchive.plugins.installed';

const stored = (key: string): unknown => {
  const raw = window.localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
};

beforeEach(() => {
  window.localStorage.clear();
  resetConfigCacheForTests();
});

describe('normalizeConfig', () => {
  it('keeps known keys of the right type and drops the rest', () => {
    expect(
      normalizeConfig({ homeLocation: 'shadow', autoRestart: false, debug: 'yes', nonsense: 1, startAlias: ['x'] }),
    ).toEqual({ homeLocation: 'shadow', autoRestart: false });
  });

  it('reads a number given for a text setting as its text, so 600 and "600" are one setting', () => {
    expect(normalizeConfig({ gemGoldThreshold: 600 })).toEqual({ gemGoldThreshold: '600' });
    expect(normalizeConfig({ gemGoldThreshold: Number.NaN })).toEqual({});
  });

  it.each([null, undefined, 'text', 5, ['homeLocation']])('answers nothing for %p', (raw) => {
    expect(normalizeConfig(raw)).toEqual({});
  });
});

describe('the three layers', () => {
  it('with nothing stored every setting is its default', () => {
    expect(resolveConfig(null)).toEqual(QUEST_DEFAULTS);
    expect(resolveConfig('conn::ann')).toEqual(QUEST_DEFAULTS);
  });

  it('the user layer sits over the defaults and a character layer over the user layer', () => {
    saveConfigPatch(USER, { homeLocation: 'thaxanos', beeContainer: 'chest' });
    saveConfigPatch(ann, { homeLocation: 'verm' });
    expect(resolveConfig('conn::ann').homeLocation).toBe('verm');
    expect(resolveConfig('conn::ann').beeContainer).toBe('chest');
    expect(resolveConfig('conn::bea').homeLocation).toBe('thaxanos');
    expect(resolveConfig(null).homeLocation).toBe('thaxanos');
  });

  it('two characters keep their own overrides', () => {
    saveConfigPatch(ann, { startAlias: 'buffs' });
    saveConfigPatch(bea, { startAlias: 'prep' });
    expect(resolveConfig('conn::ann').startAlias).toBe('buffs');
    expect(resolveConfig('conn::bea').startAlias).toBe('prep');
    expect(resolveConfig('conn::cat').startAlias).toBe('');
  });

  it('stores only what differs from the layer below, and a value equal to it is not stored (E13, E51)', () => {
    saveConfigPatch(USER, { homeLocation: 'auto', debug: true, gemGoldThreshold: 550 });
    expect(stored(USER_LAYER_KEY)).toEqual({ debug: true });
    saveConfigPatch(USER, { debug: false });
    expect(stored(USER_LAYER_KEY)).toBeNull();
    saveConfigPatch(USER, { homeLocation: 'shadow' });
    saveConfigPatch(ann, { homeLocation: 'shadow' }); // equal to the user default: nothing to keep
    expect(stored(`${CHARACTER_LAYER_PREFIX}conn::ann`)).toBeNull();
  });

  it('a character field cleared falls back to the user layer, and a user field cleared to the default (E51)', () => {
    saveConfigPatch(USER, { homeLocation: 'thaxanos' });
    saveConfigPatch(ann, { homeLocation: 'verm' });
    clearConfigField(ann, 'homeLocation');
    expect(resolveConfig('conn::ann').homeLocation).toBe('thaxanos');
    clearConfigField(USER, 'homeLocation');
    expect(resolveConfig('conn::ann').homeLocation).toBe('auto');
  });

  it('a user default that changes later reaches a character that never set the field, not one that did (E52)', () => {
    saveConfigPatch(ann, { beeContainer: 'sack' });
    saveConfigPatch(USER, { beeContainer: 'chest', startAlias: 'buffs' });
    expect(resolveConfig('conn::ann').beeContainer).toBe('sack');
    expect(resolveConfig('conn::ann').startAlias).toBe('buffs');
  });

  it('keeps an emptied text setting empty instead of falling back, and the default only when never set (E17)', () => {
    expect(resolveConfig(null).routeOverrides).toBe('{}');
    saveConfigPatch(USER, { routeOverrides: '' });
    expect(resolveConfig(null).routeOverrides).toBe('');
    saveConfigPatch(USER, { stepRooms: '' });
    expect(resolveConfig(null).stepRooms).toBe('');
  });

  it('reads defaults for a layer holding broken JSON or the wrong shape', () => {
    window.localStorage.setItem(USER_LAYER_KEY, '{nope');
    expect(resolveConfig(null)).toEqual(QUEST_DEFAULTS);
    window.localStorage.setItem(USER_LAYER_KEY, '[1,2]');
    resetConfigCacheForTests();
    expect(resolveConfig(null)).toEqual(QUEST_DEFAULTS);
  });

  it('says where a field comes from', () => {
    saveConfigPatch(USER, { beeContainer: 'chest' });
    saveConfigPatch(ann, { startAlias: 'buffs' });
    expect(sourceOf('startAlias', 'conn::ann')).toBe('character');
    expect(sourceOf('beeContainer', 'conn::ann')).toBe('user');
    expect(sourceOf('debug', 'conn::ann')).toBe('default');
    expect(sourceOf('startAlias', null)).toBe('default');
  });

  it('tells the listeners after a save and after a clear, and not after they unsubscribe', () => {
    const listener = jest.fn();
    const off = subscribeConfig(listener);
    saveConfigPatch(USER, { debug: true });
    clearConfigField(USER, 'debug');
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    saveConfigPatch(USER, { debug: true });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(resolveConfig(null).debug).toBe(true);
  });

  it('a listener that throws does not stop the write or the other listeners', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const good = jest.fn();
    subscribeConfig(() => {
      throw new Error('boom');
    });
    subscribeConfig(good);
    saveConfigPatch(USER, { debug: true });
    expect(good).toHaveBeenCalledTimes(1);
    expect(resolveConfig(null).debug).toBe(true);
    warn.mockRestore();
  });

  it('storage that cannot even be reached leaves the defaults and a false answer', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('denied');
      },
    });
    try {
      expect(resolveConfig(null)).toEqual(QUEST_DEFAULTS);
      expect(saveConfigPatch(USER, { debug: true })).toBe(false);
    } finally {
      if (original) Object.defineProperty(window, 'localStorage', original);
      else delete (window as unknown as Record<string, unknown>).localStorage;
    }
  });

  it('a refused write answers false and the settings stay readable', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(saveConfigPatch(USER, { debug: true })).toBe(false);
    expect(resolveConfig(null)).toEqual(QUEST_DEFAULTS);
    spy.mockRestore();
  });
});

describe('migration from the retired plugin (E16, E38, E45)', () => {
  const plugins = (userConfig: Record<string, unknown>, enabled = true) =>
    JSON.stringify([
      { id: 'other', userConfig: { homeLocation: 'verm' }, enabled: true },
      { id: 'questbot', name: 'Quest Bot', userConfig, enabled },
    ]);

  it('carries the saved settings into the user layer, only those that differ from the defaults', () => {
    window.localStorage.setItem(
      PLUGINS_KEY,
      plugins({ homeLocation: 'shadow', gemGoldThreshold: 600, debug: true, junk: 1 }),
    );
    expect(migratePluginRecord()).toBe(true);
    // the old default 600 is no longer the default (550), so it stays the player's own value (E13)
    expect(stored(USER_LAYER_KEY)).toEqual({ homeLocation: 'shadow', gemGoldThreshold: '600', debug: true });
    expect(window.localStorage.getItem(MIGRATION_MARKER_KEY)).toBe('1');
    expect(resolveConfig('conn::ann').homeLocation).toBe('shadow');
  });

  it('reads the record whether or not the plugin was enabled', () => {
    window.localStorage.setItem(PLUGINS_KEY, plugins({ startAlias: 'buffs' }, false));
    expect(migratePluginRecord()).toBe(true);
    expect(resolveConfig(null).startAlias).toBe('buffs');
  });

  it('leaves the plugin record exactly as it was, and writes nothing the second time', () => {
    const before = plugins({ homeLocation: 'shadow' });
    window.localStorage.setItem(PLUGINS_KEY, before);
    migratePluginRecord();
    expect(window.localStorage.getItem(PLUGINS_KEY)).toBe(before);
    const spy = jest.spyOn(Storage.prototype, 'setItem');
    expect(migratePluginRecord()).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('does not overwrite a field the user layer already has', () => {
    saveConfigPatch(USER, { homeLocation: 'thaxanos' });
    window.localStorage.setItem(PLUGINS_KEY, plugins({ homeLocation: 'shadow', beeContainer: 'chest' }));
    migratePluginRecord();
    expect(resolveConfig(null).homeLocation).toBe('thaxanos');
    expect(resolveConfig(null).beeContainer).toBe('chest');
  });

  it('with no record, or no list, or a list that is not one, writes and marks nothing', () => {
    expect(migratePluginRecord()).toBe(false);
    window.localStorage.setItem(PLUGINS_KEY, JSON.stringify([{ id: 'other', userConfig: {} }]));
    expect(migratePluginRecord()).toBe(false);
    window.localStorage.setItem(PLUGINS_KEY, '{"id":"questbot"}');
    expect(migratePluginRecord()).toBe(false);
    window.localStorage.setItem(PLUGINS_KEY, 'not json');
    expect(migratePluginRecord()).toBe(false);
    expect(window.localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
    expect(window.localStorage.getItem(USER_LAYER_KEY)).toBeNull();
  });

  it('a record that arrives after an empty first run is still picked up', () => {
    expect(migratePluginRecord()).toBe(false);
    window.localStorage.setItem(PLUGINS_KEY, plugins({ debug: true }));
    expect(migratePluginRecord()).toBe(true);
    expect(resolveConfig(null).debug).toBe(true);
  });

  it('is safe on storage that throws, and marks nothing', () => {
    window.localStorage.setItem(PLUGINS_KEY, plugins({ debug: true }));
    const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(migratePluginRecord()).toBe(false);
    get.mockRestore();
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(migratePluginRecord()).toBe(false);
    set.mockRestore();
    expect(window.localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
  });

  it('a record of the retired plugin is left as stored by the pruning of the plugin list, while a known one is pruned (E45)', () => {
    const records = [
      { id: 'questbot', userConfig: { homeLocation: 'wargar', debug: true } },
      { id: 'known', userConfig: { a: 1, b: 2 } },
    ];
    const { records: pruned, changed } = pruneRecordOverrides(records, (id) =>
      id === 'known' ? { a: 1, b: 0 } : undefined,
    );
    expect(changed).toBe(true);
    expect(pruned[0]).toBe(records[0]);
    expect(pruned[1].userConfig).toEqual({ b: 2 });
  });
});

describe('the shipped defaults for the Elite run', () => {
  it('request an Elite Find, cast the travel buffs, use the gate, and re-request after one second', () => {
    expect(QUEST_DEFAULTS).toMatchObject({
      questDifficulty: 'elite',
      travelBuffs: 'c fly, c pass, c invis self',
      useShortcuts: true,
      requestDelaySeconds: '1',
      returnByRecall: true,
      afterPickupRules: '[]',
    });
  });
});
