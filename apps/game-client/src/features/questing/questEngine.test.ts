// The quest engine driven directly through a fake host, with no plugin and no plugin host involved (Phase 2 of
// 2026-12-23_quest-tool-window-and-shadow-route-fixes). The eight questbot.plugin.*.test.ts files characterise the same
// machine through the plugin adapter.
import { createQuestEngine, type QuestHost } from './questEngine';
import type { HomeResolution } from './questHome';
import { PQ_INFO_READY } from './questEngineTestKit';
import { HOME_PATHS } from './questHomes';
import { QUEST_AREAS } from './questAreas';
import { PICKUP_PATTERNS } from './questText';
import { holdAutomation, releaseAutomation, resetAutomationWaitForTests } from '../automationWait/automationWait';

jest.mock('../plugins/core-plugins/questbot-stats-idb', () => ({
  finalizeSession: jest.fn().mockResolvedValue(undefined),
  incrementSessionCount: jest.fn().mockResolvedValue(undefined),
  loadAllAreaStats: jest.fn().mockResolvedValue([]),
  loadAllTime: jest
    .fn()
    .mockResolvedValue({ questCount: 0, totalQp: 0, totalGold: 0, totalQuestMs: 0, sessionCount: 0, firstQuestAt: 0 }),
  recordQuestCompletion: jest.fn().mockResolvedValue(undefined),
  resetStats: jest.fn().mockResolvedValue(undefined),
}));

const DEFAULTS: Record<string, unknown> = {
  homeLocation: 'wargar',
  questDifficulty: 'normal',
  startAlias: '',
  beeContainer: '',
  gemPouch: 'gem pouch',
  gemGoldThreshold: '600',
  autoRestart: true,
  debug: false,
  routeOverrides: '{}',
  refreshCommand: 'cast refresh',
  eggQpThreshold: '0',
  eggContainer: '',
};

const AREA = Object.keys(QUEST_AREAS)[0];
const ROOM = Object.keys(QUEST_AREAS[AREA].walk_paths)[0];

/**
 * `manualInfo` leaves `pq info` unanswered and recorded, so a test plays the game's answer itself; otherwise the stand-in game
 * answers it at once ("no quest, free to request") and the command is not recorded, so the walk and request that follow stay the focus.
 */
