import {
  holdEmergencyStopForTests,
  isEmergencyStopHeld,
  resetEmergencyStopForTests,
  runAsScript,
} from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import { createQuestEngine, type QuestHost } from './questEngine';
import {
  createQuestController,
  getActiveQuestController,
  setActiveQuestController,
  type QuestController,
} from './questController';
import { tryQuestCommand } from './questCommands';
import { QUEST_DEFAULTS } from './questConfig';

jest.mock('../plugins/core-plugins/questbot-stats-idb', () => ({
  finalizeSession: jest.fn().mockResolvedValue(undefined),
  incrementSessionCount: jest.fn().mockResolvedValue(undefined),
  loadAllAreaStats: jest.fn().mockResolvedValue([]),
  loadAllTime: jest.fn().mockResolvedValue({}),
  recordQuestCompletion: jest.fn().mockResolvedValue(undefined),
  resetStats: jest.fn().mockResolvedValue(undefined),
}));

function setup(config: Record<string, unknown> = {}, inGame = true) {
  const engine = createQuestEngine();
  // Normal unless a test says otherwise: an Elite start needs the route guide, which most of these tests have no reason to fake
  const cfg: Record<string, unknown> = { ...QUEST_DEFAULTS, questDifficulty: 'normal', ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const host: QuestHost = { getConfig: () => cfg, sendCommand, writeTerminal, updateConfig: jest.fn() };
  const state = { inGame };
  const controller = createQuestController({ engine, host, isInGame: () => state.inGame });
  const said = () => writeTerminal.mock.calls.map((c) => String(c[0]));
  return { engine, host, controller, sendCommand, writeTerminal, said, state, cfg };
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
  setActiveQuestController(null);
  setQuestWalkProvider(null);
});
afterEach(() => jest.useRealTimers());

describe('start', () => {
  it('is refused with a visible reason when no character is in the game, and sends nothing (E22)', () => {
    const bot = setup({}, false);
    expect(bot.controller.start()).toEqual({ ok: false, reason: 'not-in-game' });
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.said().at(-1)).toContain('no character is in the game');
    expect(bot.engine.snapshot().running).toBe(false);
  });

  it('starts when a character is in the game, and the engine walks to the quest master', () => {
    const bot = setup();
    expect(bot.controller.start()).toEqual({ ok: true });
    expect(bot.engine.snapshot().running).toBe(true);
    expect(bot.sendCommand.mock.calls[0][0]).toBe('pq info'); // the game is asked first; the walk follows its answer
  });

  it("is refused with the engine's reason when no home can be told, and nothing is sent (E46)", () => {
    const bot = setup();
    (bot.host as QuestHost & { resolveHome?: () => { home: null } }).resolveHome = () => ({ home: null });
    expect(bot.controller.start()).toEqual({ ok: false, reason: 'no-home' });
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.engine.snapshot().running).toBe(false);
  });

  it('a second start while one runs is refused as already running and sends nothing more (E39)', () => {
    const bot = setup();
    bot.controller.start();
    bot.sendCommand.mockClear();
    expect(bot.controller.start()).toEqual({ ok: false, reason: 'already-running' });
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('a start from a script while the emergency stop holds is refused, and a start by hand runs (E44)', () => {
    holdEmergencyStopForTests();
    const bot = setup();
    expect(runAsScript(() => bot.controller.start())).toEqual({ ok: false, reason: 'held' });
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.controller.start()).toEqual({ ok: true });
  });

  it('an Elite start without the route guide on is refused with that reason', () => {
    const bot = setup({ questDifficulty: 'elite' });
    expect(bot.controller.start()).toEqual({ ok: false, reason: 'guide-off' });
    expect(bot.said().at(-1)).toContain('Guide me for quests');
  });

  it('an Elite start with the route guide on goes ahead', () => {
    const walk = { guideOn: () => true, here: () => null } as unknown as QuestWalk;
    setQuestWalkProvider(() => walk);
    const bot = setup({ questDifficulty: 'elite' });
    expect(bot.controller.start()).toEqual({ ok: true });
  });
});

