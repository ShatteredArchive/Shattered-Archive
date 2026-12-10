// Typed "~" (clear the stack) and "~~" (emergency stop) tell scripts through shatteredarchive:clear-stack, before the clear command is
// sent, so a script can drop its own queued work. A plain line says nothing.
import { act, renderHook } from '@testing-library/react';
import { CLEAR_STACK_EVENT } from '../features/automationWait/automationWait';
import { resetEmergencyStopForTests } from '../features/emergencyStop/emergencyStop';
import { ListenEvent } from '../features/event-emitter/event-dispatcher';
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

let stopListening: () => void;

beforeEach(() => {
  steps.length = 0;
  window.localStorage.clear();
  resetEmergencyStopForTests();
  stopListening = ListenEvent<{ emergency: boolean }>(
    CLEAR_STACK_EVENT,
    (p) => steps.push(`clear-stack:${p.emergency}`),
    { key: 'useGameCommand.clearStack.test' },
  );
});

afterEach(() => stopListening());

async function type(text: string) {
  const hook = renderHook(() => useGameCommand({ sendRaw: () => {}, isConnected: true }));
  act(() => hook.result.current.setInputValue(text));
  await act(async () => {
    hook.result.current.sendCommand();
  });
}

it('a typed ~ tells scripts first, then clears and sends the clear command', async () => {
  await type('~');

  expect(steps).toEqual(['cancel-doAfter', 'clear-stack:false', 'send:~']);
});

it('a typed ~ with more after it tells scripts once, and the rest still goes', async () => {
  await type('~who');

  expect(steps).toEqual(['cancel-doAfter', 'clear-stack:false', 'send:~', 'send:who']);
});

it('the emergency stop tells scripts too, marked as an emergency', async () => {
  await type('~~');

  expect(steps.filter((s) => s.startsWith('clear-stack'))).toEqual(['clear-stack:true']);
  expect(steps.indexOf('clear-stack:true')).toBeLessThan(steps.indexOf('send:~'));
});

it('a plain line says nothing to scripts', async () => {
  await type('say hello ~ there');

  expect(steps.filter((s) => s.startsWith('clear-stack'))).toEqual([]);
  expect(steps).toEqual(['send:say hello ~ there']);
});
