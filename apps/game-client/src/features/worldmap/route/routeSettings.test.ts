// The route options: defaults, field-by-field validation, only differences written, keys of a later build kept.
import {
  __resetSharedRouteSettingsForTests,
  allowPatch,
  avoidedSectors,
  avoidedSubzoneKinds,
  createRouteSettingsStore,
  DEFAULT_ROUTE_SETTINGS,
  normalizeRouteSettings,
  routeSettingsDifferences,
  routeSettingsKey,
  sharedRouteSettings,
} from './routeSettings';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const KEY = 'shatteredarchive:worldmap:route:v1';

afterEach(() => {
  __resetSharedRouteSettingsForTests();
  jest.restoreAllMocks();
});

describe('the record of a world', () => {
  it('keeps the plain key for the DSL and gives another world its own', () => {
    expect(routeSettingsKey('dsl')).toBe(KEY);
    expect(routeSettingsKey('sandbox')).toBe(`${KEY}:sandbox`);
  });

  it('starts from the defaults when nothing is stored, with mazes avoided and nothing else', () => {
    const store = createRouteSettingsStore('dsl', memory());
    expect(store.get()).toEqual(DEFAULT_ROUTE_SETTINGS);
    expect(store.get().avoidMazes).toBe(true);
    expect(store.get().avoidWater).toBe(false);
  });

  it('never hands out the defaults themselves: changing the list of one store does not change them', () => {
    const store = createRouteSettingsStore('dsl', memory());
    store.get().avoidKingdoms.push('x');
    expect(DEFAULT_ROUTE_SETTINGS.avoidKingdoms).toEqual([]);
    expect(createRouteSettingsStore('dsl', memory()).get().avoidKingdoms).toEqual([]);
  });

  it('keeps one world’s choices out of another’s', () => {
    const storage = memory();
    createRouteSettingsStore('dsl', storage).set({ avoidWater: true });
    createRouteSettingsStore('sandbox', storage).set({ avoidAir: true });
    expect(createRouteSettingsStore('dsl', storage).get()).toMatchObject({ avoidWater: true, avoidAir: false });
    expect(createRouteSettingsStore('sandbox', storage).get()).toMatchObject({ avoidWater: false, avoidAir: true });
  });
});

