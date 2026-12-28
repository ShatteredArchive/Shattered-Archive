// The logged run, replayed (RUNLOOP-16, RUNLOOP-17): a start alias queued 17 casts at once, the game answered one every few seconds, an unrelated
// line or two arrived, one queued cast failed, and the bot used to go on early, take the failure for its gate and send the recall and the whole
// path in one burst. Here the same sequence goes through a simulated game that works through commands in order, at 1x to 4x the logged lag. The
// fixture holds command text, offsets and reply kinds only (no names, chat or room text).
import fs from 'node:fs';
import path from 'node:path';
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { __resetSharedCommandLogForTests } from '../autoleveling/autoleveling-queue';
import { createGameQueueSim, type GameQueueSim } from '../autoleveling/autoleveling-queue.testkit';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { createQuestBotPlugin } from './questEngineTestKit';

/** The scrubbed log of the run (command text, offsets and reply kinds only), read as the walk scenarios of the map are. */
interface AliasGateRun {
  alias: string[];
  castGapMedianMs: number;
  failedCastIndex: number;
  failedReplyAtMs: number;
  unrelatedLines: Array<{ at: number; kind: 'broadcast' | 'immortal' }>;
  afterAlias: string[];
}
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '__fixtures__', 'aliasGateRun.json'), 'utf8')) as AliasGateRun;

const GATE = 'c gate slum lord';
const OPENED = 'You step through a gate and vanish.';

interface FakeRoute {
  walking: boolean;
  arrived: boolean;
  here: string | null;
  dest: Destination | null;
  starts: number;
  arrive(room: string): void;
  bridge: QuestWalk;
}

