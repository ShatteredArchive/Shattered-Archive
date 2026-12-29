// The Verminasia walks (PR #194) and the "Rest at quest master" setting: what the engine sends to the game, in order.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { createQuestBotPlugin } from './questEngineTestKit';

const route = (path: string): string[] => path.split(', ');

const QUEST_MASTER = route('n, nw');
const JUSTICE_BIND = route(
  'se, s, s, s, s, s, s, s, s, s, s, open south, s, s, s, s, w, s, s, s, s, s, s, s, sw, w, w, sw, s, sw, w',
);
const TO_RESTING_ROOM = route('s, w, w, n, e, n, n, w, w, w, n, n, n, n, n, w, w');
const TO_QUEST_MASTER = route('e, e, s, s, s, s, s, e, e, e, s, s, w, s, e, e, n, n, nw');
const CASTS = ['stand', 'c fly', 'c pass', 'c sanc'];

function setup(config: Record<string, unknown> = {}) {
  const plugin = createQuestBotPlugin();
  const sent: string[] = [];
  const settings: Record<string, unknown> = {
    ...plugin.configSchema!.defaults,
    homeLocation: 'verm',
    autoRestart: true,
    ...config,
  };
  const api = {
    connectionId: 'test',
    pluginId: 'questbot',
    sendCommand: (cmd: string) => sent.push(cmd),
    writeTerminal: () => {},
    getConfig: () => settings,
    updateConfig: () => {},
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;

  const line = (rawText: string) =>
    plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText } } as never);
  /** Runs `step` and returns only the commands it sent. */
  const commandsFrom = (step: () => void): string[] => {
    sent.length = 0;
    step();
    return [...sent];
  };
  const start = () => void plugin.onAlias!(api, 'pq start');
  const acceptQuest = (area: string, room: string) => {
    line("The Questor says 'Vile thieves have stolen a bright green emerald from the royal treasury!'");
    line(`The Questor says 'Look in the general vicinity of ${area} for ${room}!'`);
    line("The Questor says 'May the gods go with you!'");
  };
  const gold = (amount: number) => plugin.onEvent!(api, { name: 'game:char-data', payload: { gold: amount } } as never);
  /** Plays a started quest through to the hand-in and returns what the reward sends. */
  const turnIn = () => {
    start();
    acceptQuest('gahboom hill', 'philosophy guild');
    line('You get a bright green emerald.');
    return commandsFrom(() => line('You hand a bright green emerald to the Questor.'));
  };
  const questAgain = () => commandsFrom(() => line('You can now quest again.'));

  return { plugin, api, settings, line, commandsFrom, start, acceptQuest, gold, turnIn, questAgain };
}

beforeEach(() => {
  localStorage.clear();
  resetEmergencyStopForTests();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

/** The index at which `part` appears as a run of consecutive commands, or -1. */
const runAt = (commands: string[], part: string[]): number =>
  commands.findIndex((_, i) => part.every((cmd, j) => commands[i + j] === cmd));

describe('Verminasia walks', () => {
  it.each([
    ['gahboom hill', 'philosophy guild'],
    ['a blazing aurora', 'the silver ascent'],
  ])('goes overland to the justice bind for %s', (area, room) => {
    const bot = setup();
    bot.start();

    const commands = bot.commandsFrom(() => bot.acceptQuest(area, room));

    expect(runAt(commands, JUSTICE_BIND)).toBeGreaterThanOrEqual(0);
    expect(commands).not.toContain('enter ark');
  });

  it('walks from recall to the resting room after the hand-in', () => {
    const commands = setup().turnIn();

    expect(commands[0]).toBe('recall');
    expect(commands.slice(commands.indexOf(TO_RESTING_ROOM[0]))).toEqual(TO_RESTING_ROOM);
  });

  it('walks from the resting room to the quest master for the next quest', () => {
    const bot = setup();
    bot.turnIn();

    expect(bot.questAgain()).toEqual([...CASTS, ...TO_QUEST_MASTER, 'pq request find']);
  });
});

describe('Rest at quest master', () => {
  const ON = { restAtQuestMaster: true, afterQuestCommands: 'land; rest cot' };

  it('is off by default', () => {
    expect(createQuestBotPlugin().configSchema!.defaults?.restAtQuestMaster).toBe(false);
  });

  it('rests where it stands after the hand-in, without the furniture', () => {
    expect(setup(ON).turnIn()).toEqual(['land', 'rest']);
  });

  it('sends the commands as written when off', () => {
    expect(setup({ afterQuestCommands: 'land; rest cot' }).turnIn().slice(-2)).toEqual(['land', 'rest cot']);
  });

  it('asks for the next quest after the casts, with no walking', () => {
    const bot = setup(ON);
    bot.turnIn();

    expect(bot.questAgain()).toEqual([...CASTS, 'pq request find']);
  });

  it('still walks from the resting room if ticked after resting there', () => {
    const bot = setup();
    bot.turnIn();
    bot.settings.restAtQuestMaster = true;

    expect(bot.questAgain()).toEqual([...CASTS, ...TO_QUEST_MASTER, 'pq request find']);
  });

  it('does not walk if unticked after resting at the quest master', () => {
    const bot = setup(ON);
    bot.turnIn();
    bot.settings.restAtQuestMaster = false;

    expect(bot.questAgain()).toEqual([...CASTS, 'pq request find']);
  });

  it('walks from recall on a new run, whatever the last one left behind', () => {
    const bot = setup(ON);
    bot.turnIn();
    void bot.plugin.onAlias!(bot.api, 'pq stop');

    const commands = bot.commandsFrom(bot.start);

    expect(commands).toContain('recall');
    expect(commands.slice(commands.indexOf('n'))).toEqual([...QUEST_MASTER, 'pq request find']);
  });

  it('recalls and walks back after a gem store visit', () => {
    const bot = setup({ ...ON, homeLocation: 'shadow', gemPouch: 'gem pouch' });
    bot.gold(5_000);

    const commands = bot.turnIn();

    expect(commands).toContain('buy 9 blue');
    expect(commands.indexOf('recall')).toBeGreaterThan(commands.indexOf('buy 9 blue'));
    expect(commands).not.toContain('enter mirror');
    expect(commands.slice(-20)).toEqual([
      ...route('se, e, e, s, s, s, s, s, w, w, w, w, w, n, n, n, n, nw'),
      'land',
      'rest',
    ]);
  });

  it('recalls to the quest master after three quests in unknown areas', () => {
    const bot = setup(ON);
    bot.start();
    for (let attempt = 0; attempt < 2; attempt++) {
      bot.acceptQuest('nowhere', 'a room');
      jest.advanceTimersByTime(45_000);
    }

    const commands = bot.commandsFrom(() => bot.acceptQuest('nowhere', 'a room'));

    expect(commands[0]).toBe('recall');
    expect(commands.slice(commands.indexOf('n'))).toEqual([...QUEST_MASTER, 'land', 'rest']);
  });
});
