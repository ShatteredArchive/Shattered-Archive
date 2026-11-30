// The typed emergency stop: stoppers first, then the queued lines and delayed commands are dropped, then the clear command once
// and the rest of the line.
import { act, renderHook } from '@testing-library/react';
import { setAccessibilitySettings, getAccessibilitySettings } from '../features/accessibility/accessibility-settings-store';
import {
  isEmergencyStopHeld,
  onEmergencyStop,
  releaseEmergencyStop,
  resetEmergencyStopForTests,
} from '../features/emergencyStop/emergencyStop';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { useGameCommand } from './useGameCommand';

const steps: string[] = [];

jest.mock('../features/userScripts/runtimeSingleton', () => ({
  RuntimeSingleton: {
    Runtime: {
      executeAlias: (line: string) => steps.push(`send:${line}`),
      cancelDoAfterTimers: () => steps.push('cancel-doAfter'),
    },
  },
}));

const consoleSpies: jest.SpyInstance[] = [];
let notices: string[];
let stopListening: () => void;

beforeEach(() => {
  steps.length = 0;
  window.localStorage.clear();
  resetEmergencyStopForTests();
  onEmergencyStop('autopilot', () => {
    steps.push('stopper');
    return 'Autopilot';
  });
  notices = [];
  stopListening = ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => notices.push(p.rawText), {
    key: 'useGameCommand.emergencyStop.test',
  });
  consoleSpies.push(
    ...(['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {})),
  );
});

afterEach(() => {
  stopListening();
  for (const spy of consoleSpies.splice(0)) spy.mockRestore();
});

function setup(isConnected = true) {
  const hook = renderHook(() => useGameCommand({ sendRaw: () => {}, isConnected }));
  const type = async (text: string) => {
    act(() => hook.result.current.setInputValue(text));
    await act(async () => {
      hook.result.current.sendCommand();
    });
  };
  const sends = () => steps.filter((s) => s.startsWith('send:')).map((s) => s.slice(5));
  return { hook, type, sends };
}

const configure = (patch: Partial<ReturnType<typeof getAccessibilitySettings>>) =>
  setAccessibilitySettings({ ...getAccessibilitySettings(), ...patch });

it('stops, cancels delayed commands, then sends the clear command once and the rest, in that order', async () => {
  const t = setup();

  await t.type('~~recall;n');

  expect(steps).toEqual(['stopper', 'cancel-doAfter', 'send:~', 'send:recall', 'send:n']);
  expect(isEmergencyStopHeld()).toBe(true);
  expect(t.hook.result.current.inputValue).toBe('');
});

it('writes one notice naming what stopped and what keeps running', async () => {
  const t = setup();

  await t.type('~~');

  expect(t.sends()).toEqual(['~']);
  expect(notices).toHaveLength(1);
  expect(notices[0]).toContain('Stopped: Autopilot.');
  expect(notices[0]).toContain('Triggers, timers and defensive plugins keep running.');
});

it('only clears the stack when nothing is running: no hold, no notice, and the rest still goes (E10)', async () => {
  resetEmergencyStopForTests();
  const t = setup();

  await t.type('~~recall');

  expect(steps).toEqual(['cancel-doAfter', 'send:~', 'send:recall']);
  expect(isEmergencyStopHeld()).toBe(false);
  expect(notices).toEqual([]);
});

it('still drops queued lines when nothing is running', async () => {
  resetEmergencyStopForTests();
  const t = setup();
  act(() => t.hook.result.current.setInputValue('#40north'));
  await act(async () => {
    t.hook.result.current.sendCommand();
  });
  steps.length = 0;

  await t.type('~~');

  expect(t.sends()).toEqual(['~']);
});

it('drops typed lines still waiting in the queue', async () => {
  const t = setup();
  act(() => t.hook.result.current.setInputValue('#40north'));
  await act(async () => {
    t.hook.result.current.sendCommand(); // queued, sent from a microtask
  });
  steps.length = 0;

  await t.type('~~');

  expect(t.sends()).toEqual(['~']);
});

it('works again while held, and Resume restarts nothing (E11, E13)', async () => {
  const t = setup();
  await t.type('~~');
  await t.type('~~flee');
  expect(t.sends()).toEqual(['~', '~', 'flee']);
  steps.length = 0;

  act(() => releaseEmergencyStop());

  expect(isEmergencyStopHeld()).toBe(false);
  expect(steps).toEqual([]);
});

it('uses a changed binding on the next line, with no reload (C8)', async () => {
  const t = setup();
  await t.type('hello');
  configure({ emergencyStopKey: '!!', clearStackCommand: '^' });
  steps.length = 0;

  await t.type('~~who');
  expect(isEmergencyStopHeld()).toBe(false);

  steps.length = 0;
  await t.type('!!who');
  expect(isEmergencyStopHeld()).toBe(true);
  expect(t.sends()).toEqual(['^', 'who']);
});

it('works with local prefixes turned off, and still splits the rest (E6)', async () => {
  configure({ enableLocalPrefixes: false });
  const t = setup();

  await t.type('~~flee;n');

  expect(isEmergencyStopHeld()).toBe(true);
  expect(t.sends()).toEqual(['~', 'flee', 'n']);
});

it('leaves a plain clear-stack line as it was: no stop, no hold (E18)', async () => {
  const t = setup();

  await t.type('~who');

  expect(steps).toEqual(['cancel-doAfter', 'send:~', 'send:who']);
  expect(isEmergencyStopHeld()).toBe(false);
  expect(notices).toEqual([]);
});

it('never writes the typed line to the console or the notice, as at a password prompt (E15)', async () => {
  const t = setup();

  await t.type('~~hunter2secret');

  const said = [...consoleSpies.flatMap((s) => s.mock.calls.flat().map(String)), ...notices];
  expect(said.filter((s) => s.includes('hunter2secret'))).toEqual([]);
});

it('keeps the hold through a disconnect and reconnect (C10)', async () => {
  const t = setup();
  await t.type('~~');

  act(() => {
    DispatchEvent('game:remote-server:close', {});
    DispatchEvent('game:remote-server:open', {});
  });

  expect(isEmergencyStopHeld()).toBe(true);
});

it('does nothing while not connected, like any typed line', async () => {
  const t = setup(false);

  await t.type('~~');

  expect(steps).toEqual([]);
  expect(isEmergencyStopHeld()).toBe(false);
});

it('keeps the line in the box when the player asked for that', async () => {
  configure({ keepInputAfterSend: true });
  const t = setup();

  await t.type('~~');

  expect(t.hook.result.current.inputValue).toBe('~~');
});
