import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { createQuestBotPlugin } from './questbot.plugin';

const route = (path: string) => path.split(', ');

const VERM_QUEST_MASTER = route('n, nw');
const VERM_JUSTICE_BIND = route(
  'se, s, s, s, s, s, s, s, s, s, s, open south, s, s, s, s, w, s, s, s, s, s, s, s, sw, w, w, sw, s, sw, w',
);
const VERM_TO_RESTING_ROOM = route('s, w, w, n, e, n, n, w, w, w, n, n, n, n, n, w, w');
const VERM_TO_QUEST_MASTER = route('e, e, s, s, s, s, s, e, e, e, s, s, w, s, e, e, n, n, nw');
const SHADOW_QUEST_MASTER = route('open south, s, s, w, w, w, s, s, s, s, s, s, e, e, e, s, s, w, s, e, e, n, n, n, w');
const RECALL = ['recall', 'cast refresh', 'cast refresh'];

function setup(config: Record<string, unknown> = {}) {
  const plugin = createQuestBotPlugin();
  const sent: string[] = [];
  const api = {
    connectionId: 'test',
    pluginId: 'questbot',
    sendCommand: (cmd: string) => sent.push(cmd),
    writeTerminal: () => {},
    getConfig: () => ({ homeLocation: 'verm', autoRestart: true, ...config }),
  } as unknown as PluginRuntimeApi;

  const line = (rawText: string) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText } });
  /** Runs `step` and returns only the commands it sent. */
  const commandsFrom = (step: () => void) => {
    sent.length = 0;
    step();
    return [...sent];
  };
  const start = () => plugin.onAlias!(api, 'pq start');
  const acceptQuest = (area: string, room: string) => {
    line("The Questor says 'Vile thieves have stolen a bright green emerald from the royal treasury!'");
    line(`The Questor says 'Look in the general vicinity of ${area} for ${room}!'`);
    line("The Questor says 'May the gods go with you!'");
  };

  const gold = (amount: number) => plugin.onEvent!(api, { name: 'game:char-data', payload: { gold: amount } });
  /** Plays a started quest through to the hand-in and returns what the hand-in sends. */
  const turnIn = () => {
    start();
    acceptQuest('gahboom hill', 'philosophy guild');
    line('You get a bright green emerald.');
    return commandsFrom(() => line('You hand a bright green emerald to the Questor.'));
  };

  return { plugin, line, commandsFrom, start, acceptQuest, gold, turnIn };
}

describe('questbot Verminasia routes', () => {
  it('walks from recall to the quest master on start', () => {
    const bot = setup();

    expect(bot.commandsFrom(bot.start)).toEqual([
      'recall',
      'cast refresh',
      'cast refresh',
      ...VERM_QUEST_MASTER,
      'pq request find',
    ]);
  });

  it.each(['gahboom hill', 'a blazing aurora'])('walks overland to the justice bind for %s', (area) => {
    const bot = setup();
    bot.start();
    const room = area === 'gahboom hill' ? 'philosophy guild' : 'the silver ascent';

    const commands = bot.commandsFrom(() => bot.acceptQuest(area, room));

    expect(commands.slice(0, VERM_JUSTICE_BIND.length)).toEqual(VERM_JUSTICE_BIND);
    expect(commands).not.toContain('enter ark');
  });

  it('walks from recall to the resting room after turning in', () => {
    expect(setup().turnIn()).toEqual([...RECALL, ...VERM_TO_RESTING_ROOM, 'land', 'wear helm', 'rest cot']);
  });

  it('walks from the resting room to the quest master when auto-restarting', () => {
    const bot = setup();
    bot.start();

    expect(bot.commandsFrom(() => bot.line('You can now quest again.'))).toEqual([
      'stand',
      'c fly',
      'c pass',
      'c sanc',
      ...VERM_TO_QUEST_MASTER,
      'pq request find',
    ]);
  });
});