describe('what is written', () => {
  it('writes only the differences from the defaults, and removes a field that went back to its default', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ avoidWater: true, avoidMazes: false });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ avoidWater: true, avoidMazes: false });
    store.set({ avoidMazes: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ avoidWater: true });
    store.set({ avoidWater: false });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({});
    expect(store.get()).toEqual(DEFAULT_ROUTE_SETTINGS); // the live value follows the dropped key
  });

  it('keeps an emptied kingdom list apart from a list that was never set: both read as none, only a real list is written', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ avoidKingdoms: ['a1', 'b2'] });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ avoidKingdoms: ['a1', 'b2'] });
    store.set({ avoidKingdoms: [] });
    expect(store.get().avoidKingdoms).toEqual([]);
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({});
    expect(createRouteSettingsStore('dsl', storage).get().avoidKingdoms).toEqual([]);
  });

  it('keeps the keys a later build wrote, when it writes the record back', () => {
    const storage = memory({ [KEY]: JSON.stringify({ avoidAir: true, laterOption: true, future: { n: 1 } }) });
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ avoidWater: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({
      avoidAir: true,
      avoidWater: true,
      laterOption: true,
      future: { n: 1 },
    });
    store.reset();
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ laterOption: true, future: { n: 1 } });
    expect(store.get()).toEqual(DEFAULT_ROUTE_SETTINGS);
  });

  it('tells its listeners of every change until they leave', () => {
    const store = createRouteSettingsStore('dsl', memory());
    const listener = jest.fn();
    const stop = store.subscribe(listener);
    store.set({ allowLocked: true });
    store.reset();
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    store.set({ allowLocked: true });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('what is read', () => {
  it('reads a field at a time: a damaged one falls back, the others stay', () => {
    const storage = memory({
      [KEY]: JSON.stringify({
        avoidWater: 'yes',
        avoidOceans: true,
        avoidMazes: 0,
        allowLocked: true,
        shortcuts: null,
      }),
    });
    expect(createRouteSettingsStore('dsl', storage).get()).toEqual({
      ...DEFAULT_ROUTE_SETTINGS,
      avoidOceans: true,
      allowLocked: true,
    });
  });

  it('drops a kingdom id that is not an id, a repeat and anything past sixty-four, and keeps the rest in order', () => {
    const many = Array.from({ length: 80 }, (_v, i) => `k${i}`);
    expect(
      normalizeRouteSettings({ avoidKingdoms: ['b', 'A B', 7, null, '../x', 'a', 'b', ''] }).avoidKingdoms,
    ).toEqual(['b', 'a']);
    expect(normalizeRouteSettings({ avoidKingdoms: many }).avoidKingdoms).toEqual(many.slice(0, 64));
    expect(normalizeRouteSettings({ avoidKingdoms: 'b' }).avoidKingdoms).toEqual([]);
  });

  it.each([[null], [[]], ['text'], [7], [undefined]])('uses the defaults for a record that is %p', (raw) => {
    expect(normalizeRouteSettings(raw)).toEqual(DEFAULT_ROUTE_SETTINGS);
  });

  it('uses the defaults for text that is not JSON, and says so once without the text', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = createRouteSettingsStore('dsl', memory({ [KEY]: '{"avoidWater": tru secret' }));
    expect(store.get()).toEqual(DEFAULT_ROUTE_SETTINGS);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).not.toContain('secret');
  });

  it('uses the defaults for a record that is JSON but not an object, and keeps no extras from it', () => {
    const storage = memory({ [KEY]: '[1,2]' });
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ avoidAir: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ avoidAir: true });
  });

  it('works when the browser refuses its storage: reading, writing, and having none', () => {
    const refusing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    const blocked = createRouteSettingsStore('dsl', refusing);
    blocked.set({ avoidWater: true });
    expect(blocked.get().avoidWater).toBe(true); // lasts until the page closes
    const none = createRouteSettingsStore('dsl', null);
    none.set({ avoidAir: true });
    expect(none.get().avoidAir).toBe(true);
  });

  it('reads the browser’s own storage when none is given, and the same store for a world every time', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ avoidDangerous: true }));
    try {
      const store = sharedRouteSettings('dsl');
      expect(store.get().avoidDangerous).toBe(true);
      expect(sharedRouteSettings('dsl')).toBe(store);
      expect(sharedRouteSettings('sandbox')).not.toBe(store);
    } finally {
      window.localStorage.removeItem(KEY);
    }
  });
});

describe('what the options stand for', () => {
  it('names the terrain words of each option, and the mazes', () => {
    expect(avoidedSectors({ ...DEFAULT_ROUTE_SETTINGS })).toEqual([]);
    expect(avoidedSectors({ ...DEFAULT_ROUTE_SETTINGS, avoidWater: true })).toEqual(['swim', 'noswim', 'underwater']);
    expect(avoidedSectors({ ...DEFAULT_ROUTE_SETTINGS, avoidOceans: true, avoidAir: true })).toEqual(['ocean', 'air']);
    expect(avoidedSubzoneKinds(DEFAULT_ROUTE_SETTINGS)).toEqual(['maze']);
    expect(avoidedSubzoneKinds({ ...DEFAULT_ROUTE_SETTINGS, avoidMazes: false })).toEqual([]);
  });

  it('turns the options a no-route answer names into the settings that lift them, and nothing else (SETTINGS-04)', () => {
    expect(allowPatch([])).toEqual({});
    expect(allowPatch(['water'])).toEqual({ avoidWater: false });
    expect(allowPatch(['dangerous', 'kingdoms', 'water', 'oceans', 'air', 'mazes', 'locked'])).toEqual({
      avoidDangerous: false,
      avoidKingdoms: [],
      avoidWater: false,
      avoidOceans: false,
      avoidAir: false,
      avoidMazes: false,
      allowLocked: true,
    });
  });

  it('writes an allowed option as a difference and leaves the others as the player set them', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ avoidWater: true, avoidOceans: true, avoidKingdoms: ['kingdom-a'], shortcuts: false });
    store.set(allowPatch(['oceans', 'kingdoms']));
    expect(store.get()).toMatchObject({
      avoidWater: true,
      avoidOceans: false,
      avoidKingdoms: [],
      shortcuts: false,
      avoidMazes: true,
    });
    expect(JSON.parse(storage.data.get(KEY) ?? '{}')).toEqual({ avoidWater: true, shortcuts: false });
  });

  it('compares the lists in order when it decides what differs', () => {
    expect(routeSettingsDifferences({ ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: ['a'] })).toEqual({
      avoidKingdoms: ['a'],
    });
    expect(routeSettingsDifferences({ ...DEFAULT_ROUTE_SETTINGS })).toEqual({});
  });
});

