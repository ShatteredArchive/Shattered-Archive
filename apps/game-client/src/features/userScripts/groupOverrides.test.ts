// Group overrides: a group's on/off switch wins over each script's own `enabled` without rewriting it,
// everywhere the runtime decides whether a script is live.
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import {
  groupOverrideFor,
  isScriptEnabled,
  loadGroupOverrides,
  setGroupOverride,
  STORAGE_KEY_PREFIX_GROUP_OVERRIDES,
} from './groupOverridesStore';
import { shouldOmitLine } from './triggerOmitStore';
import { UserScriptRuntime } from './userScriptRuntime';
import type { AnyUserScript } from './types';

const KEY = `${STORAGE_KEY_PREFIX_GROUP_OVERRIDES}dsl-mud`;
const base = { language: 'text' as const, source: 'say hi' };

const trigger = (enabled: boolean, extra: object = {}): AnyUserScript => ({
  ...base,
  id: 't1',
  name: 't',
  kind: 'trigger',
  enabled,
  group: 'combat/defense',
  eventName: 'test:group-override',
  matchText: 'rat',
  ...extra,
});
const alias = (enabled: boolean): AnyUserScript => ({
  ...base,
  id: 'a1',
  name: 'a',
  kind: 'alias',
  alias: 'go',
  enabled,
  group: 'travel',
});
const timer = (enabled: boolean): AnyUserScript => ({
  ...base,
  id: 'm1',
  name: 'm',
  kind: 'timer',
  intervalMs: 1000,
  enabled,
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
let runtimes: UserScriptRuntime[] = [];

function boot(scripts: AnyUserScript[]) {
  const sendCommand = jest.fn();
  const runtime = new UserScriptRuntime({ sendCommand });
  runtimes.push(runtime);
  runtime.setActiveConnectionId('dsl-mud');
  runtime.replaceAllScripts(scripts);
  return { runtime, sendCommand };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  runtimes.forEach((r) => r.clear());
  runtimes = [];
  jest.useRealTimers();
});

describe('groupOverridesStore', () => {
  it('saves per connection and kind, and clearing removes only that group', () => {
    setGroupOverride('dsl-mud', 'trigger', 'combat', 'off');
    setGroupOverride('dsl-mud', 'trigger', 'travel', 'on');
    setGroupOverride('dsl-mud', 'alias', 'combat', 'on');
    expect(loadGroupOverrides('dsl-mud')).toEqual({
      trigger: { combat: 'off', travel: 'on' },
      alias: { combat: 'on' },
    });
    expect(loadGroupOverrides('other')).toEqual({});

    setGroupOverride('dsl-mud', 'trigger', 'combat', null);
    expect(loadGroupOverrides('dsl-mud').trigger).toEqual({ travel: 'on' });
  });

  it('ignores unreadable storage and unknown values', () => {
    window.localStorage.setItem(KEY, '{nope');
    expect(loadGroupOverrides('dsl-mud')).toEqual({});
    window.localStorage.setItem(KEY, JSON.stringify({ trigger: { a: 'maybe' }, timer: { b: 'on' } }));
    expect(loadGroupOverrides('dsl-mud')).toEqual({ timer: { b: 'on' } });
  });

  it('keeps the earlier value when storage refuses the write', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    setGroupOverride('dsl-mud', 'trigger', 'combat', 'off');
    setItem.mockRestore();
    error.mockRestore();
    expect(loadGroupOverrides('dsl-mud')).toEqual({});
  });

  it('lets the outermost switched group decide for everything inside it', () => {
    const t = trigger(true);
    expect(groupOverrideFor(t, {})).toBeNull();
    expect(groupOverrideFor(t, { trigger: { other: 'off' } })).toBeNull();
    expect(groupOverrideFor(t, { trigger: { 'combat/defense': 'off' } })).toBe('off');
    expect(groupOverrideFor(t, { trigger: { combat: 'on', 'combat/defense': 'off' } })).toBe('on');
    expect(isScriptEnabled(trigger(false), { trigger: { combat: 'on' } })).toBe(true);
    expect(isScriptEnabled(trigger(false), {})).toBe(false);
  });

  it('reads the group delimiters the same way the list does, and groups no group as Ungrouped', () => {
    expect(groupOverrideFor(trigger(true, { group: 'combat :: defense' }), { trigger: { combat: 'off' } })).toBe('off');
    expect(groupOverrideFor(trigger(true, { group: 'combat>defense' }), { trigger: { 'combat/defense': 'off' } })).toBe(
      'off',
    );
    expect(groupOverrideFor(timer(true), { timer: { Ungrouped: 'off' } })).toBe('off');
    expect(groupOverrideFor(trigger(true, { group: ' / ' }), { trigger: { Ungrouped: 'off' } })).toBe('off');
  });
});