/** The map walk the engine asks for after the gate: it starts, and the test says when it has arrived. */
function fakeRoute(): FakeRoute {
  const listeners = new Set<() => void>();
  const r: FakeRoute = {
    walking: false,
    arrived: false,
    here: null,
    dest: { roomIds: ['a'], label: 'Cache', source: 'quest' },
    starts: 0,
    arrive(room: string) {
      r.walking = false;
      r.arrived = true;
      r.here = room;
      listeners.forEach((l) => l());
    },
    bridge: {
      start: () => {
        r.starts += 1;
        r.walking = true;
        r.arrived = false;
        return true;
      },
      stop: () => {
        r.walking = false;
        listeners.forEach((l) => l());
      },
      state: () => ({ walking: r.walking, arrived: r.arrived, notice: null, blocked: null }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      guideOn: () => true,
      destination: () => r.dest,
      narrow: () => true,
      here: () => r.here,
      settled: () => Promise.resolve(),
      goToPlace: (_area: string, room: string) => {
        r.dest = { roomIds: ['kitchen'], label: room, source: 'quest' };
        return Promise.resolve(true);
      },
    } as QuestWalk,
  };
  return r;
}

function rig(scale: number, casts: number) {
  const alias = fixture.alias.slice(0, casts);
  (window as any).__SA_RUNTIME__ = {
    runtime: {
      getAllScripts: () => [],
      upsertScript: jest.fn(),
      cancelDoAfterTimers: jest.fn(),
      executeAlias: () => {
        for (const line of alias) sim.send(line);
        return true;
      },
    },
  };
  const route = fakeRoute();
  setQuestWalkProvider(() => route.bridge);
  const t0 = Date.now();
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = {
    ...plugin.configSchema!.defaults,
    startAlias: 'buffskn',
    questDifficulty: 'elite',
    homeLocation: 'shadow',
    useShortcuts: true,
    travelBuffs: 'c fly',
  };
  const listeners = new Set<(text: string) => void>();
  const stamps: Array<{ cmd: string; at: number }> = [];
  const room = { key: 'hall' };
  const handlers = new Map<string, () => void>();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand: (cmd: string) => {
      stamps.push({ cmd, at: Date.now() - t0 });
      sim.send(cmd, false); // the test kit's host announces it, as the live app does
    },
    writeTerminal: jest.fn(),
    log: jest.fn(),
    roomKey: () => room.key,
    onCommandSent: (listener: (text: string) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => handlers.delete(name);
    },
  } as unknown as PluginRuntimeApi;
  const line = (text: string) =>
    plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${text}\r\n` } });
  const sim: GameQueueSim = createGameQueueSim({
    scale,
    castMs: fixture.castGapMedianMs,
    onLine: line,
    onPrompt: () => plugin.onEvent!(api, { name: 'game:char-data', payload: {} }),
    onSent: (text) => listeners.forEach((l) => l(text)),
    answer: (cmd) => {
      if (cmd === GATE) {
        room.key = 'town'; // the arrival: the room data and the line come with the same reply
        return [OPENED];
      }
      if (cmd === 'c fly') return ['Your feet rise off the ground.'];
      return [];
    },
  });
  // the queued cast of the log that fails, and the lines nobody asked for, at the offsets the log had them
  sim.failCast(Math.min(fixture.failedCastIndex, casts - 3));
  for (const unrelated of fixture.unrelatedLines) {
    setTimeout(() => sim.injectLine(unrelated.kind === 'immortal' ? '(Imm) A message from above.' : '[ World ] A broadcast line.'), unrelated.at);
  }
  plugin.onEnable!(api);
  const run = (ms: number): void => {
    for (let t = 0; t < ms; t += 500) {
      jest.advanceTimersByTime(500);
      if (t % 4_000 === 0) sim.injectPrompt(); // the game's own ticks
    }
  };
  const flush = async (): Promise<void> => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { plugin, api, sim, route, stamps, handlers, run, flush, alias: (cmd: string) => plugin.onAlias!(api, cmd) };
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
});
afterEach(() => {
  jest.useRealTimers();
  __resetSharedCommandLogForTests();
  setQuestWalkProvider(null);
  delete (window as any).__SA_RUNTIME__;
});

describe('the logged start, replayed at 1x to 4x the logged lag (E23)', () => {
  it('has the shape of the log: 17 casts, one failing after the bot would have gone on, and two lines nobody asked for', () => {
    expect(fixture.alias).toHaveLength(17);
    expect(fixture.failedCastIndex).toBe(14);
    expect(fixture.unrelatedLines.map((u) => u.kind)).toEqual(['broadcast', 'immortal']);
    expect(fixture.afterAlias).toEqual(['stand', 'c fly', GATE]);
    expect(fixture.castGapMedianMs).toBeGreaterThan(3_000);
    expect(JSON.stringify(fixture)).not.toMatch(/@|\b\d{1,3}(\.\d{1,3}){3}\b/);
  });

  it.each([
    [1, 17],
    [2, 17],
    [3, 17],
    [4, 8], // 17 casts at 4x would outlast the barrier's 3 minute ceiling: the same run with the first 8 casts
  ])('at %ix lag with %i casts: the sentinel first, then stand, the fly cast, a second sentinel, the gate once, the map walk, the request', async (scale, casts) => {
    const bot = rig(scale, casts);
    bot.alias('pq start');
    const aliasDoneAt = casts * fixture.castGapMedianMs * scale; // the game reaches the sentinel right after the last cast
    bot.run(aliasDoneAt - 1_000);
    expect(bot.stamps.map((s) => s.cmd)).toEqual(['worth']); // ticks, the failure and the unrelated lines did not let it go on
    bot.run(40_000);
    await bot.flush();

    const sent = bot.stamps.map((s) => s.cmd);
    expect(sent.filter((c) => c === GATE)).toHaveLength(1); // once, not twice
    expect(sent).not.toContain('recall'); // no burst
    expect(sent.slice(0, 5)).toEqual(['worth', 'stand', 'c fly', 'worth', GATE]);
    const stand = bot.stamps.find((s) => s.cmd === 'stand')!;
    expect(stand.at).toBeGreaterThanOrEqual(aliasDoneAt); // behind every cast the alias queued
    expect(bot.route.starts).toBe(1); // the gate took the bot: the map walks the rest
    bot.route.arrive('kitchen');
    expect(bot.stamps.map((s) => s.cmd).at(-1)).toBe('pq request find elite');
  });

  it('reaches the same end in the game\u2019s own order: every alias cast, the sentinel, then the bot\u2019s steps', async () => {
    const bot = rig(2, 17);
    bot.alias('pq start');
    bot.run(17 * fixture.castGapMedianMs * 2 + 40_000);
    await bot.flush();
    const reached = bot.sim.reached;
    expect(reached.slice(0, 17).every((c) => c.startsWith('c '))).toBe(true);
    expect(reached.slice(17, 21)).toEqual(['worth', 'stand', 'c fly', 'worth']);
  });
});
