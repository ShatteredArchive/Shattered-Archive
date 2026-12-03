// The crafting helper under the emergency stop: the run is abandoned at once, and no late reply or timer sends again.
import { holdEmergencyStopForTests, resetEmergencyStopForTests, runAsScript } from '../../emergencyStop/emergencyStop';
import { SCORE_SPELL_948, SYS, alias, boot, reachCrafting, statusOf, type Harness } from './crafting-helper.test-harness';

const stop = (h: Harness) => h.plugin.onEmergencyStop!(h.mock.api);

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  resetEmergencyStopForTests();
  (window as any).__SA_IDENTITY__ = { characterName: 'testchar' };
});
afterEach(() => {
  jest.useRealTimers();
  delete (window as any).__SA_IDENTITY__;
});

it('abandons a craft in flight at once, sends nothing, and ignores the replies that arrive afterwards (C4, E8)', () => {
  const h = boot();
  reachCrafting(h);
  expect(h.mock.sent.some((c) => c.startsWith('craft'))).toBe(true);
  const sentAtStop = h.mock.sent.length;

  expect(stop(h)).toBe(true);
  for (const line of Object.values(SYS)) h.mock.feedLine(line);
  h.mock.feedLine(SCORE_SPELL_948);
  jest.advanceTimersByTime(600_000);

  expect(h.mock.sent).toHaveLength(sentAtStop);
  expect(statusOf(h)).toContain('state=idle');
  expect(h.mock.terminalWrites.some((w) => w.includes('Emergency stop'))).toBe(true);
});

it('does not wait for the current step, unlike the stop command', () => {
  const h = boot();
  alias(h, 'crafthelper improve spellcraft start'); // waiting for the score reply

  stop(h);

  expect(statusOf(h)).toContain('state=idle');
});

it('clears an errored run without reporting that something was running', () => {
  const h = boot({ maxCommandsPerWindow: 20, maxConsecutiveFailures: 1000 });
  reachCrafting(h);
  for (let i = 0; i < 40; i++) {
    h.mock.feedLine(SYS.noLoss); // fails until the command rate limit stops the run with an error
    jest.advanceTimersByTime(100);
  }
  expect(statusOf(h)).toContain('state=error_stopped');

  expect(stop(h)).toBe(false);

  expect(statusOf(h)).toContain('state=idle');
});

/** A normal stop ends the step and goes idle, then returns the pulled materials one timed put at a time. */
function intoPutBack(h: Harness) {
  reachCrafting(h);
  alias(h, 'crafthelper improve stop');
  h.mock.feedLine(SYS.noLoss);
  expect(statusOf(h)).toContain('state=idle');
}

it('cancels the put-back a normal stop left running, and says so (C4)', () => {
  const control = boot();
  intoPutBack(control);
  const before = control.mock.sent.length;
  jest.advanceTimersByTime(60_000);
  expect(control.mock.sent.slice(before).some((c) => c.startsWith('put '))).toBe(true); // it does send by itself

  const h = boot();
  intoPutBack(h);
  const sentAtStop = h.mock.sent.length;

  expect(stop(h)).toBe(true);
  jest.advanceTimersByTime(60_000);

  expect(h.mock.sent).toHaveLength(sentAtStop);
  expect(h.mock.terminalWrites.some((w) => w.includes('check your inventory'))).toBe(true);
});

it('reports nothing when idle', () => {
  const h = boot();

  expect(stop(h)).toBe(false);
  expect(h.mock.sent).toEqual([]);
});

it.each(['crafthelper improve spellcraft start', 'crafthelper order start'])(
  'refuses "%s" from a script delayed command while held (E14)',
  (command) => {
    const h = boot();
    holdEmergencyStopForTests();

    expect(runAsScript(() => alias(h, command))).toBe(true);

    expect(h.mock.sent).toEqual([]);
    expect(h.mock.terminalWrites.filter((w) => w.includes('Not started: automation is stopped'))).toHaveLength(1);
    expect(statusOf(h)).toContain('state=idle');
  },
);

it('starts when the player types it while held (E14)', () => {
  const h = boot();
  holdEmergencyStopForTests();

  alias(h, 'crafthelper improve spellcraft start');

  expect(h.mock.sent.length).toBeGreaterThan(0);
  expect(statusOf(h)).not.toContain('state=idle');
});