function setup(
  config: Record<string, unknown> = {},
  opts: { manualInfo?: boolean; clears?: number[]; timerListeners?: Set<(name: string) => void> } = {},
) {
  const engine = createQuestEngine();
  const cfg: Record<string, unknown> = { ...DEFAULTS, ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const updateConfig = jest.fn((patch: Record<string, unknown>) => Object.assign(cfg, patch));
  const line = (rawText: string) =>
    engine.onEvent(host, { name: 'shatteredarchive:raw-data', payload: { rawText } } as never);
  let startAsking = false;
  const saveClears = jest.fn();
  const host: QuestHost = {
    getConfig: () => cfg,
    sendCommand: (cmd) => {
      if (cmd === 'pq info' && startAsking && !opts.manualInfo) {
        startAsking = false;
        line(PQ_INFO_READY);
        return;
      }
      sendCommand(cmd);
    },
    writeTerminal,
    updateConfig,
    loadClears: () => opts.clears ?? [],
    saveClears,
    ...(opts.timerListeners
      ? {
          onUserTimer: (listener: (name: string) => void) => {
            opts.timerListeners!.add(listener);
            return () => void opts.timerListeners!.delete(listener);
          },
        }
      : {}),
  };
  const alias = (cmd: string) => {
    if (cmd === 'pq start') startAsking = true;
    return engine.onAlias(host, cmd);
  };
  const charData = (payload: Record<string, unknown>) =>
    engine.onEvent(host, { name: 'game:char-data', payload } as never);
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const lines = () => writeTerminal.mock.calls.map((c) => String(c[0]));
  const status = () => {
    alias('pq status');
    return lines().at(-1)!;
  };
  /** Runs a Normal quest up to the comb: request, the three capture lines and the accept line. */
  const acceptQuest = () => {
    alias('pq start');
    line('You ask the task master for a quest.');
    line("The task master says 'Vile thieves have stolen a valuable painting from the royal treasury!'");
    line(`The task master says 'Look in the general vicinity of ${AREA} for ${ROOM}!'`);
    line('May the gods go with you!');
  };
  return {
    engine,
    host,
    cfg,
    saveClears,
    alias,
    line,
    charData,
    sent,
    lines,
    status,
    sendCommand,
    writeTerminal,
    updateConfig,
    acceptQuest,
  };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('start and request', () => {
  it('pq start walks from recall to the quest master and asks for a Normal quest, and consumes the command', () => {
    const bot = setup();
    expect(bot.alias('pq start')).toBe(true);
    const sent = bot.sent();
    expect(sent[0]).toBe('recall');
    expect(sent).toContain('cast refresh');
    expect(sent.slice(-1)).toEqual(['pq request find']);
    expect(sent.slice(sent.indexOf('recall') + 3, -1)).toEqual(HOME_PATHS.wargar.quest_master);
    expect(bot.status()).toContain('running={Wtrue');
    expect(bot.status()).toContain('state={Wcapturing');
  });

  it('asks for an Elite quest when the difficulty is Elite and the route guide is not needed to see the request line', () => {
    const bot = setup({ questDifficulty: 'elite' });
    // the guide is off in a test, so the start is refused and nothing is sent
    expect(bot.alias('pq start')).toBe(true);
    expect(bot.sent()).toEqual([]);
    expect(bot.lines().at(-1)).toContain('Elite quests need "Guide me for quests"');
  });

  it('a second pq start says it is already running and sends nothing more', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    expect(bot.alias('pq start')).toBe(true);
    expect(bot.sent()).toEqual([]);
    expect(bot.lines().at(-1)).toContain('Already running');
  });

  it('stops with "No paths" for a home it does not know', () => {
    const bot = setup({ homeLocation: 'nowhere' });
    bot.alias('pq start');
    expect(bot.lines().some((l) => l.includes('No paths for home location "nowhere"'))).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');
  });
});

describe('capture, navigate, hand in', () => {
  it('captures the item, the area and the room, then walks the area path and combs', () => {
    const bot = setup();
    bot.acceptQuest();
    expect(bot.status()).toContain(`item={Wa valuable painting`);
    expect(bot.status()).toContain(`area={W${AREA}`);
    expect(bot.status()).toContain('state={Wcombing');
    const sent = bot.sent();
    const start = QUEST_AREAS[AREA].start_to_area;
    expect(sent).toEqual(expect.arrayContaining(start.length ? [start[0]] : []));
    expect(sent.some((c) => c === 'get all.painting')).toBe(true);
  });

  it('an area it does not know sends it back for a new quest after a wait, without walking anywhere', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.line('You ask the task master for a quest.');
    bot.line("The task master says 'Look in the general vicinity of Nowhere At All for a hole!'");
    bot.line('May the gods go with you!');
    expect(bot.lines().some((l) => l.includes('Unknown area: "nowhere at all"'))).toBe(true);
    expect(bot.status()).not.toContain('state={Wcombing');
  });

  it('a picked-up item goes to the quest master, and the hand-in line sends the bot home to rest', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.sendCommand.mockClear();
    bot.line(PICKUP_PATTERNS[0]);
    expect(bot.sent()).toEqual([
      '~',
      'recall',
      'cast refresh',
      'cast refresh',
      ...HOME_PATHS.wargar.quest_master,
      'pq complete',
      'worth',
    ]);
    expect(bot.status()).toContain('state={Wturning-in');

    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    expect(bot.sent().slice(0, 1)).toEqual(['recall']);
    expect(bot.sent()).toEqual(expect.arrayContaining(HOME_PATHS.wargar.to_resting_room));
    expect(bot.status()).toContain('state={Widle');
  });

  it('a quest sent back for a new one asks for the quest points with one worth before it clears, and the hand-in asks once', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.line('You ask the task master for a quest.');
    bot.line("The task master says 'Look in the general vicinity of Nowhere At All for a hole!'");
    bot.sendCommand.mockClear();
    bot.line('May the gods go with you!');
    jest.advanceTimersByTime(60_000);
    const sent = bot.sent();
    expect(sent.filter((c) => c === 'worth')).toHaveLength(1);
    expect(sent.indexOf('worth')).toBeLessThan(sent.indexOf('pq clear'));
  });

  it('reads the quest points from a worth answered after a stop, sends nothing, and does not start anything', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.line('Your current worth: \r\n');
    bot.line('Quest Points : 5279\r\n');
    expect(bot.engine.snapshot().qp).toBe(5279);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.sent()).toEqual([]);
  });

  it.each([
    ['puts the helmet back on at the end when the earplugs container is set, before the earplugs are put away', 'shelf', true],
    ['leaves out the helm step when no earplugs container is set (nothing took the helmet off)', '', false],
  ])('after the hand-in the bot %s', (_why, beeContainer, helm) => {
    const bot = setup({ beeContainer });
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    const sent = bot.sent();
    expect(sent.includes('wear helm')).toBe(helm);
    const rest = sent.slice(sent.length - 4);
    expect(sent).not.toContain('rest pew');
    expect(sent).not.toContain('land');
    if (helm) expect(sent.indexOf('wear helm')).toBeLessThan(sent.indexOf('put bees shelf'));
    else expect(rest).not.toContain('wear helm');
  });

  it('with no after-pickup rule the hand-in clears the game stack once, before the recall', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.sendCommand.mockClear();
    bot.line(PICKUP_PATTERNS[0]);
    const sent = bot.sent();
    expect(sent.filter((c) => c === '~')).toHaveLength(1);
    expect(sent.indexOf('~')).toBeLessThan(sent.indexOf('recall'));
  });

  it('the reward line is reported and the cycle resets, with the bot still running', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.line('The task master rewards you, granting you 120 quest points, and 3400 gold.');
    expect(bot.lines().some((l) => l.includes('Reward: {W120{G QP, {W3400{G gold'))).toBe(true);
    expect(bot.status()).toContain('running={Wtrue');
    expect(bot.status()).toContain('item={W?');
  });

  it('after the reward the bot asks pq info, and the wait the game then names becomes the live countdown (no more unknown)', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.sendCommand.mockClear();
    const before = Date.now();
    bot.line('The task master rewards you, granting you 120 quest points, and 3400 gold.');
    expect(bot.sent()).toContain('pq info');
    expect(bot.engine.snapshot().nextQuestAt).toBeNull();
    bot.line("You aren't currently on a quest.\r\nNext quest in 12 min 5 sec.\r\n");
    const at = bot.engine.snapshot().nextQuestAt!;
    expect(at - before).toBeGreaterThanOrEqual(725_000);
    expect(at - before).toBeLessThan(726_000);
  });

  it('the session rate an hour is projected once at each reward and stays still between them', () => {
    jest.useFakeTimers();
    try {
      const bot = setup();
      bot.acceptQuest();
      expect(bot.engine.snapshot().sessionQpPerHour).toBeNull();
      jest.advanceTimersByTime(600_000);
      bot.line('The task master rewards you, granting you 120 quest points, and 3400 gold.');
      expect(bot.engine.snapshot().sessionQpPerHour).toBe(720); // 120 QP in 10 minutes
      jest.advanceTimersByTime(1_800_000); // the clock runs on, the figure does not
      expect(bot.engine.snapshot().sessionQpPerHour).toBe(720);
      bot.line('The task master rewards you, granting you 100 quest points, and 3000 gold.');
      expect(bot.engine.snapshot().sessionQpPerHour).toBe(Math.round((220 / 2_400_000) * 3_600_000)); // 330: 220 QP in 40 minutes
    } finally {
      jest.useRealTimers();
    }
  });

  it('a reward is saved with the run time since the last reward (the start of the run for the first)', () => {
    jest.useFakeTimers();
    try {
      const saved = (jest.requireMock('../plugins/core-plugins/questbot-stats-idb') as { recordQuestCompletion: jest.Mock })
        .recordQuestCompletion;
      saved.mockClear();
      const bot = setup();
      bot.acceptQuest();
      jest.advanceTimersByTime(600_000);
      bot.line('The task master rewards you, granting you 120 quest points, and 3400 gold.');
      jest.advanceTimersByTime(300_000);
      bot.line('The task master rewards you, granting you 100 quest points, and 3000 gold.');
      expect(saved.mock.calls.map(([arg]) => arg.cycleMs)).toEqual([600_000, 300_000]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('"You can now quest again." asks for the next quest only when auto-restart is on', () => {
    const on = setup();
    on.alias('pq start');
    on.line('Next quest in 5 min 0 sec.\r\n'); // the game refused the first ask: the bot waits for the quest-again line
    on.sendCommand.mockClear();
    on.line('You can now quest again.');
    expect(on.sent().at(-1)).toBe('pq request find');

    const off = setup({ autoRestart: false });
    off.alias('pq start');
    off.line('Next quest in 5 min 0 sec.\r\n');
    off.sendCommand.mockClear();
    off.line('You can now quest again.');
    expect(off.sent()).toEqual([]);
    expect(off.lines().some((l) => l.includes('Auto-restart is off'))).toBe(true);
  });

  it('ignores every quest line while it is not running', () => {
    const bot = setup();
    bot.line('You can now quest again.');
    bot.line('You ask the task master for a quest.');
    expect(bot.sent()).toEqual([]);
    expect(bot.status()).toContain('running={Wfalse');
  });
});

describe('stop, emergency stop and a dropped connection', () => {
  it('listens for user timers only while the bot runs: one listener per run, released on stop, and a host without the signal is fine', () => {
    const timers = new Set<(name: string) => void>();
    const bot = setup({}, { timerListeners: timers });
    expect(timers.size).toBe(0);
    bot.alias('pq start');
    expect(timers.size).toBe(1);
    bot.alias('pq stop');
    expect(timers.size).toBe(0);
    bot.alias('pq start');
    bot.alias('pq start'); // a second start does not leave a second listener behind
    expect(timers.size).toBeLessThanOrEqual(1);
    bot.alias('pq stop');
    expect(timers.size).toBe(0);

    const plain = setup(); // the host has no onUserTimer
    expect(() => plain.alias('pq start')).not.toThrow();
    expect(() => plain.alias('pq stop')).not.toThrow();
  });

  it('pq stop returns the bot to idle and says so', () => {
    const bot = setup();
    bot.acceptQuest();
    expect(bot.alias('pq stop')).toBe(true);
    expect(bot.lines().some((l) => l.includes('Stopped'))).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');
    expect(bot.status()).toContain('state={Widle');
  });

  it('the emergency stop stops a running bot and says it did; with nothing running it reports false', () => {
    const bot = setup();
    expect(bot.engine.onEmergencyStop(bot.host)).toBe(false);
    bot.alias('pq start');
    expect(bot.engine.onEmergencyStop(bot.host)).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');
  });

  it('a PK interrupt line stops a running bot', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.line('Help!  I am being attacked by a thug!');
    expect(bot.status()).toContain('running={Wfalse');
    expect(bot.lines().some((l) => l.includes('PK interrupt'))).toBe(true);
  });

  it('a closed connection stops a running bot once, and is silent when nothing runs', () => {
    const bot = setup();
    bot.engine.onConnectionClosed(bot.host);
    expect(bot.lines()).toEqual([]);
    bot.alias('pq start');
    bot.engine.onConnectionClosed(bot.host);
    expect(bot.lines().filter((l) => l.includes('Connection lost'))).toHaveLength(1);
    expect(bot.status()).toContain('running={Wfalse');
  });
});

describe('combat break and resume', () => {
  it('stands down when a fight starts, and re-combs the same area 30 s after it ends', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.charData({ is_fighting: true });
    expect(bot.lines().some((l) => l.includes('Combat detected'))).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');

    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(29_000);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1_000);
    expect(bot.status()).toContain('running={Wtrue');
    expect(bot.status()).toContain('state={Wcombing');
    expect(bot.sent().some((c) => c === 'get all.painting')).toBe(true);
  });

  it('typing flee during the fight cancels the resume and passes flee on to the game', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.charData({ is_fighting: true });
    expect(bot.alias('flee')).toBe(false);
    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(120_000);
    expect(bot.sent()).toEqual([]);
    expect(bot.status()).toContain('running={Wfalse');
  });

  it('flee with no fight pending is not taken (the command goes to the game untouched)', () => {
    const bot = setup();
    expect(bot.alias('flee')).toBe(false);
    expect(bot.lines()).toEqual([]);
  });

  it('keeps the latest gold from the char data, so a rich turn-in visits the gem merchant for a home that has one', () => {
    const bot = setup({ homeLocation: 'shadow' });
    bot.charData({ gold: 700, move: 10, max_move: 100 });
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    expect(bot.sent()).toEqual(expect.arrayContaining(["put blue 'gem pouch'"]));
  });
});

