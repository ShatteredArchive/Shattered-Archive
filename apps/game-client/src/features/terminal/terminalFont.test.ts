import { ListenEvent } from '../event-emitter/event-dispatcher';

type Module = typeof import('./terminalFont');

// The module reads storage once, so each case loads its own copy.
function load(): Module {
  let mod!: Module;
  jest.isolateModules(() => {
    mod = jest.requireActual<Module>('./terminalFont');
  });
  return mod;
}

const KEY = 'shatteredArchive.terminal.font.v1';
const DEFAULTS = { fontSize: 13, lineHeight: 1.2 };

describe('terminalFont', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it('is what the terminal was always drawn with when nothing is stored', () => {
    expect(load().getTerminalFont()).toEqual(DEFAULTS);
  });

  it.each([
    ['a size above the range', { fontSize: 99, lineHeight: 2 }, { fontSize: 32, lineHeight: 2 }],
    ['a size below the range', { fontSize: 3, lineHeight: 1 }, { fontSize: 8, lineHeight: 1 }],
    ['a fractional size', { fontSize: 15.9, lineHeight: 1.5 }, { fontSize: 15, lineHeight: 1.5 }],
    ['an emptied size field and a line height in pixels', { fontSize: 0, lineHeight: 18 }, DEFAULTS],
    ['nothing usable', { fontSize: NaN }, DEFAULTS],
  ])('normalizes %s', (_name, input, expected) => {
    expect(load().normalizeTerminalFont(input)).toEqual(expected);
  });

  it('remembers the choice for the next page load', () => {
    load().setTerminalFont({ fontSize: 16, lineHeight: 1.4 });
    expect(load().getTerminalFont()).toEqual({ fontSize: 16, lineHeight: 1.4 });
  });

  it('falls back to the defaults for unreadable storage', () => {
    window.localStorage.setItem(KEY, '{not json');
    expect(load().getTerminalFont()).toEqual(DEFAULTS);
  });

  it('announces a change of either value once, and stays quiet otherwise', () => {
    const mod = load();
    const heard = jest.fn();
    const off = ListenEvent(mod.TERMINAL_FONT_CHANGED_EVENT, heard);

    mod.setTerminalFont(DEFAULTS);
    mod.setTerminalFont({ fontSize: 14, lineHeight: 1.2 });
    mod.setTerminalFont({ fontSize: 14, lineHeight: 1.2 });
    mod.setTerminalFont({ fontSize: 14, lineHeight: 1.3 });

    expect(heard).toHaveBeenCalledTimes(2);
    off();
  });

  it('still works for this page when storage is blocked, and hands out copies', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const mod = load();

    mod.setTerminalFont({ fontSize: 20, lineHeight: 1 });
    mod.getTerminalFont().fontSize = 9;

    expect(mod.getTerminalFont()).toEqual({ fontSize: 20, lineHeight: 1 });
  });
});
