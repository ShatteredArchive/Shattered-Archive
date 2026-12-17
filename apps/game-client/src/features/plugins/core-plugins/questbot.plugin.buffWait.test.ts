// The quest bot runs its start alias (the buff script) and waits for whatever that alias held the automation for, then walks.
// A stop, a fight, a disconnect or a new cycle drops the wait, so a late release cannot bring the bot back (RUNLOOP-07).
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import {
  AUTOMATION_HOLD_EVENT,
  AUTOMATION_RELEASE_EVENT,
  DEFAULT_HOLD_TIMEOUT_MS,
  hasAutomationHolds,
  resetAutomationWaitForTests,
} from '../../automationWait/automationWait';
import { resetEmergencyStopForTests } from '../../emergencyStop/emergencyStop';
import { createQuestBotPlugin } from './questbot.plugin';

const hold = (key = 'buffs', label = 'buffs') =>
  window.dispatchEvent(new CustomEvent(AUTOMATION_HOLD_EVENT, { detail: { key, label } }));
const release = (cancelled = false, key = 'buffs') =>
  window.dispatchEvent(new CustomEvent(AUTOMATION_RELEASE_EVENT, { detail: { key, cancelled } }));

function setup(opts: { startAlias?: string; aliasHolds?: boolean } = {}) {
  const startAlias = opts.startAlias ?? 'buffskn';
  const aliasHolds = opts.aliasHolds ?? true;
  const executeAlias = jest.fn((name: string) => {
    if (aliasHolds && name === startAlias) hold();
    return true;
  });
  (window as any).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn(), executeAlias },
  };

  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, startAlias };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const handlers = new Map<string, () => void>();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => handlers.delete(name);
    },
  } as unknown as PluginRuntimeApi;

  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const fighting = (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } });
  const lines = () => writeTerminal.mock.calls.map((c) => String(c[0]));
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const status = () => {
    alias('pq status');
    return lines().at(-1)!;
  };
  plugin.onEnable?.(api);

  return { plugin, api, alias, fighting, lines, sent, status, executeAlias, handlers, cfg, sendCommand };
}

beforeEach(() => {
  jest.useFakeTimers();
  resetAutomationWaitForTests();
  resetEmergencyStopForTests();
});
afterEach(() => {
  resetAutomationWaitForTests();
  jest.useRealTimers();
  delete (window as any).__SA_RUNTIME__;
});

it('runs the start alias, sends nothing while the alias holds the automation, and walks when it is released', () => {
  const bot = setup();

  bot.alias('pq start');

  expect(bot.executeAlias).toHaveBeenCalledWith('buffskn');
  expect(bot.sent()).toEqual([]);
  expect(bot.status()).toContain('state=');
  expect(bot.status()).toContain('buffing');
  expect(bot.lines().some((l) => l.includes('Waiting for buffs to finish'))).toBe(true);

  jest.advanceTimersByTime(60_000);
  expect(bot.sent()).toEqual([]);

  release();

  expect(bot.sent()).toContain('recall');
  expect(bot.sent().at(-1)).toBe('pq request find');
  expect(bot.status()).toContain('capturing');
});

it('names every hold it is waiting for, and waits for the last', () => {
  const bot = setup();
  bot.executeAlias.mockImplementation((name: string) => {
    if (name === 'buffskn') {
      hold('buffs', 'buffs');
      hold('cure', 'healing');
    }
    return true;
  });

  bot.alias('pq start');
  expect(bot.lines().some((l) => l.includes('Waiting for buffs, healing to finish'))).toBe(true);

  release(false, 'buffs');
  expect(bot.sent()).toEqual([]);
  release(false, 'cure');
  expect(bot.sent().at(-1)).toBe('pq request find');
});

it('walks at once when the start alias holds nothing, as before', () => {
  const bot = setup({ aliasHolds: false });

  bot.alias('pq start');

  expect(bot.executeAlias).toHaveBeenCalledWith('buffskn');
  expect(bot.sent().at(-1)).toBe('pq request find');
  expect(bot.lines().some((l) => l.includes('Waiting for'))).toBe(false);
});