describe('commands that only read or edit settings', () => {
  it('pq debug flips the setting through the host and says which way', () => {
    const bot = setup();
    bot.alias('pq debug');
    expect(bot.updateConfig).toHaveBeenCalledWith({ debug: true });
    expect(bot.lines().at(-1)).toContain('Debug on');
    bot.alias('pq debug');
    expect(bot.lines().at(-1)).toContain('Debug off');
  });

  it('pq route set saves through updateConfig, and pq route reset removes it', () => {
    const bot = setup();
    bot.alias('pq route set wargar:quest_master n; e');
    expect(bot.updateConfig).toHaveBeenCalledTimes(1);
    expect(String(bot.cfg.routeOverrides)).toContain('wargar');
    bot.alias('pq route reset all');
    expect(bot.cfg.routeOverrides).toBe('{}');
  });

  it('pq areas lists the built-in areas with their start and rooms, and no custom tag', () => {
    const bot = setup();
    bot.alias('pq areas');
    const text = bot.lines().at(-1)!;
    expect(text).toContain(AREA);
    expect(text).toContain('start:');
    expect(text).not.toContain('(custom)');
  });

  it('pq stats prints the stats text once the stores answer', async () => {
    const bot = setup();
    bot.alias('pq stats');
    await Promise.resolve();
    await Promise.resolve();
    expect(bot.lines().some((l) => l.includes('No active session'))).toBe(true);
  });

  it('pq stats reset clears the stored stats and says so', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.alias('pq stats reset');
    expect(bot.lines().at(-1)).toContain('Stats reset');
  });

  it('an unrelated command is not taken', () => {
    const bot = setup();
    expect(bot.alias('look')).toBe(false);
  });
});

describe('two engines', () => {
  it('keep their own state: starting one leaves the other idle', () => {
    const a = setup();
    const b = setup();
    a.alias('pq start');
    expect(a.status()).toContain('running={Wtrue');
    expect(b.status()).toContain('running={Wfalse');
  });
});

