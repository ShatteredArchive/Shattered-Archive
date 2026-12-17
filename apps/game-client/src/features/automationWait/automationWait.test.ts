import {
  AUTOMATION_HOLD_EVENT,
  AUTOMATION_RELEASE_EVENT,
  DEFAULT_HOLD_TIMEOUT_MS,
  MAX_HOLD_TIMEOUT_MS,
  automationHoldLabels,
  hasAutomationHolds,
  holdAutomation,
  releaseAutomation,
  resetAutomationWaitForTests,
  whenAutomationClear,
} from './automationWait';

const hold = (detail: object) => window.dispatchEvent(new CustomEvent(AUTOMATION_HOLD_EVENT, { detail }));
const release = (detail: object) => window.dispatchEvent(new CustomEvent(AUTOMATION_RELEASE_EVENT, { detail }));

beforeEach(() => {
  jest.useFakeTimers();
  resetAutomationWaitForTests();
});
afterEach(() => {
  resetAutomationWaitForTests();
  jest.useRealTimers();
});

it('calls the waiter at once when nothing is held, and the drop function is harmless', () => {
  const done = jest.fn();
  const drop = whenAutomationClear(done);
  expect(done).toHaveBeenCalledTimes(1);
  expect(done).toHaveBeenCalledWith({ cancelled: false, timedOut: false });
  expect(() => drop()).not.toThrow();
});

it('holds from a script event, names them, and waits until the last one is released', () => {
  hold({ key: 'buffs', label: 'buffs' });
  hold({ key: 'cure', label: 'healing' });
  expect(hasAutomationHolds()).toBe(true);
  expect(automationHoldLabels()).toEqual(['buffs', 'healing']);

  const done = jest.fn();
  whenAutomationClear(done);
  expect(done).not.toHaveBeenCalled();

  release({ key: 'buffs' });
  expect(done).not.toHaveBeenCalled();
  expect(automationHoldLabels()).toEqual(['healing']);

  release({ key: 'cure' });
  expect(done).toHaveBeenCalledTimes(1);
  expect(done).toHaveBeenCalledWith({ cancelled: false, timedOut: false });
  expect(hasAutomationHolds()).toBe(false);
});

it('reports a cancelled release, and forgets it for the next wait', () => {
  const first = jest.fn();
  hold({ key: 'buffs' });
  whenAutomationClear(first);
  release({ key: 'buffs', cancelled: true });
  expect(first).toHaveBeenCalledWith({ cancelled: true, timedOut: false });

  const second = jest.fn();
  hold({ key: 'buffs' });
  whenAutomationClear(second);
  release({ key: 'buffs' });
  expect(second).toHaveBeenCalledWith({ cancelled: false, timedOut: false });
});

it('a cancelled release counts even when another hold ends cleanly after it', () => {
  hold({ key: 'a' });
  hold({ key: 'b' });
  const done = jest.fn();
  whenAutomationClear(done);
  release({ key: 'a', cancelled: true });
  release({ key: 'b' });
  expect(done).toHaveBeenCalledWith({ cancelled: true, timedOut: false });
});

it('a hold that is never released ends by itself after its timeout and says so', () => {
  hold({ key: 'buffs', timeoutMs: 5_000 });
  const done = jest.fn();
  whenAutomationClear(done);
  jest.advanceTimersByTime(4_999);
  expect(done).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(done).toHaveBeenCalledWith({ cancelled: false, timedOut: true });
  expect(hasAutomationHolds()).toBe(false);
});

it('uses the default timeout for a missing or bad one, and never more than the maximum', () => {
  for (const timeoutMs of [undefined, 0, -5, 'soon', NaN]) {
    resetAutomationWaitForTests();
    hold({ key: 'k', timeoutMs });
    jest.advanceTimersByTime(DEFAULT_HOLD_TIMEOUT_MS - 1);
    expect(hasAutomationHolds()).toBe(true);
    jest.advanceTimersByTime(1);
    expect(hasAutomationHolds()).toBe(false);
  }
  resetAutomationWaitForTests();
  hold({ key: 'k', timeoutMs: MAX_HOLD_TIMEOUT_MS * 10 });
  jest.advanceTimersByTime(MAX_HOLD_TIMEOUT_MS - 1);
  expect(hasAutomationHolds()).toBe(true);
  jest.advanceTimersByTime(1);
  expect(hasAutomationHolds()).toBe(false);
});

it('holding the same key again restarts its timer instead of stacking a second hold', () => {
  holdAutomation('buffs', 'buffs', 10_000);
  jest.advanceTimersByTime(8_000);
  holdAutomation('buffs', 'buffs', 10_000);
  jest.advanceTimersByTime(8_000);
  expect(hasAutomationHolds()).toBe(true);
  expect(automationHoldLabels()).toEqual(['buffs']);
  jest.advanceTimersByTime(2_000);
  expect(hasAutomationHolds()).toBe(false);
});

it('a dropped wait is never called, even by a later release (a stopped job stays stopped)', () => {
  hold({ key: 'buffs' });
  const done = jest.fn();
  const drop = whenAutomationClear(done);
  drop();
  release({ key: 'buffs' });
  jest.advanceTimersByTime(MAX_HOLD_TIMEOUT_MS);
  expect(done).not.toHaveBeenCalled();
});

it('ignores a hold with no key, a release nobody holds, and a release with no detail', () => {
  hold({});
  hold({ key: '   ' });
  expect(hasAutomationHolds()).toBe(false);
  release({ key: 'nobody', cancelled: true });
  window.dispatchEvent(new CustomEvent(AUTOMATION_RELEASE_EVENT));
  window.dispatchEvent(new CustomEvent(AUTOMATION_HOLD_EVENT));
  expect(hasAutomationHolds()).toBe(false);

  // a stray cancelled release must not leak into the next wait
  const done = jest.fn();
  hold({ key: 'x' });
  whenAutomationClear(done);
  release({ key: 'x' });
  expect(done).toHaveBeenCalledWith({ cancelled: false, timedOut: false });
});

it('the functions themselves ignore a blank key and a release nobody holds', () => {
  holdAutomation('   ', 'blank');
  expect(hasAutomationHolds()).toBe(false);

  const done = jest.fn();
  holdAutomation('real', 'real hold');
  whenAutomationClear(done);
  releaseAutomation('not-held', true);
  releaseAutomation('', true);

  expect(done).not.toHaveBeenCalled();
  expect(automationHoldLabels()).toEqual(['real hold']);

  releaseAutomation('real');
  expect(done).toHaveBeenCalledWith({ cancelled: false, timedOut: false });
});

it('a waiter that throws does not stop the others', () => {
  hold({ key: 'x' });
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const bad = jest.fn(() => {
    throw new Error('boom');
  });
  const good = jest.fn();
  whenAutomationClear(bad);
  whenAutomationClear(good);
  releaseAutomation('x');
  expect(bad).toHaveBeenCalled();
  expect(good).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

it('a re-import installs the listeners again without handling one event twice', async () => {
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const again = require('./automationWait') as typeof import('./automationWait');
    again.resetAutomationWaitForTests();
    hold({ key: 'twice' });
    expect(again.automationHoldLabels()).toEqual(['twice']);
    again.resetAutomationWaitForTests();
  });
});