it('walks at once with no start alias at all', () => {
  const bot = setup({ startAlias: '' });

  bot.alias('pq start');

  expect(bot.executeAlias).not.toHaveBeenCalled();
  expect(bot.sent().at(-1)).toBe('pq request find');
});

it('stops, and says so, when the buffs were cancelled: it does not walk off half buffed', () => {
  const bot = setup();
  bot.alias('pq start');

  release(true);

  expect(bot.sent()).toEqual([]);
  expect(bot.lines().some((l) => l.includes('The buffs were cancelled') && l.includes('pq start'))).toBe(true);
  expect(bot.status()).toContain('running={Wfalse');
  jest.advanceTimersByTime(600_000);
  expect(bot.sent()).toEqual([]);
});

it('carries on with a warning when the hold timed out', () => {
  const bot = setup();
  bot.alias('pq start');

  jest.advanceTimersByTime(DEFAULT_HOLD_TIMEOUT_MS);

  expect(hasAutomationHolds()).toBe(false);
  expect(bot.lines().some((l) => l.includes('did not report done in time'))).toBe(true);
  expect(bot.sent().at(-1)).toBe('pq request find');
});

it('pq stop drops the wait: a later release or timeout sends nothing (RUNLOOP-07)', () => {
  const bot = setup();
  bot.alias('pq start');

  bot.alias('pq stop');
  release();
  jest.advanceTimersByTime(DEFAULT_HOLD_TIMEOUT_MS);

  expect(bot.sent()).toEqual([]);
  expect(bot.status()).toContain('idle');
});

it('the emergency stop counts the waiting bot as running, stops it, and a late release sends nothing', () => {
  const bot = setup();
  bot.alias('pq start');

  expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(true);
  release();
  jest.advanceTimersByTime(DEFAULT_HOLD_TIMEOUT_MS);

  expect(bot.sent()).toEqual([]);
});

it('a dropped connection stops a waiting bot and a late release sends nothing', () => {
  const bot = setup();
  bot.alias('pq start');

  bot.handlers.get('game:remote-server:close')!();
  release();

  expect(bot.lines().some((l) => l.includes('Connection lost'))).toBe(true);
  expect(bot.sent()).toEqual([]);
});

it('a fight during the wait drops it: the release sends nothing, and the cycle (and the buffs) start again after the fight', () => {
  const bot = setup();
  bot.alias('pq start');
  expect(bot.executeAlias).toHaveBeenCalledTimes(1);

  bot.fighting(true);
  release();
  expect(bot.sent()).toEqual([]);

  bot.fighting(false);
  jest.advanceTimersByTime(30_000);

  expect(bot.executeAlias).toHaveBeenCalledTimes(2);
  expect(bot.sent()).toEqual([]); // waiting again, for the buffs of the new cycle
  release();
  expect(bot.sent().at(-1)).toBe('pq request find');
});

it('a PK interrupt while waiting stops the bot for good', () => {
  const bot = setup();
  bot.alias('pq start');

  bot.plugin.onEvent!(bot.api, { name: 'shatteredarchive:raw-data', payload: { rawText: 'Help!  I am being attacked by Someone!' } });
  release();

  expect(bot.sent()).toEqual([]);
  expect(bot.lines().some((l) => l.includes('PK interrupt'))).toBe(true);
});

it('a second cycle while still waiting replaces the first wait instead of walking twice', () => {
  const bot = setup();
  bot.cfg.autoRestart = true;
  bot.alias('pq start');

  bot.plugin.onEvent!(bot.api, { name: 'shatteredarchive:raw-data', payload: { rawText: 'You can now quest again.' } });
  release();

  expect(bot.sent().filter((c) => c === 'pq request find')).toHaveLength(1);
});