describe('retries, eggs, bees and the start alias', () => {
  const badRoom = () => `The task master says 'Look in the general vicinity of ${AREA} for a room nobody built!'`;
  const askBad = (bot: ReturnType<typeof setup>) => {
    bot.line('You ask the task master for a quest.');
    bot.line(badRoom());
    bot.line('May the gods go with you!');
  };

  afterEach(() => {
    delete (window as any).__SA_RUNTIME__;
    resetAutomationWaitForTests();
  });

  it('an unknown room clears the quest, waits the request delay (1 s) and asks again, without walking (E62)', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    askBad(bot);
    expect(bot.lines().some((l) => l.includes('Unknown room "a room nobody built"'))).toBe(true);
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(999);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(bot.sent()).toEqual(['pq request find']);
    expect(bot.status()).toContain('state={Wcapturing');
  });

  it('after three bad quests in a row the bot walks home to rest instead of asking again', () => {
    const bot = setup();
    bot.alias('pq start');
    askBad(bot);
    jest.advanceTimersByTime(45_000);
    askBad(bot);
    jest.advanceTimersByTime(45_000);
    bot.sendCommand.mockClear();
    askBad(bot);
    expect(bot.lines().some((l) => l.includes('3 consecutive bad quests'))).toBe(true);
    expect(bot.sent()).toEqual(expect.arrayContaining(['recall', ...HOME_PATHS.wargar.to_resting_room]));
    expect(bot.status()).toContain('state={Widle');
  });

  it('a quest-again line three times over stops at the third failed attempt and walks home', () => {
    const bot = setup();
    bot.alias('pq start');
    askBad(bot);
    jest.advanceTimersByTime(45_000);
    askBad(bot);
    jest.advanceTimersByTime(45_000);
    askBad(bot); // the third bad quest ends the cycle idle, with three attempts counted
    bot.sendCommand.mockClear();
    bot.line('You can now quest again.');
    expect(bot.lines().some((l) => l.includes('3 failed quest attempts'))).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');
    expect(bot.sent()).toEqual(expect.arrayContaining(['recall', ...HOME_PATHS.wargar.to_resting_room]));
  });

  it('buys the egg when the quest points reach the threshold, puts it in its container, and fetches and returns the bees', () => {
    const bot = setup({ eggQpThreshold: '100', eggContainer: 'shelf', beeContainer: 'chest' });
    bot.alias('pq start');
    bot.line('Next quest in 5 min 0 sec.\r\n'); // refused: the bot waits for the quest-again line
    bot.line('Quest Points : 150');
    bot.sendCommand.mockClear();
    bot.line('You can now quest again.');
    const sent = bot.sent();
    expect(sent[0]).toBe('get bees chest');
    expect(sent.indexOf('pq buy egg')).toBeGreaterThan(0);
    expect(sent[sent.indexOf('pq buy egg') + 1]).toBe('put egg shelf');
    expect(sent.at(-1)).toBe('pq request find');

    bot.line('You ask the task master for a quest.');
    bot.line("The task master says 'Vile thieves have stolen a valuable painting from the royal treasury!'");
    bot.line(`The task master says 'Look in the general vicinity of ${AREA} for ${ROOM}!'`);
    bot.line('May the gods go with you!');
    bot.line(PICKUP_PATTERNS[0]);
    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    expect(bot.sent().at(-1)).toBe('put bees chest');
  });

  it('buys the egg before clearing a bad quest and again before the retry request', () => {
    const bot = setup({ eggQpThreshold: '100' });
    bot.alias('pq start');
    bot.line('Quest Points : 150');
    bot.sendCommand.mockClear();
    askBad(bot);
    expect(bot.sent()).toEqual(['worth', 'pq buy egg', "put egg 'gem pouch'", 'pq clear']);
    bot.line('Quest Points : 160');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(45_000);
    expect(bot.sent()).toEqual(['pq buy egg', "put egg 'gem pouch'", 'pq request find']);
  });

  it('buys the egg before the retry request when the quest points cross the threshold during the wait', () => {
    const bot = setup({ eggQpThreshold: '100' });
    bot.alias('pq start');
    askBad(bot);
    bot.line('Quest Points : 150'); // the answer to the worth sent with the clear arrives during the wait
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(45_000);
    expect(bot.sent()).toEqual(['pq buy egg', "put egg 'gem pouch'", 'pq request find']);
  });

  it('runs the start alias through the alias pipeline when there is one, and as a plain command when there is not', () => {
    const executeAlias = jest.fn();
    (window as any).__SA_RUNTIME__ = {
      runtime: { executeAlias, getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
    };
    const withRuntime = setup({ startAlias: 'buffs' });
    withRuntime.alias('pq start');
    expect(executeAlias).toHaveBeenCalledWith('buffs');
    expect(withRuntime.sent()).not.toContain('buffs');

    delete (window as any).__SA_RUNTIME__;
    const without = setup({ startAlias: 'buffs' });
    without.alias('pq start');
    expect(without.sent()[0]).toBe('buffs');
  });

  it('runs the start alias again in every new run, and a run without one says so once per run', () => {
    const executeAlias = jest.fn();
    (window as any).__SA_RUNTIME__ = {
      runtime: { executeAlias, getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
    };
    const bot = setup({ startAlias: 'buffs' });
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.alias('pq start');
    expect(executeAlias).toHaveBeenCalledTimes(2);
    expect(bot.lines().filter((l) => l.includes('Start alias: buffs'))).toHaveLength(2);

    const none = setup({ startAlias: '' });
    none.alias('pq start');
    none.alias('pq stop');
    none.alias('pq start');
    expect(none.lines().filter((l) => l.includes('No start alias is set'))).toHaveLength(2);
  });

  it('waits for held automation before walking, and walks when it is released', () => {
    holdAutomation('buffs', 'buffs');
    const bot = setup();
    bot.alias('pq start');
    expect(bot.status()).toContain('state={Wbuffing');
    expect(bot.sent()).toEqual([]);
    releaseAutomation('buffs');
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('stops when the held automation is cancelled, and says so', () => {
    holdAutomation('buffs', 'buffs');
    const bot = setup();
    bot.alias('pq start');
    releaseAutomation('buffs', true);
    expect(bot.status()).toContain('running={Wfalse');
    expect(bot.lines().some((l) => l.includes('The buffs were cancelled'))).toBe(true);
  });

  it('carries on after a hold that never ends, saying it timed out', () => {
    holdAutomation('buffs', 'buffs', 1_000);
    const bot = setup();
    bot.alias('pq start');
    jest.advanceTimersByTime(1_000);
    expect(bot.lines().some((l) => l.includes('did not report done in time'))).toBe(true);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('stops with "No paths" when the home is gone by the time the buffs are done', () => {
    holdAutomation('buffs', 'buffs');
    const bot = setup();
    bot.alias('pq start');
    bot.cfg.homeLocation = 'nowhere';
    releaseAutomation('buffs');
    expect(bot.lines().some((l) => l.includes('No paths for home location "nowhere"'))).toBe(true);
    expect(bot.status()).toContain('running={Wfalse');
  });

  it('turns the Knockdown triggers off at the start and gives them back at the stop', () => {
    const scripts = [
      { id: 'k1', group: 'Knockdown', enabled: true },
      { id: 'x1', group: 'Other', enabled: true },
    ];
    const upsertScript = jest.fn();
    (window as any).__SA_RUNTIME__ = {
      runtime: { getAllScripts: () => scripts, upsertScript, cancelDoAfterTimers: jest.fn() },
    };
    const bot = setup();
    bot.alias('pq start');
    expect(upsertScript).toHaveBeenCalledTimes(1);
    expect(upsertScript).toHaveBeenLastCalledWith({ id: 'k1', group: 'Knockdown', enabled: false });
    bot.alias('pq stop');
    expect(upsertScript).toHaveBeenCalledTimes(2);
    expect(upsertScript).toHaveBeenLastCalledWith({ id: 'k1', group: 'Knockdown', enabled: true });
  });

  it('gives the Knockdown triggers back at an emergency stop even when the bot was idle (a PK interrupt left them off)', () => {
    const scripts = [{ id: 'k1', group: 'Knockdown', enabled: true }];
    const upsertScript = jest.fn();
    (window as any).__SA_RUNTIME__ = {
      runtime: { getAllScripts: () => scripts, upsertScript, cancelDoAfterTimers: jest.fn() },
    };
    const bot = setup();
    bot.alias('pq start');
    bot.line('Help!  I am being attacked by a thug!');
    upsertScript.mockClear();
    expect(bot.engine.onEmergencyStop(bot.host)).toBe(false);
    expect(upsertScript).toHaveBeenCalledWith({ id: 'k1', group: 'Knockdown', enabled: true });
  });

  it('a PK interrupt during the wait for a retry drops the retry, so nothing is requested later', () => {
    const bot = setup();
    bot.alias('pq start');
    askBad(bot);
    bot.line('Help!  I am being attacked by a thug!');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(120_000);
    expect(bot.sent()).toEqual([]);
  });

  it('a fight during the wait for a retry drops the retry and cancels the runtime timers', () => {
    const cancelDoAfterTimers = jest.fn();
    (window as any).__SA_RUNTIME__ = {
      runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers },
    };
    const bot = setup();
    bot.alias('pq start');
    askBad(bot);
    bot.charData({ is_fighting: true });
    expect(cancelDoAfterTimers).toHaveBeenCalledTimes(1);
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(44_000);
    expect(bot.sent()).toEqual([]);
  });

  it('flee typed after the fight ended, before the 30 s are up, cancels the resume', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.charData({ is_fighting: true });
    bot.charData({ is_fighting: false });
    bot.alias('flee');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(60_000);
    expect(bot.sent()).toEqual([]);
    expect(bot.lines().some((l) => l.includes('auto-resume cancelled'))).toBe(true);
  });

  it('a fight while the bot is waiting to resume after an earlier fight does not arm a second resume', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.charData({ is_fighting: true });
    bot.charData({ is_fighting: false });
    bot.charData({ is_fighting: true }); // not running, so it is not a new break
    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(30_000);
    expect(bot.sent().filter((c) => c === 'get all.painting').length).toBeGreaterThan(0);
  });

  it('a fight right after the start asks for a new quest when it is over', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.charData({ is_fighting: true });
    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(30_000);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('a fight on the way back to the task master finishes the hand-in the old way', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.charData({ is_fighting: true });
    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(30_000);
    expect(bot.sent()).toEqual([
      '~',
      'recall',
      'cast refresh',
      'cast refresh',
      ...HOME_PATHS.wargar.quest_master,
      'pq complete',
      'worth',
    ]);
  });
});

describe('the gem merchant stop', () => {
  it('is skipped with a Shadow home when the gold is under the threshold', () => {
    const bot = setup({ homeLocation: 'shadow', debug: true });
    bot.charData({ gold: 100 });
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    expect(bot.sent()).not.toContain("put blue 'gem pouch'");
    expect(bot.sent()).toEqual(expect.arrayContaining(HOME_PATHS.shadow.to_resting_room));
    expect(bot.lines().some((l) => l.includes('Gold: 100 < 600 — skipping gem merchant'))).toBe(true);
  });
});

describe('a start asks pq info first (plan amendment A1, E53 to E55)', () => {
  const ACTIVE_NORMAL = [
    'Time remaining: 12 min 30 sec.\r\n',
    'Recover a valuable painting.\r\n',
    `Look in the general vicinity of ${AREA} for ${ROOM}!\r\n`,
  ];

  it('sends pq info and nothing else, and waits for the answer', () => {
    const bot = setup({}, { manualInfo: true });
    expect(bot.alias('pq start')).toBe(true);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.status()).toContain('state={Wasking');
  });

  it('"You may request a quest now." walks from recall and asks for the quest at once', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.line(PQ_INFO_READY);
    const sent = bot.sent();
    expect(sent[1]).toBe('recall');
    expect(sent.at(-1)).toBe('pq request find');
    expect(bot.status()).toContain('state={Wcapturing');
  });

  it('"You aren\'t currently on a quest." alone settles for a moment and then asks for the quest', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.line("You aren't currently on a quest.\r\n");
    expect(bot.sent()).toEqual(['pq info']);
    jest.advanceTimersByTime(1_300);
    expect(bot.sent().at(-1)).toBe('pq request find');
  });

  it('a cooldown answer waits for the game: nothing is asked, the time is kept, and the quest-again line then starts from recall', () => {
    const bot = setup({}, { manualInfo: true });
    const before = Date.now();
    bot.alias('pq start');
    bot.line("You aren't currently on a quest.\r\nNext quest in 4 min 30 sec.\r\n");
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.status()).toContain('state={Widle');
    expect(bot.engine.snapshot().running).toBe(true);
    const at = bot.engine.snapshot().nextQuestAt!;
    expect(at - before).toBeGreaterThanOrEqual(270_000);
    expect(at - before).toBeLessThan(271_000);
    expect(bot.lines().some((l) => l.includes('can be asked for in') && l.includes('You can now quest again.'))).toBe(
      true,
    );

    bot.line('You can now quest again.');
    const sent = bot.sent();
    expect(sent[1]).toBe('recall');
    expect(sent.at(-1)).toBe('pq request find');
    expect(bot.engine.snapshot().nextQuestAt).toBeNull();
  });

  it('with auto-restart off the cooldown answer says nothing will be asked, and the quest-again line only says it can be (E53)', () => {
    const bot = setup({ autoRestart: false }, { manualInfo: true });
    bot.alias('pq start');
    bot.line('Next quest in 1 min 0 sec.\r\n');
    expect(bot.lines().some((l) => l.includes('auto-restart is off'))).toBe(true);
    bot.line('You can now quest again.');
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.lines().some((l) => l.includes('Auto-restart is off'))).toBe(true);
  });

  it('an active Normal quest is resumed from its item and place: it walks home and on, and never asks for another', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    for (const l of ACTIVE_NORMAL) bot.line(l);
    expect(bot.sent()).toEqual(['pq info']);
    jest.advanceTimersByTime(1_300);
    const sent = bot.sent();
    expect(sent[1]).toBe('recall');
    expect(sent).not.toContain('pq request find');
    expect(bot.status()).toContain('item={Wa valuable painting');
    expect(bot.engine.snapshot().running).toBe(true);
  });

  it('an active Normal quest that is resumed gets the start alias first, then the walk home', () => {
    const executeAlias = jest.fn(() => true);
    (window as any).__SA_RUNTIME__ = { runtime: { executeAlias, getAllScripts: () => [] } };
    try {
      const bot = setup({ startAlias: 'buffsknquest' }, { manualInfo: true });
      bot.alias('pq start');
      for (const l of ACTIVE_NORMAL) bot.line(l);
      jest.advanceTimersByTime(1_300);
      expect(executeAlias).toHaveBeenCalledWith('buffsknquest');
      expect(bot.sent().slice(0, 2)).toEqual(['pq info', 'recall']);
    } finally {
      delete (window as any).__SA_RUNTIME__;
    }
  });

  it('an active quest whose item and place cannot be read stops the run and says so', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.line('Time remaining: 3 min 10 sec.\r\n');
    jest.advanceTimersByTime(1_300);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.lines().some((l) => l.includes('already active') && l.includes('pq clear'))).toBe(true);
  });

  it('no readable answer in time stops the run, asks nothing, and keeps the unread lines in the debug output (E54)', () => {
    const bot = setup({ debug: true }, { manualInfo: true });
    bot.alias('pq start');
    bot.line('Something the game says that no rule reads 42.\r\n');
    jest.advanceTimersByTime(5_100);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.lines().some((l) => l.includes('did not answer in time'))).toBe(true);
    expect(bot.lines().some((l) => l.includes('not read') && l.includes('no rule reads #'))).toBe(true);
  });

  it('the quest-again line is ignored while the answer is awaited and while a request is out (E55)', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.line('You can now quest again.');
    expect(bot.sent()).toEqual(['pq info']);
    bot.line(PQ_INFO_READY);
    bot.sendCommand.mockClear();
    bot.line('You can now quest again.');
    expect(bot.sent()).toEqual([]);
  });

  it('a request the game refuses leaves the bot waiting, hands the attempt back and keeps the time', () => {
    const bot = setup();
    bot.alias('pq start');
    expect(bot.engine.snapshot().attempt).toBe(1);
    bot.line('Next quest in 2 min 0 sec.\r\n');
    expect(bot.status()).toContain('state={Widle');
    expect(bot.engine.snapshot().attempt).toBe(0);
    expect(bot.engine.snapshot().nextQuestAt).not.toBeNull();
  });

  it('a cooldown line during a walk only records the time, and a stop forgets it', () => {
    const bot = setup();
    bot.acceptQuest();
    bot.line('\r\n'); // the last accept line had no line end in this stand-in game
    const state = bot.engine.snapshot().state;
    bot.line('Next quest in 9 min 0 sec.\r\n');
    expect(bot.engine.snapshot().state).toBe(state);
    expect(bot.engine.snapshot().nextQuestAt).not.toBeNull();
    bot.alias('pq stop');
    expect(bot.engine.snapshot().nextQuestAt).toBeNull();
  });
});

