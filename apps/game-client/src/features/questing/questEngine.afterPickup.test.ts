// What the quest engine does once an Elite item is in hand and the player has a rule for that area (afterPickup.ts): walk to the rule's room
// by the map, send its commands in one burst, recall, hand in, and sell at the gem merchant. The route is a fake bridge; what is asserted
// is what the engine sends to the game, in what order, and what it says when a rule cannot be followed (E68, E69, E71).
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { directionsOf } from '../questMasterPath';
import { HOME_PATHS } from './questHomes';
import { createQuestBotPlugin } from './questEngineTestKit';

const ESC = String.fromCharCode(27);
const hint = (command: string): string => `A cold wind blows here. ${ESC}[1;33m${command}${ESC}[0m\r\n`;
/** The game's answer to a `worth`: the hand-in's own, and the sentinel's. */
const WORTH = 'Your current worth: 100 gold';
const STEP = 'Look for the cache at The Kitchen in Jovar.';
const REQUEST = [
  'You ask The Royal Taskmaster of Verminasia for a quest.',
  "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
  'Elite Find - 200 to 300 QP and gold.',
];
const CABINET = JSON.stringify([
  { area: 'Jovar', room: 'Kitchen', commands: 'open cab;get all cab;recall', sell: 'sell flat' },
]);

interface FakeRoute {
  walking: boolean;
  arrived: boolean;
  notice: string | null;
  blocked: string | null;
  dest: Destination | null;
  here: string | null;
  allowStart: boolean;
  rejectPlace: boolean;
  starts: number;
  places: Array<[string, string]>;
  /** The rooms asked for by id (the start room), and whether the map has a way there. */
  rooms: Array<[string[], string]>;
  roomFound: boolean;
  placeFound: boolean;
  /** The moves of the route shown, or null when there is none. */
  length: number | null;
  /** The route shown crosses the open sea. */
  atSea: boolean;
  arrive(room: string | null): void;
  endWithout(notice: string | null): void;
  bridge: QuestWalk;
}

function fakeRoute(): FakeRoute {
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());
  const r: FakeRoute = {
    walking: false,
    arrived: false,
    notice: null,
    blocked: null,
    dest: { roomIds: ['a'], label: 'Cache', source: 'quest' },
    here: null,
    allowStart: true,
    rejectPlace: false,
    starts: 0,
    places: [],
    rooms: [],
    roomFound: true,
    placeFound: true,
    length: null,
    atSea: false,
    arrive(room) {
      r.walking = false;
      r.arrived = true;
      r.here = room;
      notify();
    },
    endWithout(notice) {
      r.walking = false;
      r.arrived = false;
      r.notice = notice;
      notify();
    },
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
        notify();
      },
      state: () => ({ walking: r.walking, arrived: r.arrived, notice: r.notice, blocked: r.blocked }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      guideOn: () => true,
      destination: () => r.dest,
      narrow: () => true,
      here: () => r.here,
      routeLength: () => r.length,
      routeAtSea: () => r.atSea,
      settled: () => Promise.resolve(),
      goToRoom: (roomIds: readonly string[], label: string) => {
        r.rooms.push([[...roomIds], label]);
        if (r.roomFound) r.dest = { roomIds: [...roomIds], label, source: 'map' };
        return Promise.resolve(r.roomFound);
      },
      goToPlace: (area: string, room: string) => {
        r.places.push([area, room]);
        if (r.rejectPlace) return Promise.reject(new Error('no map'));
        if (r.placeFound) r.dest = { roomIds: ['kitchen'], label: `${room} (${area})`, source: 'quest' };
        return Promise.resolve(r.placeFound);
      },
    } as QuestWalk,
  };
  return r;
}

