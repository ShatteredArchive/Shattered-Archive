// Resume (2026-12-26): a run a fight or a player attack broke off is carried on from WHERE THE PLAYER STANDS. The game's `pq info` says which quest is
// active (the route guide turns its lines back into the destination), the bot walks there without the recall to the task master a start makes, and a
// walk that cannot start from this place is first re-placed (a look), then started from the recall room. The route is a fake bridge; what is asserted
// is what the bot sends to the game, in what order, and what it says when there is nothing to resume.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { createQuestBotPlugin } from './questEngineTestKit';

/** The game's answer to the sentinel the bot sends behind a command: everything sent before it is through. */
const WORTH = 'Your current worth: 100 gold';
const ACTIVE_NORMAL = [
  'Time remaining: 12 min 30 sec.',
  'Recover a royal signet ring.',
  'Look in the general vicinity of Old Mine for Glowing Cave!',
];
const ELITE_ACTIVE = [
  'Time remaining: 12 min 30 sec.',
  'Elite Find - 200 to 300 QP and gold.',
  'Question the old hermit at An Ice Crystal Cavern in The Venerable Forest.',
];

interface FakeRoute {
  walking: boolean;
  arrived: boolean;
  blocked: string | null;
  dest: Destination | null;
  here: string | null;
  atSea: boolean;
  allowStart: boolean;
  starts: number;
  /** While set, the route search is not done: `settled` waits for it. */
  hold: Promise<void> | null;
  bridge: QuestWalk;
}

