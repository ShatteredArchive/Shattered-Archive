// The sale at the gem merchant and the rooms of the steps (Phase 12 of 2026-12-23_quest-tool-window-and-shadow-route-fixes): a rule can keep the
// item for the vault when the shop holds enough of it or would pay too little, and a step can name the room it must be done in. The engine is
// driven through a fake host whose game answers `list` with the shop's rows and whose room the test moves.
import { createQuestEngine, type QuestHost } from './questEngine';
import { PQ_INFO_READY } from './questEngineTestKit';
import { QUEST_AREAS } from './questAreas';
import { PICKUP_PATTERNS } from './questText';
import { resetAutomationWaitForTests } from '../automationWait/automationWait';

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

const AREA = Object.keys(QUEST_AREAS)[0];
const ROOM = Object.keys(QUEST_AREAS[AREA].walk_paths)[0];
const VAULT = { commands: 'put flat vault', item: 'flatware', baseGold: 150, whenShopHolds: 3 };
const rule = (over: Record<string, unknown> = {}) =>
  JSON.stringify([{ area: AREA, sell: 'sell flat', vault: { ...VAULT, ...over } }]);

const DEFAULTS: Record<string, unknown> = {
  homeLocation: 'shadow',
  questDifficulty: 'normal',
  startAlias: '',
  beeContainer: '',
  gemPouch: 'gem pouch',
  gemGoldThreshold: '550',
  autoRestart: true,
  debug: false,
  routeOverrides: JSON.stringify({ 'shadow:vault': ['s', 'w'] }),
  refreshCommand: 'cast refresh',
  eggQpThreshold: '0',
  eggContainer: '',
  afterPickupRules: rule(),
  stepRooms: '{}',
};

interface Options {
  /** What the shop's list shows for the item: a number held, 'none' for the "--" row, or null for a list with no row for it. */
  shop: number | 'none' | null;
  room: string | null;
}

function setup(config: Record<string, unknown> = {}, options: Partial<Options> = {}) {
  const state: Options = { shop: 0, room: null, ...options };
  const engine = createQuestEngine();
  const cfg: Record<string, unknown> = { ...DEFAULTS, ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const line = (rawText: string) =>
    engine.onEvent(host, { name: 'shatteredarchive:raw-data', payload: { rawText } } as never);
  let startAsking = false;
  const host: QuestHost = {
    getConfig: () => cfg,
    sendCommand: (cmd) => {
      if (cmd === 'pq info' && startAsking) {
        startAsking = false;
        line(PQ_INFO_READY);
        return;
      }
      sendCommand(cmd);
      if (cmd === 'list') {
        line('[Lv Blues Silver Qty] Item\r\n');
        if (state.shop !== null)
          line(`[40     0  16665  ${state.shop === 'none' ? '--' : state.shop} ] a set of golden flatware\r\n`);
        line('[ 0     1   5550 -- ] a blue diamond\r\n');
      }
    },
    writeTerminal,
    updateConfig: jest.fn(),
    loadClears: () => [],
    saveClears: jest.fn(),
    roomTitle: () => state.room,
  };
  const alias = (cmd: string) => {
    if (cmd === 'pq start') startAsking = true;
    return engine.onAlias(host, cmd);
  };
  const charData = (payload: Record<string, unknown>) =>
    engine.onEvent(host, { name: 'game:char-data', payload } as never);
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const said = () => writeTerminal.mock.calls.map((c) => String(c[0])).join('');
  /** A Normal quest handed in with the given gold read: the stop at the store happens at once. */
  const handIn = (gold = 1700, collected = true) => {
    charData({ gold, move: 100, max_move: 100 });
    alias('pq start');
    line('You ask the task master for a quest.');
    line("The task master says 'Vile thieves have stolen a valuable painting from the royal treasury!'");
    line(`The task master says 'Look in the general vicinity of ${AREA} for ${ROOM}!'`);
    line('May the gods go with you!');
    line(PICKUP_PATTERNS[0]);
    if (collected) line('You get a set of golden flatware from a wooden china cabinet.\r\n');
    sendCommand.mockClear();
    line('You hand a valuable painting to the task master.');
  };
  /** The recall that follows the stop, and the walk after it, once the movement check is through. */
  const finish = () => {
    charData({ gold: 1700, move: 100, max_move: 100 });
    jest.advanceTimersByTime(20000);
  };
  return { alias, line, charData, sent, said, handIn, finish, state, cfg };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  resetAutomationWaitForTests();
});