function setup(config: Record<string, unknown> = {}, withBatch = true) {
  (window as any).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
  };
  const route = fakeRoute();
  setQuestWalkProvider(() => route.bridge);
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = {
    ...plugin.configSchema!.defaults,
    questDifficulty: 'elite',
    homeLocation: 'shadow',
    returnByRecall: true,
    // these tests are about the rules; the comparison with the map's way has its own tests below
    walkWhenShorter: false,
    afterPickupRules: CABINET,
    ...config,
  };
  const sendCommand = jest.fn();
  const sendBatch = jest.fn();
  const writeTerminal = jest.fn();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: () => () => {},
    ...(withBatch ? { sendBatch } : {}),
  } as unknown as PluginRuntimeApi;
  const send = (...lines: string[]) =>
    plugin.onEvent!(api, {
      name: 'shatteredarchive:raw-data',
      payload: { rawText: lines.map((l) => `${l}\r\n`).join('') },
    });
  const flush = async () => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return {
    api,
    route,
    send,
    flush,
    sendBatch,
    sendCommand,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    gold: (gold: number) => plugin.onEvent!(api, { name: 'game:char-data', payload: { gold } }),
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
    said: () => writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n'),
  };
}

/** An Elite quest in Jovar with the cache found and the item just picked up (the rule, if any, has been asked). */
async function pickedUp(
  config?: Record<string, unknown>,
  withBatch = true,
  step = STEP,
  startAt: string | null = null,
  answerLook = true,
) {
  const bot = setup(config, withBatch);
  bot.route.here = startAt;
  bot.alias('pq start');
  bot.send(...REQUEST, step);
  await bot.flush();
  bot.route.arrive('a');
  bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
  // the game answers the sentinel sent behind the look at the room, after its hint
  if (answerLook) bot.send(WORTH);
  bot.sendCommand.mockClear();
  bot.send('You get a royal signet ring.');
  await bot.flush();
  return bot;
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
});
afterEach(() => {
  jest.useRealTimers();
  setQuestWalkProvider(null);
  delete (window as any).__SA_RUNTIME__;
});

describe('a rule with a room: walk there, one burst, then hand in without a second recall (E68)', () => {
  it('walks to the named room by the map and sends nothing until it arrives', async () => {
    const bot = await pickedUp();
    expect(bot.route.places).toEqual([['jovar', 'Kitchen']]);
    expect(bot.route.starts).toBe(2);
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.sent()).not.toContain('recall');
  });

  it('sends the commands as one burst on arrival, and the hand-in does not recall again', async () => {
    const bot = await pickedUp();
    bot.route.arrive('kitchen');
    expect(bot.sendBatch).toHaveBeenCalledTimes(1);
    expect(bot.sendBatch).toHaveBeenCalledWith(['open cab', 'get all cab', 'recall']);
    jest.advanceTimersByTime(60_000);
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).toContain('pq complete');
  });

  it('clears the game stack once, before the rule walks, and never after the burst (a clear after it cancelled "get all cab")', async () => {
    const bot = await pickedUp();
    expect(bot.sent().filter((c) => c === '~')).toHaveLength(1);
    bot.route.arrive('kitchen');
    const afterBurst = bot.sent().length;
    jest.advanceTimersByTime(60_000);
    expect(bot.sent().filter((c) => c === '~')).toHaveLength(1);
    expect(bot.sent().slice(afterBurst)).not.toContain('~');
    expect(bot.sent()).toContain('pq complete');
  });

  it('clears the stack once for a rule whose commands send no recall, and for an area with no rule', async () => {
    const noRecall = await pickedUp({ afterPickupRules: JSON.stringify([{ area: 'jovar', commands: 'get all chest' }]) });
    jest.advanceTimersByTime(60_000);
    expect(noRecall.sent().filter((c) => c === '~')).toHaveLength(1);
    const none = await pickedUp({}, true, 'Look for the cache at The Cave in The Venerable Forest.');
    jest.advanceTimersByTime(60_000);
    expect(none.sent().filter((c) => c === '~')).toHaveLength(1);
    expect(none.sent().indexOf('~')).toBeLessThan(none.sent().indexOf('recall'));
  });

  it('forgets that a rule cleared the stack when the bot is stopped on the way, so the next hand-in (no rule) clears it', async () => {
    const bot = await pickedUp(); // the rule cleared the stack and the bot is walking to the Kitchen
    expect(bot.sent().filter((c) => c === '~')).toHaveLength(1);
    bot.alias('pq stop');
    bot.alias('pq start');
    bot.send(...REQUEST, 'Look for the cache at The Cave in The Venerable Forest.');
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent().filter((c) => c === '~')).toHaveLength(1);
    expect(bot.sent().indexOf('~')).toBeLessThan(bot.sent().indexOf('recall'));
  });

  it('sends the burst at once when the player already stands in that room', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.here = 'kitchen';
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.route.starts).toBe(1);
    expect(bot.sendBatch).toHaveBeenCalledWith(['open cab', 'get all cab', 'recall']);
  });

  it('sends the commands one after another in the same tick when the host has no batch', async () => {
    const bot = await pickedUp({}, false);
    bot.route.arrive('kitchen');
    expect(bot.sent().slice(0, 4)).toEqual(['~', 'open cab', 'get all cab', 'recall']);
  });

  it('does not send the commands twice when the walk reports again after arriving', async () => {
    const bot = await pickedUp();
    bot.route.arrive('kitchen');
    bot.route.arrive('kitchen');
    expect(bot.sendBatch).toHaveBeenCalledTimes(1);
  });
});