function fakeRoute(): FakeRoute {
  const listeners = new Set<() => void>();
  const r: FakeRoute = {
    walking: false,
    arrived: false,
    blocked: 'The map is not sure which room you are in.',
    dest: { roomIds: ['near', 'far'], label: 'Glowing Cave', source: 'quest' },
    here: null,
    atSea: false,
    allowStart: true,
    starts: 0,
    hold: null,
    bridge: {
      start: () => {
        r.starts += 1;
        if (!r.allowStart) return false;
        r.walking = true;
        r.arrived = false;
        return true;
      },
      stop: () => {
        r.walking = false;
      },
      state: () => ({ walking: r.walking, arrived: r.arrived, notice: null, blocked: r.blocked }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      guideOn: () => true,
      destination: () => r.dest,
      routeAtSea: () => r.atSea,
      newStep: () => {},
      narrow: () => true,
      here: () => r.here,
      settled: () => r.hold ?? Promise.resolve(),
      goToPlace: () => Promise.resolve(false),
    } as QuestWalk,
  };
  return r;
}

function setup(config: Record<string, unknown> = {}) {
  (window as unknown as { __SA_RUNTIME__: unknown }).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
  };
  const route = fakeRoute();
  setQuestWalkProvider(() => route.bridge);
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = {
    ...plugin.configSchema!.defaults,
    questDifficulty: 'normal',
    homeLocation: 'shadow',
    normalByMap: true,
    ...config,
  };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;
  const send = (...lines: string[]) =>
    lines.forEach((l) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${l}\r\n` } }));
  const flush = async () => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  const running = () => {
    plugin.onAlias!(api, 'pq status');
    return String(writeTerminal.mock.calls.at(-1)?.[0]).includes('running={Wtrue');
  };
  return {
    route,
    send,
    flush,
    running,
    sendCommand,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    charData: (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } }),
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
    said: () => writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n'),
  };
}

/** `pq resume` typed and the game's answer read: the settle wait of the answer is over and the map walk has had its turn. */
async function resumed(lines: string[] = ACTIVE_NORMAL, config?: Record<string, unknown>) {
  const bot = setup(config);
  bot.alias('pq resume');
  bot.send(...lines);
  jest.advanceTimersByTime(1_300);
  await bot.flush();
  return bot;
}

/** The game answers everything sent so far; the bot then waits a moment, and the route is searched again. */
async function answered(bot: ReturnType<typeof setup>) {
  bot.send(WORTH);
  jest.advanceTimersByTime(1_000);
  await bot.flush();
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
});
afterEach(() => {
  jest.useRealTimers();
  setQuestWalkProvider(null);
  delete (window as unknown as { __SA_RUNTIME__?: unknown }).__SA_RUNTIME__;
});

describe('resuming a Normal quest walked by the map', () => {
  it('asks the game which quest is active, then walks to it from where the player stands: no recall, no new request', async () => {
    const bot = setup();
    expect(bot.alias('pq resume')).toBe(true);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.said()).toContain('Resuming');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).not.toContain('pq request find');
    expect(bot.route.starts).toBe(1);
    expect(bot.route.walking).toBe(true);
    expect(bot.running()).toBe(true);
  });

  it('a start with the same quest active still recalls first, as it always did', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.sent()).toContain('recall');
    expect(bot.said()).toContain('Starting quest automation');
  });

  it('with the map off, the area tables need the recall room: a resume recalls like a start', async () => {
    const bot = await resumed(ACTIVE_NORMAL, { normalByMap: false });
    expect(bot.sent()[1]).toBe('recall');
    expect(bot.route.starts).toBe(0);
  });

  it('does nothing twice when it is pressed while a run is going', async () => {
    const bot = await resumed();
    bot.sendCommand.mockClear();
    bot.alias('pq resume');
    expect(bot.said()).toContain('Already running');
    expect(bot.sent()).toEqual([]);
  });

  it('takes over from the automatic resume a fight left counting down, which would have walked a second run', async () => {
    const bot = setup();
    bot.alias('pq start');
    await bot.flush();
    bot.charData(true);
    bot.charData(false);
    expect(bot.said()).toContain('Combat ended — resuming in 30s.');
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.route.starts).toBe(1);
    jest.advanceTimersByTime(31_000);
    await bot.flush();
    expect(bot.said()).not.toContain('Combat over — resuming');
    expect(bot.route.starts).toBe(1);
  });
});

describe('nothing to resume', () => {
  it('says so and asks for no quest when the game says none is active', async () => {
    const bot = setup();
    bot.alias('pq resume');
    bot.send("You aren't currently on a quest.", 'You may request a quest now.');
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.said()).toContain('Nothing to resume: no quest is active. Press Start');
    expect(bot.sent()).toEqual(['pq info']);
  });

  it('says so, with the wait, when the next quest is cooling down', async () => {
    const bot = setup();
    bot.alias('pq resume');
    bot.send("You aren't currently on a quest.", 'Next quest in 4 min 30 sec.');
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.said()).toMatch(/Nothing to resume: no quest is active, and the next can be asked for in 4m 30s/);
    expect(bot.sent()).toEqual(['pq info']);
  });

  it('says so when only "not on a quest" was read before the wait ran out', async () => {
    const bot = setup();
    bot.alias('pq resume');
    bot.send("You aren't currently on a quest.");
    jest.advanceTimersByTime(1_300);
    expect(bot.running()).toBe(false);
    expect(bot.said()).toContain('Nothing to resume: no quest is active.');
  });

  it('says so when the game never answered pq info', async () => {
    const bot = setup();
    bot.alias('pq resume');
    jest.advanceTimersByTime(5_100);
    expect(bot.running()).toBe(false);
    expect(bot.said()).toContain('Nothing to resume: pq info did not answer in time.');
    expect(bot.sent()).toEqual(['pq info']);
  });
});

describe('re-placing the bot when the walk cannot start from here', () => {
  it('looks first when the map is not sure which room it is in, then walks on from the new place', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.route.starts).toBe(1);
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']); // the sentinel behind the look
    expect(bot.sent()).not.toContain('recall');
    bot.route.allowStart = true; // the look placed the player
    await answered(bot);
    expect(bot.route.starts).toBe(2);
    expect(bot.route.walking).toBe(true);
    expect(bot.sent()).not.toContain('recall');
  });

  it('recalls when the room is known but no way leads from it, and walks on from the recall room', async () => {
    const bot = setup();
    bot.route.here = 'a-room-with-no-way-out';
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.sent()).not.toContain('look');
    expect(bot.sent()).toContain('recall');
    expect(bot.said()).toContain('Recalling, then going on from the recall room');
    expect(bot.said()).toContain('The map is not sure which room you are in.');
    bot.route.allowStart = true;
    await answered(bot);
    expect(bot.route.starts).toBe(2);
    expect(bot.route.walking).toBe(true);
  });

  it('looks, then recalls, then goes on by the area tables when neither made a way (the player stands at the recall room by then)', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.sent()).toContain('look');
    await answered(bot);
    expect(bot.sent()).toContain('recall');
    await answered(bot);
    expect(bot.route.starts).toBe(3);
    // the built-in tables know no "Glowing Cave" in "Old Mine": the old answer, and the quest is cleared
    expect(bot.said()).toMatch(/Unknown (area|room)/);
  });

  it('recalls before walking a way that crosses the open sea, and walks once the way from the recall room is on land', async () => {
    const bot = setup();
    bot.route.here = 'a-shore';
    bot.route.atSea = true;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.route.starts).toBe(0); // nothing walked towards the sea
    expect(bot.sent()).toContain('recall');
    expect(bot.said()).toContain('crosses the open sea');
    bot.route.atSea = false;
    await answered(bot);
    expect(bot.route.starts).toBe(1);
    expect(bot.route.walking).toBe(true);
  });

  it('walks the way anyway when the recall room is over the sea too (the recall is tried once)', async () => {
    const bot = setup();
    bot.route.here = 'a-shore';
    bot.route.atSea = true;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    expect(bot.sent().filter((c) => c === 'recall')).toHaveLength(1);
    await answered(bot);
    expect(bot.sent().filter((c) => c === 'recall')).toHaveLength(1);
    expect(bot.route.starts).toBe(1);
  });

  it('a start never looks or recalls to re-place itself: the walk that cannot start goes on by the tables as before', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq start');
    bot.send(
      'You ask The Royal Taskmaster of Verminasia for a quest.',
      "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
      "The Royal Taskmaster of Verminasia says 'Look in the general vicinity of Old Mine for Glowing Cave!'",
      'Normal Find - 100 to 150 QP and gold.',
      'May the gods go with you!',
    );
    await bot.flush();
    expect(bot.route.starts).toBe(1);
    expect(bot.sent()).not.toContain('look');
    expect(bot.said()).not.toContain('Resume:');
  });

  it('a stop while the game is still answering ends it: no second try is made', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    bot.alias('pq stop');
    bot.route.allowStart = true;
    await answered(bot);
    expect(bot.route.starts).toBe(1);
  });

  it('a stop in the pause after the game answered ends it too', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    bot.send(WORTH);
    bot.alias('pq stop');
    bot.route.allowStart = true;
    jest.advanceTimersByTime(1_000);
    await bot.flush();
    expect(bot.route.starts).toBe(1);
  });

  it('a stop while the way is being searched again ends it too', async () => {
    const bot = setup();
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ACTIVE_NORMAL);
    jest.advanceTimersByTime(1_300);
    await bot.flush();
    let finish: () => void = () => {};
    bot.route.hold = new Promise<void>((resolve) => {
      finish = resolve;
    });
    bot.send(WORTH);
    jest.advanceTimersByTime(1_000); // the pause is over, the search is not
    bot.alias('pq stop');
    bot.route.allowStart = true;
    finish();
    await bot.flush();
    expect(bot.route.starts).toBe(1);
  });
});

describe('resuming an Elite quest', () => {
  it('walks to the step the game names from where the player stands, with no recall and no new request', async () => {
    const bot = await resumed(ELITE_ACTIVE, { questDifficulty: 'elite' });
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).not.toContain('pq request find elite');
    expect(bot.route.starts).toBe(1);
    expect(bot.route.walking).toBe(true);
  });

  it('looks when the map is not sure of the room, and walks on from there', async () => {
    const bot = setup({ questDifficulty: 'elite' });
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ELITE_ACTIVE);
    await bot.flush();
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']);
    bot.route.allowStart = true;
    await answered(bot);
    expect(bot.route.starts).toBe(2);
    expect(bot.route.walking).toBe(true);
  });

  it('stops with the reason when neither a look nor a recall made a way', async () => {
    const bot = setup({ questDifficulty: 'elite' });
    bot.route.allowStart = false;
    bot.alias('pq resume');
    bot.send(...ELITE_ACTIVE);
    await bot.flush();
    await answered(bot);
    expect(bot.sent()).toContain('recall');
    await answered(bot);
    expect(bot.running()).toBe(false);
    expect(bot.said()).toContain('The route could not start');
  });

  it('recalls before a way over the open sea', async () => {
    const bot = setup({ questDifficulty: 'elite' });
    bot.route.here = 'a-shore';
    bot.route.atSea = true;
    bot.alias('pq resume');
    bot.send(...ELITE_ACTIVE);
    await bot.flush();
    expect(bot.route.starts).toBe(0);
    expect(bot.sent()).toContain('recall');
    bot.route.atSea = false;
    await answered(bot);
    expect(bot.route.starts).toBe(1);
  });
});

describe('the room the run began in', () => {
  const kept = (said: string) => said.match(/Start room kept/g)?.length ?? 0;

  it('is noted at a resume when none was noted before', () => {
    const bot = setup({ returnToStart: true });
    bot.route.here = 'r1';
    bot.alias('pq resume');
    expect(kept(bot.said())).toBe(1);
  });

  it('stays the one noted at the start: a resume stands where the fight left the player, not where the run began', () => {
    const bot = setup({ returnToStart: true });
    bot.route.here = 'r1';
    bot.alias('pq start');
    expect(kept(bot.said())).toBe(1);
    bot.alias('pq stop');
    bot.route.here = 'somewhere-else';
    bot.alias('pq resume');
    expect(kept(bot.said())).toBe(1);
  });

  it('a start notes the room it is pressed in again', () => {
    const bot = setup({ returnToStart: true });
    bot.route.here = 'r1';
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.alias('pq start');
    expect(kept(bot.said())).toBe(2);
  });
});