describe('a rule with a vault: sell while the shop pays, keep it when it does not', () => {
  it('sells at once when the shop holds none, after asking for its list', () => {
    const bot = setup({}, { shop: 'none' });
    bot.handIn();
    const sent = bot.sent();
    expect(sent).toContain('list');
    expect(sent.indexOf('sell flat')).toBeGreaterThan(sent.indexOf('list'));
    expect(sent).not.toContain('put flat vault');
    expect(bot.said()).toContain('Selling the item: the shop holds 0, the offer would be about 150 gold');
  });

  it('sells when the shop holds fewer than the limit', () => {
    const bot = setup({}, { shop: 2 });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
    bot.finish();
    expect(bot.sent()).not.toContain('put flat vault');
  });

  it('keeps the item when the shop holds the limit, buys the blues, and puts it in the vault after the walk there', () => {
    const bot = setup({}, { shop: 3, room: null });
    bot.state.room = 'The Chamber of Repose';
    bot.cfg.stepRooms = JSON.stringify({ vault: 'The Chamber of Repose' });
    bot.handIn();
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.sent()).toContain('buy 3 blue');
    expect(bot.said()).toContain('Keeping the item for the vault: the shop holds 3');
    bot.finish();
    const sent = bot.sent();
    const vaultAt = sent.indexOf('put flat vault');
    expect(vaultAt).toBeGreaterThan(sent.indexOf('buy 3 blue'));
    expect(sent.slice(vaultAt - 2, vaultAt)).toEqual(['s', 'w']);
    expect(sent.at(-1)).not.toBe('put flat vault'); // the way to rest follows
  });

  it('keeps the item when the estimated offer is under the limit: the shop holds 2, so about 84 gold', () => {
    const bot = setup({ afterPickupRules: rule({ whenShopHolds: 0, whenOfferBelow: 100 }) }, { shop: 2 });
    bot.handIn();
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.said()).toContain('the offer would be about 84 gold');
  });

  it('sells when the estimated offer is not under the limit: the shop holds 1, so about 112 gold', () => {
    const bot = setup({ afterPickupRules: rule({ whenShopHolds: 0, whenOfferBelow: 100 }) }, { shop: 1 });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
  });

  it('sells when the list has no row for the item in time, and says so', () => {
    const bot = setup({}, { shop: null });
    bot.handIn();
    expect(bot.sent()).not.toContain('sell flat');
    jest.advanceTimersByTime(3500);
    expect(bot.sent()).toContain('sell flat');
    expect(bot.said()).toContain('Selling the item: the shop list could not be read');
  });

  it('keeps the item by the built-in Shadow vault walk when no route has been set', () => {
    const bot = setup({ routeOverrides: '{}' }, { shop: 5 });
    bot.handIn();
    const sent = bot.sent();
    const vaultAt = sent.indexOf('put flat vault');
    expect(sent.slice(vaultAt - 2, vaultAt)).toEqual(['u', 'enter mirror']);
    expect(sent).not.toContain('sell flat');
    expect(bot.said()).not.toContain('No vault route is set for');
  });

  it('sells, and says there is no vault route, when the route has been emptied', () => {
    const bot = setup({ routeOverrides: JSON.stringify({ 'shadow:vault': [] }) }, { shop: 5 });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
    expect(bot.sent()).not.toContain('list');
    expect(bot.said()).toContain('No vault route is set for');
  });

  it('does not ask the shop at all for a rule with no vault: the sale is made as before', () => {
    const bot = setup({ afterPickupRules: JSON.stringify([{ area: AREA, sell: 'sell flat' }]) });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
    expect(bot.sent()).not.toContain('list');
  });

  it('says what is wrong with a vault that has no condition, and sells', () => {
    const bot = setup({ afterPickupRules: rule({ whenShopHolds: 0 }) });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
    expect(bot.said()).toContain('no condition');
  });
});