describe('a rule that cannot be followed never sends its commands in the wrong room (E68)', () => {
  it.each([
    ['the map has no such room', (r: FakeRoute) => void (r.placeFound = false), 'the map has no room "Kitchen"'],
    ['the map cannot be read', (r: FakeRoute) => void (r.rejectPlace = true), 'the map could not be read'],
  ])('goes on with the plain way back when %s', async (_why, change, said) => {
    const bot = setup();
    change(bot.route);
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.said()).toContain(said);
    expect(bot.said()).toContain('so its commands were not sent');
    expect(bot.sent()).toContain('recall'); // the hand-in's own recall
  });

  it('says so and goes on when the route is gone before the walk', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    setQuestWalkProvider(null);
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.said()).toContain('the route is not available');
    expect(bot.sent()).toContain('recall');
  });

  it('says why when the walk will not start', async () => {
    const bot = setup();
    bot.route.allowStart = true;
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.allowStart = false;
    bot.route.blocked = 'You are fighting.';
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.said()).toContain('You are fighting.');
  });

  it('says there is no route when the walk will not start and gives no reason', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.allowStart = false;
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.said()).toContain('there is no route from here');
  });

  it('goes on without the commands when the walk ends short of the room', async () => {
    const bot = await pickedUp();
    bot.route.endWithout('Walk stopped: another move was sent.');
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.said()).toContain('another move was sent');
    expect(bot.sent()).toContain('recall');
  });

  it('gives a reason of its own when the walk ends short and says nothing', async () => {
    const bot = await pickedUp();
    bot.route.endWithout(null);
    expect(bot.said()).toContain('it did not arrive');
  });

  it('sends nothing for a rule when the bot is stopped on the way to the room', async () => {
    const bot = await pickedUp();
    bot.alias('pq stop');
    bot.route.arrive('kitchen');
    expect(bot.sendBatch).not.toHaveBeenCalled();
  });
});

describe('a rule without a room, and areas with no rule (E69)', () => {
  it('sends the commands where the item was picked up, with no walk', async () => {
    const bot = await pickedUp({ afterPickupRules: JSON.stringify([{ area: 'jovar', commands: 'recall' }]) });
    expect(bot.route.places).toEqual([]);
    expect(bot.route.starts).toBe(1);
    expect(bot.sendBatch).toHaveBeenCalledWith(['recall']);
  });

  it('keeps the hand-in recall when the rule sends none', async () => {
    const bot = await pickedUp({ afterPickupRules: JSON.stringify([{ area: 'jovar', commands: 'get all chest' }]) });
    expect(bot.sendBatch).toHaveBeenCalledWith(['get all chest']);
    expect(bot.sent()).toContain('recall');
  });

  it('does nothing extra for an area with no rule', async () => {
    const bot = await pickedUp({}, true, 'Look for the cache at The Cave in The Venerable Forest.');
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('pq complete');
  });

  it('says which rule entries were left out, and goes on', async () => {
    const bot = await pickedUp({ afterPickupRules: '{not json' });
    expect(bot.sendBatch).not.toHaveBeenCalled();
    expect(bot.said()).toMatch(/afterPickupRules|rules/i);
    expect(bot.sent()).toContain('recall');
  });
});

