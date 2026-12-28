// The quest bot's start alias over a simulated game that works through the commands in order (autoleveling-queue.testkit.ts): the alias sends a burst
// of casts, the game answers them one by one, and ticks and channel lines arrive in between. The bot may go on only when the game has answered the
// sentinel it sent after the alias's last line (RUNLOOP-16). Names and numbers come from no real character.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { __resetSharedCommandLogForTests } from '../autoleveling/autoleveling-queue';
import { createGameQueueSim, type GameQueueSim } from '../autoleveling/autoleveling-queue.testkit';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { createQuestBotPlugin } from './questEngineTestKit';

const CAST_MS = 3_100;

function rig(scale: number, casts: number, failIndex: number | null = null) {
  (window as any).__SA_RUNTIME__ = {
    runtime: {
      getAllScripts: () => [],
      upsertScript: jest.fn(),
      cancelDoAfterTimers: jest.fn(),
      executeAlias: () => {
        for (let i = 0; i < casts; i++) sim.send("c 'sanctuary'");
        return true;
      },
    },
  };
  const t0 = Date.now();
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, startAlias: 'buffskn' };
  const listeners = new Set<(text: string) => void>();
  const stamps: Array<{ cmd: string; at: number }> = [];
  const lines: string[] = [];
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand: (cmd: string) => {
      stamps.push({ cmd, at: Date.now() - t0 }); // milliseconds since the start
      sim.send(cmd, false); // the test kit's host announces it, as the live app does
    },
    writeTerminal: (text: string) => void lines.push(String(text)),
    log: jest.fn(),
    onCommandSent: (listener: (text: string) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => handlers.delete(name);
    },
  } as unknown as PluginRuntimeApi;
  const handlers = new Map<string, () => void>();
  const sim: GameQueueSim = createGameQueueSim({
    scale,
    onLine: (text) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${text}\r\n` } }),
    onPrompt: () => plugin.onEvent!(api, { name: 'game:char-data', payload: {} }),
    onSent: (text) => listeners.forEach((l) => l(text)),
  });
  if (failIndex !== null) sim.failCast(failIndex);
  plugin.onEnable!(api);
  /** Runs the clock `ms` forward in half-second steps, with a tick prompt each second and a channel line every seven. */
  const run = (ms: number): void => {
    for (let t = 0; t < ms; t += 500) {
      jest.advanceTimersByTime(500);
      if (t % 1_000 === 0) sim.injectPrompt();
      if (t % 7_000 === 0) sim.injectLine('A voice from the heavens booms something.');
    }
  };
  return { plugin, api, sim, stamps, lines, handlers, run, alias: (cmd: string) => plugin.onAlias!(api, cmd) };
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
});
afterEach(() => {
  jest.useRealTimers();
  __resetSharedCommandLogForTests();
  delete (window as any).__SA_RUNTIME__;
});

const engineSent = (bot: ReturnType<typeof rig>): string[] => bot.stamps.map((s) => s.cmd);

describe('the start alias over a game that answers in order (E1, E23)', () => {
  it.each([
    [1, 17],
    [2, 17],
    [3, 17],
    [4, 8],
  ])('at %ix lag with %i queued casts: nothing is sent before the sentinel is answered, then the walk and the request', (scale, casts) => {
    const bot = rig(scale, casts);
    bot.alias('pq start');
    const lastCastDone = casts * CAST_MS * scale;
    bot.run(lastCastDone - 1_000);
    expect(engineSent(bot)).toEqual(['worth']); // asked once, as soon as the alias was quiet; nothing after it
    bot.run(8_000);
    const worth = bot.stamps.find((s) => s.cmd === 'worth')!;
    const first = bot.stamps.find((s) => s.cmd !== 'worth')!;
    expect(worth.at).toBeLessThan(5_000);
    expect(first.at).toBeGreaterThanOrEqual(lastCastDone); // the game had worked through every cast
    expect(engineSent(bot).filter((c) => c === 'worth')).toHaveLength(1);
    expect(engineSent(bot).at(-1)).toBe('pq request find');
    // in the game's own order: every cast, then the sentinel, then the walk
    expect(bot.sim.reached.slice(0, casts).every((c) => c.startsWith('c '))).toBe(true);
    expect(bot.sim.reached[casts]).toBe('worth');
  });

  it('is not put out of step by a queued cast that fails: the failure line is nobody\u2019s answer', () => {
    const bot = rig(1, 17, 12);
    bot.alias('pq start');
    bot.run(17 * CAST_MS + 8_000);
    expect(bot.lines.some((l) => l.includes('could not be cast'))).toBe(false);
    expect(engineSent(bot).filter((c) => c === 'worth')).toHaveLength(1);
    expect(engineSent(bot).at(-1)).toBe('pq request find');
  });

  it('stops asking when stopped: the late answer sends nothing', () => {
    const bot = rig(1, 17);
    bot.alias('pq start');
    bot.run(10_000);
    bot.alias('pq stop');
    const count = bot.stamps.length;
    bot.run(17 * CAST_MS);
    expect(bot.stamps).toHaveLength(count);
    expect(engineSent(bot)).toEqual(['worth']);
  });

  it('forgets the queue when the connection drops, and a new bot walks at once on an empty queue', () => {
    const bot = rig(1, 17);
    bot.alias('pq start');
    bot.run(10_000);
    bot.handlers.get('game:remote-server:close')!();
    expect(bot.lines.some((l) => l.includes('Connection lost'))).toBe(true);
    bot.sim.stop();
    jest.advanceTimersByTime(60_000);
    const fresh = rig(1, 0);
    fresh.alias('pq start');
    fresh.run(4_000);
    expect(engineSent(fresh)).not.toContain('worth');
    expect(engineSent(fresh).at(-1)).toBe('pq request find');
  });
});