describe('a step is done only in its room', () => {
  it('holds the sale back until the game says the bot is in the shop room, then sells', () => {
    const bot = setup(
      {
        afterPickupRules: JSON.stringify([{ area: AREA, sell: 'sell flat' }]),
        stepRooms: JSON.stringify({ sell: "Ethan's Gem Store" }),
      },
      { room: 'A corridor' },
    );
    bot.handIn();
    expect(bot.sent()).not.toContain('sell flat');
    jest.advanceTimersByTime(1000);
    bot.state.room = "ethan's gem store"; // another case and the same room
    jest.advanceTimersByTime(500);
    expect(bot.sent()).toContain('sell flat');
  });

  it('skips the sale after a while in another room, says so, and carries on to the rest', () => {
    const bot = setup(
      {
        afterPickupRules: JSON.stringify([{ area: AREA, sell: 'sell flat' }]),
        stepRooms: JSON.stringify({ sell: "Ethan's Gem Store" }),
      },
      { room: 'A corridor' },
    );
    bot.handIn();
    jest.advanceTimersByTime(9000);
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.said()).toContain('Not in "Ethan\'s Gem Store", so the sell step was skipped');
    expect(bot.sent()).toContain('recall');
  });

  it('asks nothing of the shop and sells nothing when a rule with a vault never reaches the shop room', () => {
    const bot = setup({ stepRooms: JSON.stringify({ sell: 'Gem Store' }) }, { shop: 5, room: 'Elsewhere' });
    bot.handIn();
    jest.advanceTimersByTime(9000);
    expect(bot.sent()).not.toContain('list');
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.said()).toContain('so the sell step was skipped');
    expect(bot.sent()).toContain('recall');
  });

  it('holds the buy and the pouch to their own rooms', () => {
    const bot = setup(
      { afterPickupRules: '[]', stepRooms: JSON.stringify({ buy: 'Gem Store', pouch: 'Gem Store' }) },
      { room: 'Elsewhere' },
    );
    bot.handIn();
    expect(bot.sent().some((c) => c.startsWith('buy'))).toBe(false);
    bot.state.room = 'Gem Store';
    jest.advanceTimersByTime(500);
    expect(bot.sent()).toContain('buy 3 blue');
    expect(bot.sent()).toContain("put all.blue 'gem pouch'");
  });

  it('does not put the item in the vault from the wrong room, and says it is still in the pack', () => {
    const bot = setup({ stepRooms: JSON.stringify({ vault: 'Chamber of Repose' }) }, { shop: 4, room: 'A hallway' });
    bot.handIn();
    bot.finish();
    expect(bot.sent()).not.toContain('put flat vault');
    expect(bot.said()).toContain('The item is still in your pack');
    expect(bot.sent().at(-1)).not.toBe('put flat vault');
  });

  it("uses the vault rule's own room before the step rooms", () => {
    const bot = setup(
      { afterPickupRules: rule({ room: 'Own Vault Room' }), stepRooms: JSON.stringify({ vault: 'Other Room' }) },
      { shop: 4, room: 'Own Vault Room' },
    );
    bot.handIn();
    bot.finish();
    expect(bot.sent()).toContain('put flat vault');
  });

  it('sends nothing for a step once the run was stopped while it waited for its room', () => {
    const bot = setup(
      {
        afterPickupRules: JSON.stringify([{ area: AREA, sell: 'sell flat' }]),
        stepRooms: JSON.stringify({ sell: 'Gem Store' }),
      },
      { room: 'Elsewhere' },
    );
    bot.handIn();
    bot.alias('pq stop');
    bot.state.room = 'Gem Store';
    jest.advanceTimersByTime(2000);
    expect(bot.sent()).not.toContain('sell flat');
  });

  it('says once what is wrong with the setting and checks no step', () => {
    const bot = setup({ afterPickupRules: JSON.stringify([{ area: AREA, sell: 'sell flat' }]), stepRooms: '{"sell":' });
    bot.handIn();
    expect(bot.sent()).toContain('sell flat');
    expect(bot.said().split('The step rooms are not valid JSON').length - 1).toBe(1);
  });

  const eggFlow = (config: Record<string, unknown>, room: string | null) => {
    const bot = setup(
      {
        homeLocation: 'wargar',
        eggQpThreshold: '100',
        eggContainer: 'shelf',
        beeContainer: 'chest',
        afterPickupRules: '[]',
        ...config,
      },
      { room },
    );
    bot.alias('pq start');
    bot.line('Next quest in 5 min 0 sec.\r\n'); // refused: the bot waits for the quest-again line
    bot.line('Quest Points : 150');
    return bot;
  };

  it('buys the egg and fetches the bees at once when no room is named for them', () => {
    const bot = eggFlow({}, 'Anywhere');
    bot.sent().length = 0;
    const before = bot.sent().length;
    bot.line('You can now quest again.');
    expect(bot.sent().slice(before)).toEqual(expect.arrayContaining(['get bees chest', 'pq buy egg', 'put egg shelf']));
  });

  it('holds the egg and the bees back for their rooms, and asks for the quest all the same when the room is not reached', () => {
    const bot = eggFlow({ stepRooms: JSON.stringify({ egg: 'Quest Master Room', bees: 'Resting Room' }) }, 'Elsewhere');
    bot.line('You can now quest again.');
    expect(bot.sent()).not.toContain('pq buy egg');
    expect(bot.sent()).not.toContain('get bees chest');
    jest.advanceTimersByTime(9000);
    expect(bot.sent()).not.toContain('pq buy egg');
    expect(bot.sent().at(-1)).toBe('pq request find');
    expect(bot.said()).toContain('so the egg step was skipped');
  });

  it('buys the egg once the room is right, and then asks for the quest', () => {
    const bot = eggFlow({ stepRooms: JSON.stringify({ egg: 'Quest Master Room' }) }, 'Elsewhere');
    bot.line('You can now quest again.');
    bot.state.room = 'Quest Master Room';
    jest.advanceTimersByTime(500);
    const sent = bot.sent();
    expect(sent.indexOf('pq buy egg')).toBeGreaterThan(-1);
    expect(sent[sent.indexOf('pq buy egg') + 1]).toBe('put egg shelf');
    expect(sent.at(-1)).toBe('pq request find');
  });
});