describe('questbot "Rest at quest master"', () => {
  const ON = { restAtQuestMaster: true };

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is an off-by-default checkbox in the config UI', () => {
    const schema = createQuestBotPlugin().configSchema!;

    expect(schema.defaults?.restAtQuestMaster).toBe(false);
    expect(schema.fields).toContainEqual(
      expect.objectContaining({ key: 'restAtQuestMaster', type: 'boolean', label: 'Rest at quest master' }),
    );
  });

  it('rests in place after turning in, without a second recall', () => {
    expect(setup(ON).turnIn()).toEqual(['land', 'wear helm', 'rest']);
  });

  it('keeps a rest command that names no furniture', () => {
    expect(setup({ ...ON, homeLocation: 'darkonin' }).turnIn()).toEqual(['stand']);
  });

  it('still returns the bees to their container', () => {
    expect(setup({ ...ON, beeContainer: 'shelf' }).turnIn()).toEqual(['land', 'wear helm', 'rest', 'put bees shelf']);
  });

  it('recalls and walks back to the quest master after visiting the gem merchant', () => {
    const bot = setup({ ...ON, homeLocation: 'shadow', gemPouch: 'gem pouch' });
    bot.gold(600);

    expect(bot.turnIn()).toEqual([
      ...route('e, s, s, s, s, s, w, n, buy blue'),
      "put blue 'gem pouch'",
      ...RECALL,
      ...SHADOW_QUEST_MASTER,
      'wear helm',
      'land',
      'rest',
    ]);
  });

  it('rests in place when there is too little gold for the gem merchant', () => {
    const bot = setup({ ...ON, homeLocation: 'shadow' });
    bot.gold(599);

    expect(bot.turnIn()).toEqual(['wear helm', 'land', 'rest']);
  });

  it('auto-restarts with buffs only, sending none of the movement', () => {
    const bot = setup({ ...ON, homeLocation: 'shadow' });
    bot.start();

    expect(bot.commandsFrom(() => bot.line('You can now quest again.'))).toEqual([
      'stand',
      'c fly',
      'c pass',
      'pq request find',
    ]);
  });

  it('still walks from the resting room if the box is ticked after resting there', () => {
    const config = { restAtQuestMaster: false };
    const bot = setup(config);
    bot.turnIn();
    config.restAtQuestMaster = true;

    expect(bot.commandsFrom(() => bot.line('You can now quest again.'))).toEqual([
      'stand',
      'c fly',
      'c pass',
      'c sanc',
      ...VERM_TO_QUEST_MASTER,
      'pq request find',
    ]);
  });

  it('does not walk if the box is unticked after resting at the quest master', () => {
    const config = { restAtQuestMaster: true };
    const bot = setup(config);
    bot.turnIn();
    config.restAtQuestMaster = false;

    expect(bot.commandsFrom(() => bot.line('You can now quest again.'))).toEqual([
      'stand',
      'c fly',
      'c pass',
      'c sanc',
      'pq request find',
    ]);
  });

  it('recalls to the quest master after three unknown-area quests', () => {
    jest.useFakeTimers();
    const bot = setup(ON);
    bot.start();
    for (let attempt = 0; attempt < 2; attempt++) {
      bot.acceptQuest('nowhere', 'a room');
      jest.advanceTimersByTime(45_000);
    }

    expect(bot.commandsFrom(() => bot.acceptQuest('nowhere', 'a room'))).toEqual([
      ...RECALL,
      ...VERM_QUEST_MASTER,
      'land',
      'wear helm',
      'rest',
    ]);
  });

  it('recalls to the quest master when it gives up requesting quests', () => {
    const bot = setup(ON);
    bot.start();
    bot.line('You can now quest again.');
    bot.line('You can now quest again.');

    expect(bot.commandsFrom(() => bot.line('You can now quest again.'))).toEqual([
      ...RECALL,
      ...VERM_QUEST_MASTER,
      'land',
      'wear helm',
      'rest',
    ]);
  });
});