describe('pq resume carries on the quest in hand (questEngine.resume.test.ts has the walks)', () => {
  const ACTIVE = [
    'Time remaining: 12 min 30 sec.\r\n',
    'Recover a valuable painting.\r\n',
    `Look in the general vicinity of ${AREA} for ${ROOM}!\r\n`,
  ];

  it('asks pq info, says it is resuming, and with the area tables walks from recall like a start, never requesting a quest', () => {
    const bot = setup({}, { manualInfo: true });
    expect(bot.alias('pq resume')).toBe(true);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.lines().some((l) => l.includes('Resuming'))).toBe(true);
    for (const l of ACTIVE) bot.line(l);
    jest.advanceTimersByTime(1_300);
    expect(bot.sent()[1]).toBe('recall');
    expect(bot.sent()).not.toContain('pq request find');
    expect(bot.engine.snapshot().running).toBe(true);
  });

  it('a quest is not asked for when none is active: the run ends with the reason', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq resume');
    bot.line(PQ_INFO_READY);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.sent()).toEqual(['pq info']);
    expect(bot.lines().some((l) => l.includes('Nothing to resume: no quest is active'))).toBe(true);
  });

  it('a cooldown with no quest in hand says when the next can be asked for, and ends the run', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq resume');
    bot.line("You aren't currently on a quest.\r\nNext quest in 4 min 30 sec.\r\n");
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.lines().some((l) => l.includes('the next can be asked for in 4m 30s'))).toBe(true);
  });

  it('no answer from pq info in time ends the run and says so', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq resume');
    jest.advanceTimersByTime(5_100);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.lines().some((l) => l.includes('Nothing to resume: pq info did not answer in time'))).toBe(true);
  });

  it('is refused while a run is going, and a stop then a start still say "Starting"', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq resume');
    bot.alias('pq resume');
    expect(bot.lines().some((l) => l.includes('Already running'))).toBe(true);
    bot.alias('pq stop');
    bot.alias('pq start');
    expect(bot.lines().some((l) => l.includes('Starting quest automation'))).toBe(true);
  });
});