describe('returnByRecall (A10)', () => {
  it('recalls and walks the home path after an Elite pickup when it is on', async () => {
    const bot = await pickedUp({ afterPickupRules: '[]' });
    expect(bot.sent()).toContain('recall');
    expect(bot.route.starts).toBe(1); // only the walk to the step; the way back is the home path
    jest.advanceTimersByTime(60_000);
    expect(bot.sent()).toContain('pq complete');
  });

  it('walks back by the map when it is off', async () => {
    const bot = setup({ afterPickupRules: '[]', returnByRecall: false });
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = { roomIds: ['m1'], label: 'Quest master', source: 'quest-master' }; // the guide's way to the task master
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent()).not.toContain('recall');
    expect(bot.route.starts).toBe(2);
  });
});

describe('walking instead of recalling when the map way is shorter', () => {
  const HOME_MOVES = directionsOf(HOME_PATHS.shadow.quest_master)?.length ?? 0;

  /** An Elite item just picked up with the way to the task master shown, `length` moves long, `here` where the bot stands. */
  async function pickedUpWithWay(length: number | null, config: Record<string, unknown> = {}, here: string | null = null, source: Destination['source'] = 'quest-master') {
    const bot = setup({ afterPickupRules: '[]', walkWhenShorter: true, ...config });
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = { roomIds: ['m1'], label: 'Quest master', source };
    bot.route.length = length;
    bot.route.here = here;
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    return bot;
  }

  it('has a home path of plain moves to compare with', () => {
    expect(HOME_MOVES).toBeGreaterThan(2);
  });

  it('walks from here, and says why, when the map way takes fewer moves than the home path', async () => {
    const bot = await pickedUpWithWay(HOME_MOVES - 1);
    expect(bot.sent()).not.toContain('recall');
    expect(bot.route.starts).toBe(2);
    expect(bot.said()).toContain(`takes ${HOME_MOVES - 1} moves, the recall and home path ${HOME_MOVES}`);
  });

  it('recalls when the map way is as long as the home path, or longer', async () => {
    for (const length of [HOME_MOVES, HOME_MOVES + 10]) {
      const bot = await pickedUpWithWay(length);
      expect(bot.sent()).toContain('recall');
      expect(bot.route.starts).toBe(1);
      jest.advanceTimersByTime(60_000);
      expect(bot.sent()).toContain('pq complete');
    }
  });

  it('recalls, and says why, when the map way is short but crosses the open sea (Icewall to Arkane, 2026-12-26)', async () => {
    const bot = setup({ afterPickupRules: '[]', walkWhenShorter: true });
    bot.route.atSea = true;
    bot.route.length = 1;
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = { roomIds: ['m1'], label: 'Quest master', source: 'quest-master' };
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent()).toContain('recall');
    expect(bot.route.starts).toBe(1);
    expect(bot.said()).toContain('crosses the open sea');
  });

  it('recalls when the map shows no route, or the way shown is not to the task master', async () => {
    expect((await pickedUpWithWay(null)).sent()).toContain('recall');
    const other = await pickedUpWithWay(1, {}, null, 'quest');
    expect(other.sent()).toContain('recall');
    expect(other.route.starts).toBe(1);
  });

  it('recalls when the route shows no destination at all', async () => {
    const bot = setup({ afterPickupRules: '[]', walkWhenShorter: true });
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = null;
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent()).toContain('recall');
    expect(bot.route.starts).toBe(1);
  });

  it('hands in at once when the bot already stands in the task master room', async () => {
    const bot = await pickedUpWithWay(0, {}, 'm1');
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).toContain('pq complete');
  });

  it('recalls when the setting is off, however short the map way is', async () => {
    const bot = await pickedUpWithWay(1, { walkWhenShorter: false });
    expect(bot.sent()).toContain('recall');
    expect(bot.route.starts).toBe(1);
  });

  it('recalls when the route cannot say how long it is', async () => {
    const bot = setup({ afterPickupRules: '[]', walkWhenShorter: true });
    delete (bot.route.bridge as { routeLength?: unknown }).routeLength;
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = { roomIds: ['m1'], label: 'Quest master', source: 'quest-master' };
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent()).toContain('recall');
  });

  it('recalls when the guide could not read the line', async () => {
    const bot = setup({ afterPickupRules: '[]', walkWhenShorter: true });
    bot.alias('pq start');
    bot.send(...REQUEST, STEP);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.bridge.settled = () => Promise.reject(new Error('unreadable'));
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    expect(bot.sent()).toContain('recall');
    expect(bot.route.starts).toBe(1);
  });

  it('does not compare after a rule that already recalled', async () => {
    const bot = await pickedUpWithWay(1, { afterPickupRules: JSON.stringify([{ area: 'jovar', commands: 'recall' }]) });
    expect(bot.sendBatch).toHaveBeenCalledWith(['recall']);
    expect(bot.route.starts).toBe(1);
  });

  it('recalls when the home path is not plain movement and cannot be compared', async () => {
    const bot = await pickedUpWithWay(1, { homeLocation: 'wargar', routeOverrides: JSON.stringify({ 'wargar:quest_master': ['c fly', 'n'] }) });
    expect(bot.sent()).toContain('recall');
  });
});