describe('UserScriptRuntime with group overrides', () => {
  const fire = async () => {
    DispatchEvent('test:group-override', { text: 'a rat' });
    await flush();
  };

  it('turns a trigger off and back on while its own setting stays as it was', async () => {
    const script = trigger(true);
    const { sendCommand } = boot([script]);

    setGroupOverride('dsl-mud', 'trigger', 'combat', 'off');
    await fire();
    expect(sendCommand).not.toHaveBeenCalled();

    setGroupOverride('dsl-mud', 'trigger', 'combat', null);
    await fire();
    expect(sendCommand).toHaveBeenCalledWith('say hi');
    expect(script.enabled).toBe(true);
  });

  it('runs a disabled trigger, and omits its line, when the group is switched on', async () => {
    const { sendCommand } = boot([trigger(false, { omitFromOutput: true })]);
    expect(shouldOmitLine('test:group-override', 'a rat')).toBe(false);

    setGroupOverride('dsl-mud', 'trigger', 'combat', 'on');
    expect(shouldOmitLine('test:group-override', 'a rat')).toBe(true);
    await fire();
    expect(sendCommand).toHaveBeenCalledWith('say hi');
  });

  it('applies a saved override to scripts loaded afterwards', () => {
    setGroupOverride('dsl-mud', 'alias', 'travel', 'off');
    const { runtime, sendCommand } = boot([alias(true)]);

    expect(runtime.executeAlias('go')).toBe(false);
    expect(sendCommand).toHaveBeenCalledWith('go');
  });

  it('stops the next trigger of the same line when an earlier one gets its group switched off', async () => {
    const first = trigger(true, { id: 'first', group: 'a', source: 'say one' });
    const second = trigger(true, { id: 'second', group: 'b', source: 'say two' });
    const { sendCommand } = boot([first, second]);
    sendCommand.mockImplementation(() => setGroupOverride('dsl-mud', 'trigger', 'b', 'off'));

    await fire();

    expect(sendCommand.mock.calls).toEqual([['say one']]);
  });

  it('reads the overrides of the connection whose scripts it loads from storage', () => {
    setGroupOverride('custom-1', 'alias', 'travel', 'off');
    window.localStorage.setItem('shatteredArchive.userScripts.custom-1', JSON.stringify([alias(true)]));
    const { runtime } = boot([]);

    runtime.replaceAllScripts(runtime.loadScriptsFromStorage('custom-1'));

    expect(runtime.executeAlias('go')).toBe(false);
  });

  it('ignores a change made for another connection', () => {
    const { runtime } = boot([alias(true)]);
    setGroupOverride('custom-1', 'alias', 'travel', 'off');
    expect(runtime.executeAlias('go')).toBe(true);
  });

  it('runs a disabled alias when its group is switched on', async () => {
    const { runtime, sendCommand } = boot([alias(false)]);
    setGroupOverride('dsl-mud', 'alias', 'travel', 'on');

    expect(runtime.executeAlias('go')).toBe(true);
    await flush();
    expect(sendCommand).toHaveBeenCalledWith('say hi');
  });

  it.each([
    ['off', true, 0],
    ['on', false, 1],
  ] as const)('timers: switched %s over enabled=%s fire %i time(s)', async (value, enabled, times) => {
    jest.useFakeTimers({ now: 0 });
    const { runtime, sendCommand } = boot([timer(enabled)]);
    setGroupOverride('dsl-mud', 'timer', 'Ungrouped', value);

    runtime.tickTimers();
    jest.setSystemTime(1500);
    runtime.tickTimers();
    await jest.advanceTimersByTimeAsync(0);

    expect(sendCommand).toHaveBeenCalledTimes(times);
  });
});