describe('the background map warm-up', () => {
  it('is on by default and off on a metered connection by default', () => {
    expect(DEFAULT_ROUTE_SETTINGS).toMatchObject({ warmMap: true, warmMapMetered: false });
  });

  it('writes a choice as a difference and reads it back', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ warmMap: false, warmMapMetered: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ warmMap: false, warmMapMetered: true });
    expect(createRouteSettingsStore('dsl', storage).get()).toMatchObject({ warmMap: false, warmMapMetered: true });
    store.set({ warmMap: true, warmMapMetered: false });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({});
  });

  it('reads a value that is not a switch as the default', () => {
    expect(normalizeRouteSettings({ warmMap: 'no', warmMapMetered: 1 })).toMatchObject({ warmMap: true, warmMapMetered: false });
  });
});

describe('sharing what the map gets wrong', () => {
  it('is off by default, for both kinds of finding', () => {
    expect(DEFAULT_ROUTE_SETTINGS).toMatchObject({ shareMapExits: false, shareUnknownRooms: false });
  });

  it('writes a choice as a difference and reads it back, and a value that is not a switch is the default', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ shareMapExits: true, shareUnknownRooms: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ shareMapExits: true, shareUnknownRooms: true });
    expect(createRouteSettingsStore('dsl', storage).get()).toMatchObject({ shareMapExits: true, shareUnknownRooms: true });
    store.set({ shareMapExits: false, shareUnknownRooms: false });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({});
    expect(normalizeRouteSettings({ shareMapExits: 'yes', shareUnknownRooms: 1 })).toMatchObject({ shareMapExits: false, shareUnknownRooms: false });
  });
});

describe('the spells and the glittering stone', () => {
  it('uses all three spells and names no container by default', () => {
    expect(DEFAULT_ROUTE_SETTINGS).toMatchObject({
      useGate: true,
      usePortal: true,
      useNexus: true,
      stoneContainer: '',
    });
  });

  it('writes a switched off spell and a container as differences, and nothing when they are the defaults', () => {
    const storage = memory();
    const store = createRouteSettingsStore('dsl', storage);
    store.set({ usePortal: false, stoneContainer: 'gem pouch' });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ usePortal: false, stoneContainer: 'gem pouch' });
    store.set({ usePortal: true, stoneContainer: '' });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({});
  });

  it('keeps the spaces of a container being typed, and cuts one that is too long, and reads a non-text one as none', () => {
    expect(normalizeRouteSettings({ stoneContainer: 'gem ' }).stoneContainer).toBe('gem ');
    expect(normalizeRouteSettings({ stoneContainer: 'x'.repeat(100) }).stoneContainer).toHaveLength(60);
    expect(normalizeRouteSettings({ stoneContainer: 5 }).stoneContainer).toBe('');
  });

  it('reads the container back from storage and keeps it when a later build writes the record', () => {
    const storage = memory({ [KEY]: JSON.stringify({ stoneContainer: 'pit', futureKey: 1 }) });
    const store = createRouteSettingsStore('dsl', storage);
    expect(store.get().stoneContainer).toBe('pit');
    store.set({ avoidWater: true });
    expect(JSON.parse(storage.data.get(KEY)!)).toEqual({ stoneContainer: 'pit', avoidWater: true, futureKey: 1 });
  });
});

describe('how a named route is followed', () => {
  it('is exact unless waypoints were chosen, and only that choice is written', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    const store = createRouteSettingsStore('dsl', storage);
    expect(store.get().namedRouteMode).toBe('exact');
    store.set({ namedRouteMode: 'waypoints' });
    expect([...data.values()].join('')).toContain('"namedRouteMode":"waypoints"');
    expect(createRouteSettingsStore('dsl', storage).get().namedRouteMode).toBe('waypoints');
    store.set({ namedRouteMode: 'exact' });
    expect([...data.values()].join('')).not.toContain('namedRouteMode');
    expect(normalizeRouteSettings({ namedRouteMode: 'odd' }).namedRouteMode).toBe('exact');
  });
});