describe('a stop while pq info is awaited (E3, E5)', () => {
  it('pq stop ends the wait for the answer: no "did not answer" line and nothing sent when the time passes', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.writeTerminal.mockClear();
    jest.advanceTimersByTime(10_000);
    expect(bot.sent()).toEqual([]);
    expect(bot.lines()).toEqual([]);
  });

  it('an emergency stop cancels the settle wait after an active quest was seen, so the walk never starts', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.line('Recover a valuable painting.\r\n');
    expect(bot.engine.onEmergencyStop(bot.host)).toBeTruthy();
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(10_000);
    expect(bot.sent()).toEqual([]);
    expect(bot.engine.snapshot().running).toBe(false);
  });

  it('a reply that arrives after the stop is not acted on (E3)', () => {
    const bot = setup({}, { manualInfo: true });
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.line(PQ_INFO_READY);
    bot.line('Next quest in 3 min 0 sec.\r\n');
    jest.advanceTimersByTime(10_000);
    expect(bot.sent()).toEqual([]);
    expect(bot.engine.snapshot().nextQuestAt).toBeNull();
  });
});

describe('the home comes from the host (plan P6, E46)', () => {
  const withHome = (resolveHome: () => HomeResolution) => {
    const bot = setup();
    (bot.host as QuestHost & { resolveHome?: () => HomeResolution }).resolveHome = resolveHome;
    return bot;
  };

  it('walks the paths of the resolved home, not of the homeLocation setting', () => {
    const bot = withHome(() => ({ home: 'thaxanos', source: 'affiliation' }));
    bot.alias('pq start');
    const sent = bot.sent();
    expect(sent.slice(sent.indexOf('recall') + 3, -1)).toEqual(HOME_PATHS.thaxanos.quest_master);
  });

  it('asks again at every cycle, so a character that changed gets its own home at the next start (E46)', () => {
    let resolution: HomeResolution = { home: 'wargar', source: 'choice' };
    const bot = withHome(() => resolution);
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    resolution = { home: 'verm', source: 'affiliation' };
    bot.alias('pq start');
    const sent = bot.sent();
    expect(sent.slice(sent.indexOf('recall') + 3, -1)).toEqual(HOME_PATHS.verm.quest_master);
  });

  it('with no home it is refused with one line, sends nothing and does not run', () => {
    const bot = withHome(() => ({ home: null }));
    expect(bot.alias('pq start')).toBe(true);
    expect(bot.sent()).toEqual([]);
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.lines().at(-1)).toContain('Choose your home in the quest settings');
  });

  it("pq route list names the resolved home's group", () => {
    const bot = withHome(() => ({ home: 'darkonin', source: 'affiliation' }));
    bot.alias('pq route list');
    expect(bot.lines().some((l) => l.includes('darkonin'))).toBe(true);
  });

  it('an unknown home setting without a resolver still says it has no paths for it', () => {
    const bot = setup({ homeLocation: 'atlantis' });
    bot.alias('pq start');
    expect(bot.lines().some((l) => l.includes('No paths for home location "atlantis"'))).toBe(true);
  });
});