describe('the sale at the gem merchant after the hand-in (E71)', () => {
  async function handedIn(config?: Record<string, unknown>, gold = 100, collected = true) {
    const bot = await pickedUp(config);
    bot.route.arrive('kitchen');
    if (collected) bot.send('You get a set of golden flatware from a wooden china cabinet.'); // the cabinet gave the flatware
    bot.gold(gold);
    jest.advanceTimersByTime(60_000);
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    return bot;
  }

  it('walks to the merchant and sells even when the gold is under the threshold, without buying', async () => {
    const bot = await handedIn();
    const sent = bot.sent();
    expect(sent).toContain('sell flat');
    expect(sent.indexOf('sell flat')).toBeGreaterThan(sent.lastIndexOf('n'));
    expect(sent).not.toContain('buy blue');
  });

  it('sells before buying when the gold is over the threshold', async () => {
    const bot = await handedIn({}, 900);
    const sent = bot.sent();
    expect(sent.indexOf('sell flat')).toBeGreaterThan(-1);
    expect(sent.indexOf('buy blue')).toBeGreaterThan(sent.indexOf('sell flat'));
  });

  it('does not sell, and says nothing was collected, when the cabinet gave no flatware', async () => {
    const bot = await handedIn({}, 100, false);
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.said()).toContain('No flat was collected, so there is nothing to sell.');
  });

  it('sells only what the game said was collected: another item taken from the cabinet is not the sale', async () => {
    const bot = await pickedUp();
    bot.route.arrive('kitchen');
    bot.send('You get a rusty spoon from a wooden china cabinet.');
    bot.gold(100);
    jest.advanceTimersByTime(60_000);
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    expect(bot.sent()).not.toContain('sell flat');
  });

  it('keeps the plain behaviour for a quest with no sale and little gold', async () => {
    const bot = await handedIn({ afterPickupRules: JSON.stringify([{ area: 'jovar', commands: 'recall' }]) });
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.sent()).not.toContain('buy blue');
  });

  it('says the sale was not made when the home has no gem merchant', async () => {
    const bot = await handedIn({ homeLocation: 'wargar' });
    expect(bot.sent()).not.toContain('sell flat');
    expect(bot.said()).toContain('was not sent');
  });

  it('asks for the sale once: the next quest does not repeat it', async () => {
    const bot = await handedIn();
    expect(bot.sent().filter((c) => c === 'sell flat')).toHaveLength(1);
  });
});

