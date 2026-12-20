import {
  __resetForTests,
  addPanel,
  effectiveSettings,
  getPanels,
  PANELS_STORAGE_KEY,
  panelGeometryKey,
  panelPopoutKey,
  removePanel,
  sameValue,
  savePanels,
  subscribePanels,
  updatePanel,
  updatePanelSettings,
} from './panelStore';
import type { PanelDefinition } from './panelTypes';
import { panelTitle } from './panelTypes';

const KEY = 'dsl-mud::testchar';
const OTHER = 'dsl-mud::otherchar';

const stored = () => JSON.parse(window.localStorage.getItem(PANELS_STORAGE_KEY) ?? '{"characters":{}}').characters;
const reload = () => __resetForTests();

beforeEach(() => {
  window.localStorage.clear();
  __resetForTests();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('sameValue', () => {
  it.each([
    ['5', 5, false],
    [null, undefined, false],
    [{ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }, true],
    [[1, 2], [2, 1], false],
    [[1], [1, 2], false],
    [{ a: 1 }, { b: 1 }, false],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    [{ t: { u: 'x' } }, { t: { u: 'x' } }, true],
    [[], {}, false],
  ])('compares %j with %j', (a, b, expected) => {
    expect(sameValue(a, b)).toBe(expected);
  });
});

describe('panelStore', () => {
  it('has no panels for nobody or for a character that made none', () => {
    expect(getPanels(null)).toEqual([]);
    expect(getPanels(KEY)).toEqual([]);
    expect(getPanels(KEY)).toBe(getPanels(KEY));
  });

  it('keeps panels per character, in the order they were made, across a reload', () => {
    const first = addPanel(KEY, 'inventory', 'Bags');
    const second = addPanel(KEY, 'buffs');
    addPanel(OTHER, 'negative');
    reload();

    expect(getPanels(KEY).map((p) => p.id)).toEqual([first.id, second.id]);
    expect(getPanels(OTHER)).toHaveLength(1);
    expect(panelTitle(getPanels(KEY)[0])).toBe('Bags');
    expect(panelTitle(getPanels(KEY)[1])).toBe('Critical buffs');
    expect(first.id).not.toBe(second.id);
  });

  it('stores only settings that differ from the defaults, and reads the rest from them', () => {
    const panel = addPanel(KEY, 'inventory');
    updatePanelSettings(KEY, panel.id, { hidden: [] });
    expect(stored()[KEY][0].settings).toEqual({});

    updatePanelSettings(KEY, panel.id, { hidden: ['a test ring'] });
    expect(stored()[KEY][0].settings).toEqual({ hidden: ['a test ring'] });

    updatePanelSettings(KEY, panel.id, { hidden: [] });
    expect(stored()[KEY][0].settings).toEqual({});
    expect(effectiveSettings(getPanels(KEY)[0])).toEqual({ hidden: [] });
  });

  it('keeps fields, settings and panel types it does not know', () => {
    window.localStorage.setItem(
      PANELS_STORAGE_KEY,
      JSON.stringify({
        characters: {
          [KEY]: [
            { id: 'p-1', type: 'inventory', title: '', enabled: true, settings: { later: 1 }, colour: 'blue' },
            { id: 'p-2', type: 'timers', title: 'From a newer build', enabled: true, settings: { x: [] } },
          ],
        },
      }),
    );

    updatePanel(KEY, 'p-1', { title: 'Bags' });

    expect(stored()[KEY]).toEqual([
      { id: 'p-1', type: 'inventory', title: 'Bags', enabled: true, settings: { later: 1 }, colour: 'blue' },
      { id: 'p-2', type: 'timers', title: 'From a newer build', enabled: true, settings: { x: [] } },
    ]);
  });

  it('reads damaged rows without failing', () => {
    window.localStorage.setItem(
      PANELS_STORAGE_KEY,
      JSON.stringify({ characters: { [KEY]: [null, 5, { id: 1, type: 'buffs' }, { id: 'p-1', type: 'buffs' }], [OTHER]: 'x' } }),
    );

    expect(getPanels(KEY)).toEqual([{ id: 'p-1', type: 'buffs', title: '', enabled: true, settings: {} }]);
    expect(getPanels(OTHER)).toEqual([]);
  });

  it.each(['not json', '[]', 'null', '{"characters":5}'])('treats stored %s as no panels', (text) => {
    window.localStorage.setItem(PANELS_STORAGE_KEY, text);

    expect(getPanels(KEY)).toEqual([]);
  });

  it('stays empty once every panel is removed, and forgets the removed place', () => {
    const panel = addPanel(KEY, 'inventory');
    window.localStorage.setItem(panelGeometryKey(panel.id), '{}');
    window.localStorage.setItem(panelPopoutKey(panel.id), '{}');

    removePanel(KEY, panel.id);
    reload();

    expect(getPanels(KEY)).toEqual([]);
    expect(stored()[KEY]).toEqual([]);
    expect(window.localStorage.getItem(panelGeometryKey(panel.id))).toBeNull();
    expect(window.localStorage.getItem(panelPopoutKey(panel.id))).toBeNull();
  });

  it('ignores a settings change for a panel that is gone', () => {
    const write = jest.spyOn(Storage.prototype, 'setItem');

    updatePanelSettings(KEY, 'p-missing', { hidden: ['x'] });

    expect(write).not.toHaveBeenCalled();
  });

  it('works until reload when storage refuses, warning once without any value', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const panel = addPanel(KEY, 'inventory', 'Secret title');
    addPanel(KEY, 'buffs');
    removePanel(KEY, panel.id);

    expect(getPanels(KEY).map((p) => p.type)).toEqual(['buffs']);
    expect(warn.mock.calls).toEqual([['[panels] could not save panels in this browser']]);
  });

  it('works when storage cannot be read', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    savePanels(KEY, [{ id: 'p-1', type: 'buffs', title: '', enabled: true, settings: {} } as PanelDefinition]);

    expect(getPanels(KEY)).toHaveLength(1);
  });

  it('does not overwrite a character saved by another tab', () => {
    addPanel(KEY, 'inventory');
    const all = stored();
    window.localStorage.setItem(
      PANELS_STORAGE_KEY,
      JSON.stringify({ characters: { ...all, [OTHER]: [{ id: 'p-other', type: 'buffs' }] } }),
    );

    addPanel(KEY, 'buffs');

    expect(stored()[OTHER]).toEqual([{ id: 'p-other', type: 'buffs' }]);
    expect(stored()[KEY]).toHaveLength(2);
  });

  it('reads again when another tab changes the panels, only while someone listens', () => {
    const listener = jest.fn();
    const stop = subscribePanels(listener);
    const stopSecond = subscribePanels(jest.fn());
    addPanel(KEY, 'inventory');
    listener.mockClear();
    const fromOtherTab = () => {
      window.localStorage.setItem(
        PANELS_STORAGE_KEY,
        JSON.stringify({ characters: { [KEY]: [{ id: 'p-theirs', type: 'buffs' }] } }),
      );
    };

    fromOtherTab();
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }));
    expect(listener).not.toHaveBeenCalled();
    window.dispatchEvent(new StorageEvent('storage', { key: PANELS_STORAGE_KEY }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getPanels(KEY).map((p) => p.id)).toEqual(['p-theirs']);

    // a cleared storage has no key
    window.localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(getPanels(KEY)).toEqual([]);

    stopSecond();
    stop();
    listener.mockClear();
    window.dispatchEvent(new StorageEvent('storage', { key: PANELS_STORAGE_KEY }));
    expect(listener).not.toHaveBeenCalled();
  });
});