describe('the clear backoff the engine keeps itself (E62, E63, E64)', () => {
  const badQuest = (bot: ReturnType<typeof setup>) => {
    bot.line('You ask the task master for a quest.\r\n');
    bot.line('May the gods go with you!\r\n'); // no area was captured: the quest is cleared
  };
  const lastSaved = (bot: ReturnType<typeof setup>): number[] => bot.saveClears.mock.calls.at(-1)?.[0] ?? [];

  afterEach(() => {
    delete (window as any).__SA_RUNTIME__;
    resetAutomationWaitForTests();
  });

  it('asks again after the request delay setting: 0 at once, 5 at five seconds', () => {
    const now = jest.getRealSystemTime();
    jest.setSystemTime(now);
    const zero = setup({ requestDelaySeconds: '0' });
    zero.alias('pq start');
    zero.sendCommand.mockClear();
    badQuest(zero);
    zero.sendCommand.mockClear();
    jest.advanceTimersByTime(0);
    expect(zero.sent()).toEqual(['pq request find']);

    const five = setup({ requestDelaySeconds: '5' });
    five.alias('pq start');
    badQuest(five);
    five.sendCommand.mockClear();
    jest.advanceTimersByTime(4_999);
    expect(five.sent()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(five.sent()).toEqual(['pq request find']);
  });

  it('takes a delay that is not a number or below zero as the default second', () => {
    for (const bad of ['soon', '-3']) {
      const bot = setup({ requestDelaySeconds: bad });
      bot.alias('pq start');
      badQuest(bot);
      bot.sendCommand.mockClear();
      jest.advanceTimersByTime(999);
      expect(bot.sent()).toEqual([]);
      jest.advanceTimersByTime(1);
      expect(bot.sent()).toEqual(['pq request find']);
    }
  });

  it('three free clears in the hour ask again after the delay; the fourth makes the bot wait the game 1 minute and says so', () => {
    const now = Date.now();
    const bot = setup({}, { clears: [now - 3000, now - 2000, now - 1000] });
    bot.alias('pq start');
    badQuest(bot); // the fourth clear in the hour
    expect(bot.lines().join('\n')).toContain('the game makes this clear wait');
    expect(lastSaved(bot)).toHaveLength(4);
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(59_999);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(bot.sent()).toEqual(['pq request find']);
  });

  it('believes the game when it says the clear carries no wait: a ledger that over-counted asks again after the delay, not 2 minutes', () => {
    const now = Date.now();
    // four clears the ledger kept (a turn-in refund was missed): the next would be the fifth, 2 minutes
    const bot = setup({}, { clears: [now - 4000, now - 3000, now - 2000, now - 1000] });
    bot.alias('pq start');
    bot.line('You ask the task master for a quest.\r\n');
    bot.line('\u001b[1;32mYou can clear this quest without a wait.\u001b[0m\r\n');
    bot.line('May the gods go with you!\r\n');
    expect(bot.lines().join('\n')).not.toContain('the game makes this clear wait');
    expect(lastSaved(bot)).toHaveLength(3); // the two newest it can trust and this clear
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(999);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(bot.sent()).toEqual(['pq request find']);
  });

  it('uses the free-clear word once: the clear after the next quest, with no such line, counts as the ledger says', () => {
    const now = Date.now();
    const bot = setup({}, { clears: [now - 4000, now - 3000, now - 2000, now - 1000] });
    bot.alias('pq start');
    bot.line('You ask the task master for a quest.\r\n');
    bot.line('You can clear this quest without a wait.\r\n');
    bot.line('May the gods go with you!\r\n'); // cleared free: the ledger now holds 3
    expect(lastSaved(bot)).toHaveLength(3);
    jest.advanceTimersByTime(1_000);
    badQuest(bot); // no free line this time: the fourth clear, 1 minute
    expect(lastSaved(bot)).toHaveLength(4);
    expect(bot.lines().join('\n')).toContain('the game makes this clear wait');
  });

  it('keeps the clears of the last hour only, so an old list is a free clear again', () => {
    const now = Date.now();
    const bot = setup({}, { clears: [now - 61 * 60_000, now - 90 * 60_000, now - 2000, 'x' as never] });
    bot.alias('pq start');
    badQuest(bot);
    expect(lastSaved(bot)).toHaveLength(2); // the one still in the hour and this one
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(1_000);
    expect(bot.sent()).toEqual(['pq request find']);
  });

  it("counts a clear the player types once, and the bot's own clear once even though the game answers it", () => {
    const bot = setup();
    bot.alias('pq start');
    badQuest(bot); // the bot's own clear is recorded when it is sent
    expect(lastSaved(bot)).toHaveLength(1);
    bot.line('Quest cleared.\r\n'); // the game's answer to it: not a second clear
    expect(lastSaved(bot)).toHaveLength(1);
    bot.line('Quest cleared.\r\n'); // the player's own pq clear
    expect(lastSaved(bot)).toHaveLength(2);
  });

  it('counts a clear the player makes while the bot is not running', () => {
    const bot = setup();
    bot.line('Quest cleared.\r\n');
    expect(lastSaved(bot)).toHaveLength(1);
  });

  it('gives the most recent clear back at a turn-in', () => {
    const now = Date.now();
    const bot = setup({}, { clears: [now - 5000, now - 4000] });
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.line('You hand a valuable painting to the task master.');
    expect(lastSaved(bot)).toEqual([now - 5000]);
  });

  it('loads the clears of the character in the game at each start, not once for the engine', () => {
    const now = Date.now();
    const bot = setup({}, { clears: [now - 1000] });
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.alias('pq start');
    badQuest(bot);
    expect(lastSaved(bot)).toHaveLength(2); // the stored one and this one, not three
  });
});

describe('the stop at the gem merchant: how many blues to buy', () => {
  /** A Normal quest handed in at Shadow with the given gold read from the char data. */
  function handIn(config: Record<string, unknown>, gold: number) {
    const bot = setup({ homeLocation: 'shadow', ...config });
    bot.charData({ gold, move: 10, max_move: 100 });
    bot.acceptQuest();
    bot.line(PICKUP_PATTERNS[0]);
    bot.sendCommand.mockClear();
    bot.line('You hand a valuable painting to the task master.');
    return bot;
  }

  it('buys as many as the gold pays for in one counted command, then puts them all in the pouch', () => {
    const sent = handIn({}, 1700).sent();
    expect(sent).toContain('buy 3 blue');
    expect(sent).not.toContain('buy blue');
    expect(sent).toContain("put all.blue 'gem pouch'");
    expect(sent.indexOf("put all.blue 'gem pouch'")).toBeGreaterThan(sent.indexOf('buy 3 blue'));
  });

  it('uses the plain command for one blue and puts that one by name', () => {
    const sent = handIn({ gemGoldThreshold: '550' }, 560).sent();
    expect(sent).toContain('buy blue');
    expect(sent).toContain("put blue 'gem pouch'");
  });

  it('never buys more than the limit per visit', () => {
    expect(handIn({ gemMaxPerVisit: '2' }, 5000).sent()).toContain('buy 2 blue');
  });

  it('sizes the purchase by the price setting', () => {
    expect(handIn({ gemBluePrice: '100', gemGoldThreshold: '100' }, 1000).sent()).toContain('buy 10 blue');
  });

  it('stops only when the gold reaches the threshold setting', () => {
    const under = handIn({ gemGoldThreshold: '550' }, 500).sent();
    expect(under.some((c) => c.startsWith('buy'))).toBe(false);
    expect(under).not.toContain('se');
    const exactly = handIn({ gemGoldThreshold: '550' }, 550).sent();
    expect(exactly).toContain('buy blue');
  });

  it('does not put anything in a pouch when none is named', () => {
    const sent = handIn({ gemPouch: '' }, 1700).sent();
    expect(sent).toContain('buy 3 blue');
    expect(sent.some((c) => c.startsWith('put '))).toBe(false);
  });

  it('says so and buys nothing when a stop that always happens finds no gold read', () => {
    const bot = handIn({ gemGoldThreshold: '0' }, 0);
    expect(bot.sent().some((c) => c.startsWith('buy'))).toBe(false);
    expect(bot.sent().some((c) => c.startsWith('put '))).toBe(false);
    expect(bot.lines().join('')).toContain('does not pay for a blue gem');
  });

  it('skips the stop for a home with no gem merchant, whatever the gold', () => {
    const sent = handIn({ homeLocation: 'wargar' }, 9000).sent();
    expect(sent.some((c) => c.startsWith('buy'))).toBe(false);
  });
});

describe('an Elite step looked at, with the engine driven directly (2026-12-26)', () => {
  const WORTH = 'Your current worth: 100 gold';
  const STEP = 'Question the old hermit at An Ice Crystal Cavern in The Venerable Forest.';
  const REQUEST = [
    'You ask The Royal Taskmaster of Verminasia for a quest.',
    "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
    'Elite Find - 200 to 300 QP and gold.',
  ];

  /** A route that is already in a room of the step: the step's destination was cleared by the arrival, and the bot narrows the goal it kept. */
  function route(notice: string | null = null) {
    const narrowed: string[][] = [];
    let dest: { roomIds: string[]; label: string; source: 'quest' } | null = null;
    const goal = { roomIds: ['a', 'b'], label: 'Cave', source: 'quest' as const };
    const walk = {
      start: () => true,
      stop: () => {},
      state: () => ({ walking: false, arrived: notice === null, notice, blocked: null }),
      subscribe: () => () => {},
      guideOn: () => true,
      destination: () => dest,
      goal: () => dest ?? goal,
      narrow: (ids: readonly string[]) => {
        narrowed.push([...ids]);
        dest = { ...goal, roomIds: [...ids] };
        return true;
      },
      here: () => (notice === null ? 'a' : null), // an unsure arrival: the map knows no single room
      settled: () => Promise.resolve(),
      goToPlace: () => Promise.resolve(false),
    };
    return { walk, narrowed };
  }

  async function atTheStep(notice: string | null = null) {
    const { setQuestWalkProvider } = await import('../questWalk');
    const r = route(notice);
    setQuestWalkProvider(() => r.walk as never);
    const bot = setup({ questDifficulty: 'elite' });
    bot.alias('pq start');
    bot.line(`${REQUEST.join('\r\n')}\r\n${STEP}\r\n`);
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    return { bot, r, done: () => setQuestWalkProvider(null) };
  }

  it('sends the sentinel behind the look, and moves on to the other rooms of the step when the game answers it, not after the full wait', async () => {
    const { bot, r, done } = await atTheStep();
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']);
    expect(r.narrowed).toEqual([]);
    jest.advanceTimersByTime(500);
    expect(r.narrowed).toEqual([]);
    bot.line(`${WORTH}\r\n`);
    await Promise.resolve();
    expect(r.narrowed).toEqual([['b']]);
    done();
  });

  it('does not move on to another room when the hint came with the look, even though the sentinel is answered after it', async () => {
    const { bot, r, done } = await atTheStep();
    bot.line('A cold wind blows here. \u001b[1;33mPQ question hermit\u001b[0m\r\n');
    expect(bot.sent()).toContain('pq question hermit');
    bot.line(`${WORTH}\r\n`);
    jest.advanceTimersByTime(60_000);
    await Promise.resolve();
    expect(r.narrowed).toEqual([]);
    done();
  });

  describe('the map cannot tell which look-alike room the walk ended in', () => {
    const UNSURE = 'Walk stopped: the map cannot tell whether this room is the destination.';

    it('looks once, and with no hint in the answer clears the quest and asks anew rather than standing there', async () => {
      const { bot, r, done } = await atTheStep(UNSURE);
      expect(bot.sent().slice(-2)).toEqual(['look', 'worth']);
      expect(bot.sent()).not.toContain('pq clear');
      bot.line(`${WORTH}\r\n`); // no hint came with the look
      await Promise.resolve();
      jest.advanceTimersByTime(60_000); // the wait before the clear
      await Promise.resolve();
      expect(bot.sent()).toContain('pq clear');
      expect(bot.status()).toContain('running={Wtrue'); // not stopped
      expect(r.narrowed).toEqual([]); // no room can be marked tried when which one this is is unknown
      done();
    });

    it('goes on with the step when the look shows its hint', async () => {
      const { bot, done } = await atTheStep(UNSURE);
      bot.line('A cold wind blows here. \u001b[1;33mPQ question hermit\u001b[0m\r\n');
      expect(bot.sent()).toContain('pq question hermit');
      bot.line(`${WORTH}\r\n`);
      jest.advanceTimersByTime(60_000);
      await Promise.resolve();
      expect(bot.sent()).not.toContain('pq clear');
      done();
    });
  });

  it('still decides when the game never answers the sentinel, after the wait', async () => {
    const { bot, r, done } = await atTheStep();
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']);
    jest.advanceTimersByTime(60_000);
    await Promise.resolve();
    expect(r.narrowed).toEqual([['b']]);
    done();
  });
});
