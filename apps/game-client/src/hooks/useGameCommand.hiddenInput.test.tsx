// A line typed while the game's hidden-input span is open (it is asking for a password): sent once and unchanged, shown as dots,
// and kept, recalled or heard nowhere else.
import { act, renderHook } from '@testing-library/react';
import { getAccessibilitySettings, setAccessibilitySettings } from '../features/accessibility/accessibility-settings-store';
import {
  isEmergencyStopHeld,
  onEmergencyStop,
  resetEmergencyStopForTests,
} from '../features/emergencyStop/emergencyStop';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { HIDDEN_INPUT_DOTS, startHiddenInputTracking } from '../features/hiddenInput/hiddenInputState';
import { useGameCommand } from './useGameCommand';

const SOH = '\u0001';
const aliasCalls: string[] = [];
const stopperCalls: string[] = [];

jest.mock('../features/userScripts/runtimeSingleton', () => ({
  RuntimeSingleton: {
    Runtime: {
      executeAlias: (line: string) => aliasCalls.push(line),
      cancelDoAfterTimers: () => undefined,
    },
  },
}));

let terminal: string[];
let typing: Array<Record<string, unknown>>;
let stopTracking: () => void;
let stopListening: Array<() => void>;
const consoleSpies: jest.SpyInstance[] = [];