describe('returning to the room the bot was started in (returnToStart)', () => {
  const CONFIG = { afterPickupRules: '[]', walkWhenShorter: false, beeContainer: 'shelf', afterQuestCommands: 'land; rest blanket' };

  /** The game's answers to the hand-in's own `worth` and then to the sentinel the walk back waits for: the game answers in order. */
  async function answerWorths(bot: Awaited<ReturnType<typeof pickedUp>>) {
    bot.send(WORTH);
    bot.send(WORTH);
    await bot.flush();
  }

  async function handedInFrom(config: Record<string, unknown>, startAt: string | null = 'start1') {
    const bot = await pickedUp({ ...CONFIG, ...config }, true, STEP, startAt);
    bot.gold(100);
    jest.advanceTimersByTime(60_000);
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    await answerWorths(bot);
    return bot;
  }

  it('waits for the game to finish the gem store walk before the map walk back starts: the hand-in worth\'s answer does not release it', async () => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, 'start1');
    bot.gold(5_000); // enough for the gem store, whose path is plain moves, a buy and a put: no lag in the command log
    jest.advanceTimersByTime(10_000);
    const walks = bot.route.starts;
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    const sentNow = bot.sent();
    expect(sentNow.slice(0, 7)).toEqual(['se', 's', 's', 's', 's', 'w', 'n']); // the gem store's way: plain moves
    expect(sentNow.at(-1)).toBe('worth'); // the sentinel is sent behind the gem store's moves, buy and put
    expect(sentNow.indexOf('worth')).toBeGreaterThan(sentNow.findIndex((c) => c.startsWith('put ')));
    expect(bot.route.starts).toBe(walks); // the map walk has not begun on top of them
    bot.send(WORTH); // the game's answer to the hand-in's own worth, which came before the gem store's moves were done
    await bot.flush();
    expect(bot.route.starts).toBe(walks);
    bot.send(WORTH); // the sentinel's: everything before it has been done
    await bot.flush();
    expect(bot.route.starts).toBe(walks + 1);
    expect(bot.route.rooms).toEqual([[['start1'], 'the room you started in']]);
  });

  it('does not join a sentinel left waiting from the look at the last room: it was sent before the gem store walk, so its answer says nothing about it', async () => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, 'start1', false); // the look's sentinel is still unanswered
    bot.gold(5_000);
    jest.advanceTimersByTime(10_000);
    const walks = bot.route.starts;
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    expect(bot.sent().filter((c) => c === 'worth')).toHaveLength(1); // a sentinel of its own, sent behind the gem store's moves
    expect(bot.sent().at(-1)).toBe('worth');
    bot.send(WORTH); // the look's sentinel
    bot.send(WORTH); // the hand-in's worth
    await bot.flush();
    expect(bot.route.starts).toBe(walks);
    bot.send(WORTH); // ours
    await bot.flush();
    expect(bot.route.starts).toBe(walks + 1);
  });

  it('does not begin the walk back at all when the bot is stopped while the game is still working', async () => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, 'start1');
    bot.gold(5_000);
    jest.advanceTimersByTime(10_000);
    const walks = bot.route.starts;
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    bot.alias('pq stop');
    await answerWorths(bot);
    expect(bot.route.starts).toBe(walks);
    expect(bot.route.rooms).toEqual([]);
  });

  it('asks the map for the start room, walks there, and on arrival sees to the helmet and bees but does not rest', async () => {
    const bot = await handedInFrom({ returnToStart: true });
    expect(bot.route.rooms).toEqual([[['start1'], 'the room you started in']]);
    expect(bot.route.starts).toBeGreaterThan(1); // the quest walk, then the walk back
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).not.toContain('enter mirror'); // the way to the resting room is not walked
    expect(bot.sent()).not.toContain('rest blanket'); // and the player's own commands wait for the arrival
    bot.sendCommand.mockClear();
    bot.route.arrive('start1');
    expect(bot.sent()).toEqual(['wear helm', 'land', 'rest blanket', 'put bees shelf']);
    expect(bot.said()).toContain('Back in the room you started in.');
  });

  it('does not walk when the player already stands in the start room', async () => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, 'start1');
    bot.route.here = 'start1';
    bot.gold(100);
    jest.advanceTimersByTime(60_000);
    const walks = bot.route.starts;
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    await answerWorths(bot);
    expect(bot.route.starts).toBe(walks);
    expect(bot.sent()).toEqual(expect.arrayContaining(['wear helm', 'land', 'rest blanket', 'put bees shelf']));
    expect(bot.sent()).not.toContain('enter mirror');
  });

  it.each([
    ['the setting is off', { returnToStart: false }, 'start1'],
    ['the map could not place the player at the start', { returnToStart: true }, null],
  ])('rests as usual when %s', async (_why, config, startAt) => {
    const bot = await handedInFrom(config, startAt);
    expect(bot.route.rooms).toEqual([]);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('enter mirror'); // the usual way to the resting room, then the player's commands
    expect(bot.sent().slice(-3)).toEqual(expect.arrayContaining(['land', 'rest blanket']));
  });

  it('says so at the start when the map could not place the player and the setting is on', async () => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, null);
    expect(bot.said()).toContain('not sure which room you stand in');
  });

  it.each([
    ['the map has no way there', (r: ReturnType<typeof setup>['route']) => { r.roomFound = false; }, 'the map has no way to'],
    ['the walk will not start', (r: ReturnType<typeof setup>['route']) => { r.allowStart = false; }, 'Cannot walk back'],
  ])('rests as usual when %s', async (_why, arrange, said) => {
    const bot = await pickedUp({ ...CONFIG, returnToStart: true }, true, STEP, 'start1');
    arrange(bot.route);
    bot.gold(100);
    jest.advanceTimersByTime(60_000);
    bot.sendCommand.mockClear();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    await bot.flush();
    await answerWorths(bot);
    expect(bot.said()).toContain(said);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('enter mirror'); // the usual way to the resting room, then the player's commands
    expect(bot.sent().slice(-3)).toEqual(expect.arrayContaining(['land', 'rest blanket']));
  });

  it('rests as usual when the walk ends short of the start room', async () => {
    const bot = await handedInFrom({ returnToStart: true });
    bot.sendCommand.mockClear();
    bot.route.endWithout('Walk stopped: a shut door.');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('enter mirror'); // the usual way to the resting room, then the player's commands
    expect(bot.sent().slice(-3)).toEqual(expect.arrayContaining(['land', 'rest blanket']));
  });

  it('sends nothing for the walk back when the bot is stopped on the way', async () => {
    const bot = await handedInFrom({ returnToStart: true });
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.route.arrive('start1');
    expect(bot.route.walking).toBe(false);
    expect(bot.sent()).toEqual([]);
  });
  /** The next quest is asked for while the bot is not in its resting room: it must recall first, never walk the hall path. */
  const expectRecallWalk = (commands: string[]): void => {
    expect(commands.slice(0, 3)).toEqual(['stand', 'c fly', 'c pass']);
    expect(commands.indexOf('recall')).toBe(3);
    expect(commands).not.toContain('enter mirror'); // the way out of the resting room
    expect(commands.slice(-HOME_PATHS.shadow.quest_master.length - 1, -1)).toEqual(HOME_PATHS.shadow.quest_master);
    expect(commands.at(-1)).toBe('pq request find elite');
  };

  it('recalls before the next quest after walking back to the start room', async () => {
    const bot = await handedInFrom({ returnToStart: true });
    bot.route.arrive('start1');
    bot.sendCommand.mockClear();
    bot.send('You can now quest again.');
    await bot.flush();
    expectRecallWalk(bot.sent().filter((c) => !c.startsWith('get bees') && c !== 'cast refresh'));
    expect(bot.sent()).toContain('get bees shelf');
  });

  it('gives up a walk back still under way when the next quest is due', async () => {
    const bot = await handedInFrom({ returnToStart: true });
    bot.sendCommand.mockClear();
    bot.send('You can now quest again.');
    await bot.flush();
    expect(bot.route.walking).toBe(false);
    expectRecallWalk(bot.sent().filter((c) => !c.startsWith('get bees') && c !== 'cast refresh'));
    bot.sendCommand.mockClear();
    bot.route.arrive('start1');
    expect(bot.sent()).toEqual([]); // the old walk's arrival does nothing
  });
});
