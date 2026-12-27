// A user timer script announces itself before it runs, so automation that walks can tell a stall it caused from one the map caused.
import { ListenEvent } from '../event-emitter/event-dispatcher';
import { UserScriptRuntime } from './userScriptRuntime';
import { USER_TIMER_FIRED_EVENT } from './userTimerEvent';
import type { AnyUserScript } from './types';

const timer = (id: string, name: string, enabled: boolean, extra: object = {}): AnyUserScript => ({
  id,
  name,
  kind: 'timer',
  language: 'text',
  source: 'look',
  intervalMs: 1000,
  enabled,
  ...extra,
});

let runtime: UserScriptRuntime;
let fired: Array<{ id: string; name: string; group?: string; intervalMs: number; at: number }>;
let order: string[];
let stop: () => void;

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
  window.localStorage.clear();
  fired = [];
  order = [];
  stop = ListenEvent<(typeof fired)[number]>(
    USER_TIMER_FIRED_EVENT,
    (payload) => {
      fired.push(payload);
      order.push('event');
    },
    { key: 'timerEvent.test' },
  );
});

afterEach(() => {
  stop();
  runtime.clear();
  jest.useRealTimers();
});

function boot(scripts: AnyUserScript[]) {
  const sendCommand = jest.fn(() => order.push('command'));
  runtime = new UserScriptRuntime({ sendCommand });
  runtime.setActiveConnectionId('dsl-mud');
  runtime.replaceAllScripts(scripts);
  return { sendCommand };
}

it('dispatches the event with the timer\'s name, group and interval when it fires, before the script sends anything', async () => {
  const { sendCommand } = boot([timer('m1', 'food', true, { group: 'upkeep' })]);

  runtime.tickTimers(); // the first tick starts the clock
  expect(fired).toEqual([]);
  jest.setSystemTime(1500);
  runtime.tickTimers();
  await jest.advanceTimersByTimeAsync(0);

  expect(fired).toEqual([{ id: 'm1', name: 'food', group: 'upkeep', intervalMs: 1000, at: 1500 }]);
  expect(sendCommand).toHaveBeenCalledWith('look');
  expect(order).toEqual(['event', 'command']);
});

it('says nothing for a timer that is off or not yet due', async () => {
  boot([timer('m1', 'off one', false), timer('m2', 'waiting', true)]);

  runtime.tickTimers();
  jest.setSystemTime(500);
  runtime.tickTimers();
  await jest.advanceTimersByTimeAsync(0);

  expect(fired).toEqual([]);
});