beforeEach(() => {
  aliasCalls.length = 0;
  stopperCalls.length = 0;
  terminal = [];
  typing = [];
  window.localStorage.clear();
  resetEmergencyStopForTests();
  onEmergencyStop('probe', () => {
    stopperCalls.push('stopper');
    return 'Probe';
  });
  stopTracking = startHiddenInputTracking();
  stopListening = [
    ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => terminal.push(p.rawText), {
      key: 'useGameCommand.hiddenInput.test::terminal',
    }),
    ListenEvent<Record<string, unknown>>('shatteredarchive:user-typing', (p) => typing.push(p), {
      key: 'useGameCommand.hiddenInput.test::typing',
    }),
  ];
  consoleSpies.push(
    ...(['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {})),
  );
});

afterEach(() => {
  stopListening.forEach((off) => off());
  stopTracking();
  for (const spy of consoleSpies.splice(0)) spy.mockRestore();
  setAccessibilitySettings({ ...getAccessibilitySettings(), keepInputAfterSend: false });
});

function setup(isConnected = true) {
  const sendRaw = jest.fn();
  const select = jest.fn();
  const inputRef = { current: { focus: jest.fn(), select } as unknown as HTMLInputElement };
  const hook = renderHook(() => useGameCommand({ sendRaw, isConnected, inputRef }));
  const openSpan = () => act(() => DispatchEvent('game:remote-server:raw', { payload: `Password: ${SOH}` }));
  const closeSpan = () => act(() => DispatchEvent('game:remote-server:raw', { payload: `${SOH}\r\n` }));
  const type = (text: string) => act(() => hook.result.current.setInputValue(text));
  const enter = async () => {
    await act(async () => {
      hook.result.current.sendCommand();
    });
  };
  const key = (name: string) => {
    const preventDefault = jest.fn();
    act(() => hook.result.current.handleKeyDown({ key: name, preventDefault } as never));
    return preventDefault;
  };
  return { hook, sendRaw, select, openSpan, closeSpan, type, enter, key };
}

const dotsLine = () => terminal.filter((t) => t.includes(HIDDEN_INPUT_DOTS));

describe('while the span is open', () => {
  it.each([
    ['a plain word', 'hunter2'],
    ['the command split character', 'a;b;c'],
    ['a clear-stack prefix', '~secret'],
    ['the repeat-last prefix', '&again'],
    ['the repeater prefix', '#3north'],
    ['the emergency-stop key', '~~'],
    ['an alias word', 'look'],
    ['spaces at both ends', '  padded  '],
  ])('sends %s once, byte for byte, and touches no other path (C3, C16, E5)', async (_name, text) => {
    const t = setup();
    t.openSpan();
    t.type(text);
    await t.enter();

    expect(t.sendRaw).toHaveBeenCalledTimes(1);
    expect(t.sendRaw).toHaveBeenCalledWith(text);
    expect(aliasCalls).toEqual([]);
    expect(stopperCalls).toEqual([]);
    expect(isEmergencyStopHeld()).toBe(false);
    expect(t.hook.result.current.inputValue).toBe('');
  });

  it('shows the same dots for a short line, a long line and an empty line, and never the typed text (C1, E4)', async () => {
    const t = setup();
    t.openSpan();
    for (const text of ['a', 'a much longer password than the others', '', 'p4ss;word']) {
      t.type(text);
      await t.enter();
    }

    expect(t.sendRaw.mock.calls.map((c) => c[0])).toEqual(['a', 'a much longer password than the others', '', 'p4ss;word']);
    expect(terminal).toHaveLength(4);
    expect(new Set(terminal).size).toBe(1);
    expect(terminal[0]).toContain(HIDDEN_INPUT_DOTS);
    for (const typed of ['a much', 'p4ss', 'word']) {
      expect(terminal.join('')).not.toContain(typed);
    }
  });

  it('keeps nothing in the history and recalls nothing from it (C2)', async () => {
    const t = setup();
    t.type('look');
    await t.enter();
    t.openSpan();
    t.type('hunter2');
    await t.enter();

    // ArrowUp and ArrowDown do nothing under the mask, and the line before stays out of the field.
    const up = t.key('ArrowUp');
    const down = t.key('ArrowDown');
    expect(up).toHaveBeenCalled();
    expect(down).toHaveBeenCalled();
    expect(t.hook.result.current.inputValue).toBe('');

    // After the span the history is what it was before: only 'look'.
    t.closeSpan();
    t.key('ArrowUp');
    expect(t.hook.result.current.inputValue).toBe('look');
    t.key('ArrowUp');
    expect(t.hook.result.current.inputValue).toBe('look');
  });

  it('forgets a history position the moment the span opens', async () => {
    const t = setup();
    t.type('look');
    await t.enter();
    t.type('north');
    await t.enter();
    t.key('ArrowUp');
    t.key('ArrowUp');
    expect(t.hook.result.current.inputValue).toBe('look');

    t.openSpan();
    t.closeSpan();
    // Position was reset: the next ArrowUp starts from the newest line again, not from the one before 'look'.
    t.key('ArrowUp');
    expect(t.hook.result.current.inputValue).toBe('north');
  });

  it('does not keep or select the line when keep-input-after-send is on (C5)', async () => {
    setAccessibilitySettings({ ...getAccessibilitySettings(), keepInputAfterSend: true });
    const t = setup();
    t.openSpan();
    t.type('hunter2');
    await t.enter();
    await act(async () => {
      await Promise.resolve();
    });

    expect(t.hook.result.current.inputValue).toBe('');
    expect(t.select).not.toHaveBeenCalled();
  });

  it('sends nothing and clears nothing while not connected (E3)', async () => {
    const t = setup(false);
    t.openSpan();
    t.type('hunter2');
    await t.enter();

    expect(t.sendRaw).not.toHaveBeenCalled();
    expect(terminal).toEqual([]);
    expect(t.hook.result.current.inputValue).toBe('hunter2');
  });

  it('reads the state at Enter: typed before the span opened, it still takes the masked path (E6)', async () => {
    const t = setup();
    t.type('hunter2');
    t.openSpan();
    await t.enter();

    expect(t.sendRaw).toHaveBeenCalledWith('hunter2');
    expect(aliasCalls).toEqual([]);
    expect(dotsLine()).toHaveLength(1);
  });

  it('after the span closes the next line takes the normal path again, with history (E6)', async () => {
    const t = setup();
    t.openSpan();
    t.type('hunter2');
    await t.enter();
    t.closeSpan();
    t.type('look');
    await t.enter();

    expect(aliasCalls).toEqual(['look']);
    expect(t.sendRaw).toHaveBeenCalledTimes(1);
    t.key('ArrowUp');
    expect(t.hook.result.current.inputValue).toBe('look');
    expect(dotsLine()).toHaveLength(1);
  });

  it('empties the field when the span ends, so a typed password never turns into plain text (C7)', () => {
    const t = setup();
    t.type('before');
    t.openSpan();
    t.type('hunter2');
    expect(t.hook.result.current.inputValue).toBe('hunter2');

    t.closeSpan();

    expect(t.hook.result.current.inputValue).toBe('');
  });

  it('keeps the typing signal free of text (E12)', () => {
    const t = setup();
    t.openSpan();
    t.type('hunter2');

    expect(typing.length).toBeGreaterThan(0);
    for (const payload of typing) expect(Object.keys(payload)).toEqual(['at']);
    expect(JSON.stringify(typing)).not.toContain('hunter2');
  });
});