describe('resume', () => {
  it('is refused with a visible reason when no character is in the game, and sends nothing', () => {
    const bot = setup({}, false);
    expect(bot.controller.resume()).toEqual({ ok: false, reason: 'not-in-game' });
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.said().at(-1)).toContain('no character is in the game');
  });

  it('asks the game which quest is active and nothing else, with a character in the game', () => {
    const bot = setup();
    expect(bot.controller.resume()).toEqual({ ok: true });
    expect(bot.engine.snapshot().running).toBe(true);
    expect(bot.sendCommand.mock.calls.map((c) => c[0])).toEqual(['pq info']);
    expect(bot.said().join('')).toContain('Resuming');
  });

  it("is refused with the engine's reason (already running, held, no home) like a start", () => {
    const bot = setup();
    bot.controller.resume();
    expect(bot.controller.resume()).toEqual({ ok: false, reason: 'already-running' });
    holdEmergencyStopForTests();
    const held = setup();
    expect(runAsScript(() => held.controller.resume())).toEqual({ ok: false, reason: 'held' });
    const homeless = setup();
    (homeless.host as QuestHost & { resolveHome?: () => { home: null } }).resolveHome = () => ({ home: null });
    expect(homeless.controller.resume()).toEqual({ ok: false, reason: 'no-home' });
  });
});

describe('stop', () => {
  it('stops a running job and says so, and with nothing running just says so', () => {
    const bot = setup();
    bot.controller.start();
    bot.controller.stop();
    expect(bot.engine.snapshot().running).toBe(false);
    expect(bot.said().at(-1)).toContain('Stopped');
    bot.controller.stop();
    expect(bot.engine.snapshot().running).toBe(false);
  });
});

describe('typed commands', () => {
  it('pq start and pq stop go through the controller, so a typed start is refused with no character too', () => {
    const bot = setup({}, false);
    expect(bot.controller.command('pq start')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(false);
    bot.state.inGame = true;
    expect(bot.controller.command('  PQ START ')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(true);
    expect(bot.controller.command('pq stop')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(false);
  });

  it('pq resume goes through the controller too: refused with no character, a resume with one', () => {
    const bot = setup({}, false);
    expect(bot.controller.command('pq resume')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(false);
    bot.state.inGame = true;
    expect(bot.controller.command(' PQ Resume ')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(true);
    expect(bot.sendCommand.mock.calls.map((c) => c[0])).toEqual(['pq info']);
  });

  it.each(['pq status', 'pq debug', 'pq areas', 'pq stats reset', 'pq route list wargar'])('takes %s', (line) => {
    const bot = setup();
    expect(bot.controller.command(line)).toBe(true);
  });

  it.each(['pq request find', 'pq info', 'pq complete', 'pq buy egg', 'pq', 'look', 'cast refresh', ''])(
    'does not take %p: the game has its own, so it goes on to the game (E44)',
    (line) => {
      const bot = setup();
      expect(bot.controller.command(line)).toBe(false);
      expect(bot.sendCommand).not.toHaveBeenCalled();
    },
  );

  it('the text of an emergency stop binding passes through without stopping anything or taking the hold (E7)', () => {
    const bot = setup();
    bot.controller.start();
    expect(bot.controller.command('stop all')).toBe(false);
    expect(bot.engine.snapshot().running).toBe(true);
    expect(isEmergencyStopHeld()).toBe(false);
  });

  it('flee is not taken, though it ends the resume wait after a fight', () => {
    const bot = setup();
    expect(bot.controller.command('flee')).toBe(false);
  });
});

describe('tryQuestCommand', () => {
  it('takes nothing while no controller is running, so a line goes to the game as before', () => {
    expect(getActiveQuestController()).toBeNull();
    expect(tryQuestCommand('pq start')).toBe(false);
  });

  it('hands the line to the running controller, and lets go of it when it is cleared', () => {
    const bot = setup();
    setActiveQuestController(bot.controller as QuestController);
    expect(getActiveQuestController()).toBe(bot.controller);
    expect(tryQuestCommand('pq start')).toBe(true);
    expect(bot.engine.snapshot().running).toBe(true);
    expect(tryQuestCommand('pq info')).toBe(false);
    setActiveQuestController(null);
    expect(tryQuestCommand('pq stop')).toBe(false);
    expect(bot.engine.snapshot().running).toBe(true);
  });
});
