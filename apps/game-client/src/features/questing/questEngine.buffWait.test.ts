// The quest bot runs its start alias (the buff script) and waits for whatever that alias held the automation for, then walks.
// A stop, a fight, a disconnect or a new cycle drops the wait, so a late release cannot bring the bot back (RUNLOOP-07).
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import {
  AUTOMATION_HOLD_EVENT,
  AUTOMATION_RELEASE_EVENT,
  DEFAULT_HOLD_TIMEOUT_MS,
  hasAutomationHolds,
  resetAutomationWaitForTests,
} from '../automationWait/automationWait';
import { sharedCommandLog } from '../autoleveling/autoleveling-queue';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { createQuestBotPlugin } from './questEngineTestKit';

const hold = (key = 'buffs', label = 'buffs') =>
  window.dispatchEvent(new CustomEvent(AUTOMATION_HOLD_EVENT, { detail: { key, label } }));
const release = (cancelled = false, key = 'buffs') =>
  window.dispatchEvent(new CustomEvent(AUTOMATION_RELEASE_EVENT, { detail: { key, cancelled } }));

function setup(opts: { startAlias?: string; aliasHolds?: boolean; sentSignal?: boolean } = {}) {
  const startAlias = opts.startAlias ?? 'buffskn';
  const aliasHolds = opts.aliasHolds ?? true;
  // the host's signal for every line that really reaches the game (a start alias's own casts included)
  const sentListeners = new Set<(text: string) => void>();
  const emitSent = (text: string) => [...sentListeners].forEach((listener) => listener(text));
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
    ...(opts.sentSignal
      ? {
          onCommandSent: (listener: (text: string) => void) => {
            sentListeners.add(listener);
            return () => void sentListeners.delete(listener);
          },
        }
      : {}),
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => handlers.delete(name);
    },
  } as unknown as PluginRuntimeApi;

  const alias = (cmd: string) => plugin.onAlias!(api, cmd);
  const prompt = () => plugin.onEvent!(api, { name: 'game:char-data', payload: {} });
  const line = (text: string) =>
    plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${text}\r\n` } });
  const fighting = (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } });
  const lines = () => writeTerminal.mock.calls.map((c) => String(c[0]));
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const status = () => {
    alias('pq status');
    return lines().at(-1)!;
  };
  plugin.onEnable?.(api);

  return { plugin, api, alias, fighting, lines, sent, status, executeAlias, handlers, cfg, sendCommand, emitSent, prompt, line };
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

  bot.plugin.onEvent!(bot.api, {
    name: 'shatteredarchive:raw-data',
    payload: { rawText: 'Help!  I am being attacked by Someone!' },
  });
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

it('says so when no alias matches the start alias name, instead of skipping the buffs silently', () => {
  const bot = setup({ aliasHolds: false });
  bot.executeAlias.mockReturnValue(false);
  bot.alias('pq start');
  expect(bot.executeAlias).toHaveBeenCalledWith('buffskn');
  expect(bot.lines().some((l) => l.includes('"buffskn" matches no alias'))).toBe(true);
});

describe('waiting for a start alias that casts without saying so', () => {
  const WORTH = 'Your current worth: 100 gold';

  /** An alias like a buff script: it sends lines (as the game receives them) but never holds the automation. */
  function castingAlias(lines: string[]) {
    const bot = setup({ aliasHolds: false, sentSignal: true });
    bot.executeAlias.mockImplementation(() => {
      for (const line of lines) bot.emitSent(line);
      return true;
    });
    return bot;
  }

  it('asks the game whether it is through the alias, once the alias has been quiet, and walks only when the game answers (E1)', () => {
    const bot = castingAlias(['c armor', 'c shield', 'c stone']);
    bot.alias('pq start');
    expect(bot.sent()).toEqual([]);
    expect(bot.status()).toContain('buffing');
    expect(bot.lines().some((l) => l.includes('Waiting for the start alias to finish'))).toBe(true);

    // a tick prompt and another sender's line arrive while the casts are still queued: neither says the game is through
    bot.prompt();
    jest.advanceTimersByTime(2_000);
    bot.prompt();
    bot.line('A voice from the heavens booms something.');
    expect(bot.sent()).toEqual([]); // not quiet for long enough yet
    jest.advanceTimersByTime(1_000);
    expect(bot.sent()).toEqual(['worth']); // the sentinel, and nothing else
    for (let i = 0; i < 30; i++) {
      bot.prompt();
      jest.advanceTimersByTime(2_000);
    }
    expect(bot.sent()).toEqual(['worth']); // however many prompts came, the game has not answered
    expect(bot.status()).toContain('buffing');

    bot.line(WORTH); // the game reached the sentinel: everything before it is done
    expect(bot.sent()).toContain('recall');
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('asks again when the alias sent more lines behind the sentinel (a script that casts after it saw the affects)', () => {
    const bot = setup({ aliasHolds: false, sentSignal: true });
    bot.executeAlias.mockImplementation(() => {
      bot.emitSent('a');
      return true;
    });
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    expect(bot.sent()).toEqual(['worth']);
    bot.line('You are affected by: nothing.'); // the answer to `a`, which sets the script off
    bot.emitSent('c armor');
    bot.emitSent('c shield');
    bot.line(WORTH); // the sentinel was answered, but it was queued before the casts
    expect(bot.sent()).toEqual(['worth', 'worth']);
    jest.advanceTimersByTime(60_000);
    expect(bot.sent().at(-1)).toBe('worth');
    bot.line(WORTH);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('does not take the bot\'s own sentinel for a line of the alias', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    bot.emitSent('worth'); // the host reports the sentinel it sent, as the live app does
    bot.line(WORTH);
    expect(bot.sent().filter((c) => c === 'worth')).toEqual(['worth']);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('sends no sentinel and goes on after the quiet time when the alias sent nothing at all (E16)', () => {
    const bot = castingAlias([]);
    bot.alias('pq start');
    jest.advanceTimersByTime(2_000);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1_000);
    expect(bot.sent()).not.toContain('worth');
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('says so and goes on, with no sentinel, when the alias never stops sending', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    for (let t = 0; t < 61; t++) {
      jest.advanceTimersByTime(2_000);
      bot.emitSent('a');
    }
    expect(bot.lines().some((l) => l.includes('did not go quiet in time'))).toBe(true);
    expect(bot.sent()).not.toContain('worth');
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('says so and goes on when the game never answers the sentinel, after three minutes (E3)', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    expect(bot.sent()).toEqual(['worth']);
    jest.advanceTimersByTime(179_000);
    expect(bot.sent()).toEqual(['worth']);
    expect(bot.lines().some((l) => l.includes('did not go quiet in time'))).toBe(false);
    jest.advanceTimersByTime(2_000);
    expect(bot.lines().some((l) => l.includes('did not go quiet in time'))).toBe(true);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('does not wait when the host cannot see the lines sent, or when the alias holds the automation itself', () => {
    const unseen = setup({ aliasHolds: false });
    unseen.alias('pq start');
    expect(unseen.sent().at(-1)).toBe('pq request find');

    const holding = setup({ aliasHolds: true, sentSignal: true });
    holding.alias('pq start');
    expect(holding.lines().some((l) => l.includes('Waiting for buffs to finish'))).toBe(true);
    expect(holding.lines().some((l) => l.includes('Waiting for the start alias to finish'))).toBe(false);
  });

  it('drops the wait on a stop, so nothing is sent afterwards', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.prompt();
    jest.advanceTimersByTime(130_000);
    expect(bot.sent()).toEqual([]);
  });

  it('drops the sentinel on a stop: the late answer and the ceiling send nothing (E4, E8)', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    expect(bot.sent()).toEqual(['worth']);
    bot.alias('pq stop');
    bot.line(WORTH);
    jest.advanceTimersByTime(200_000);
    expect(bot.sent()).toEqual(['worth']);
    expect(bot.lines().some((l) => l.includes('did not go quiet in time'))).toBe(false);
  });

  it('counts the bot as running while the sentinel is out, and the emergency stop ends it (E7)', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(true);
    bot.line(WORTH);
    jest.advanceTimersByTime(200_000);
    expect(bot.sent()).toEqual(['worth']);
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(false); // nothing left to stop
  });

  it('a dropped connection ends the wait for the sentinel, forgets the queued lag, and the late answer sends nothing (E6, E14)', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    window.dispatchEvent(new CustomEvent('shatteredarchive:command-sent', { detail: { text: 'c fly' } }));
    expect(sharedCommandLog().allowanceMs()).toBeGreaterThan(0);
    bot.handlers.get('game:remote-server:close')!();
    expect(sharedCommandLog().allowanceMs()).toBe(0);
    expect(bot.lines().some((l) => l.includes('Connection lost'))).toBe(true);
    bot.line(WORTH);
    jest.advanceTimersByTime(200_000);
    expect(bot.sent()).toEqual(['worth']);
  });

  it('drops the wait when a fight starts', () => {
    const bot = castingAlias(['c armor']);
    bot.alias('pq start');
    jest.advanceTimersByTime(3_000);
    bot.fighting(true); // the fight is still on, so the cycle does not restart
    bot.line(WORTH);
    jest.advanceTimersByTime(200_000);
    expect(bot.sent()).toEqual(['worth']);
  });

  it('does not wait for an alias that matches nothing, and says so', () => {
    const bot = setup({ aliasHolds: false, sentSignal: true });
    bot.executeAlias.mockImplementation(() => false);
    bot.alias('pq start');
    expect(bot.lines().some((l) => l.includes('matches no alias'))).toBe(true);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });
});

describe('what the bot says about the start alias', () => {
  it('names the alias it runs', () => {
    const bot = setup({ aliasHolds: false });
    bot.alias('pq start');
    expect(bot.lines().some((l) => l.includes('Start alias: buffskn'))).toBe(true);
  });

  it('says it again in the next run after a stop', () => {
    const bot = setup({ startAlias: '' });
    const notice = (l: string) => l.includes('No start alias is set');
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.alias('pq start');
    expect(bot.lines().filter(notice)).toHaveLength(2);
  });

  it('says once per run that none is set, and runs nothing', () => {
    const bot = setup({ startAlias: '' });
    bot.alias('pq start');
    const notice = (l: string) => l.includes('No start alias is set');
    expect(bot.lines().filter(notice)).toHaveLength(1);
    expect(bot.executeAlias).not.toHaveBeenCalled();
  });
});
