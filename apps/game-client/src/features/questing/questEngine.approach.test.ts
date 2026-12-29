// Before any recall the engine asks the route where the player is and how far the task master is, and a quest already in hand is carried on
// from there: what is asserted is what goes to the game.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { HOME_PATHS } from './questHomes';
import { createQuestBotPlugin } from './questEngineTestKit';

const WORTH = 'Your current worth: 100 gold';
/** Wargar's walk from recall is this many moves. */
const HOME_MOVES = HOME_PATHS.wargar.quest_master.length;
const ACTIVE = [
  'You are on a quest to recover the royal signet ring!',
  'Look in the general vicinity of Old Mine for Glowing Cave!',
  'Time remaining: 40 min 3 sec.',
];
const ELITE_ACTIVE = [
  'Elite Find - 164 to 241 QP, plus any daily bonus.',
  'Recover the royal signet ring.',
  'Question the tinker at A Cavern Entrance in Duin Tol.',
  'Time remaining: 40 min 3 sec.',
];

function setup(config: Record<string, unknown> = {}) {
  const listeners = new Set<() => void>();
  const world = { here: 'start' as string | null, length: HOME_MOVES as number | null, walking: false, arrived: false };
  const starts: string[] = [];
  let destination: Destination | null = null;
  const route: QuestWalk = {
    start: () => {
      starts.push(destination?.roomIds[0] ?? '');
      world.walking = true;
      return true;
    },
    stop: () => {
      world.walking = false;
    },
    state: () => ({ walking: world.walking, blocked: null, arrived: world.arrived, notice: null }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    guideOn: () => true,
    destination: () => destination,
    narrow: () => true,
    here: () => world.here,
    settled: () => Promise.resolve(),
    goToPlace: async () => false,
    goToTaskMaster: async () => {
      destination = { roomIds: ['master'], label: 'Quest master', source: 'quest-master' };
      return true;
    },
    routeLength: () => world.length,
    routeAtSea: () => false,
  };
  setQuestWalkProvider(() => route);

  const plugin = createQuestBotPlugin();
  const sent: string[] = [];
  const settings: Record<string, unknown> = { ...plugin.configSchema!.defaults, ...config };
  const api = {
    connectionId: 'test',
    pluginId: 'questbot',
    sendCommand: (cmd: string) => sent.push(cmd),
    writeTerminal: () => {},
    getConfig: () => settings,
    updateConfig: () => {},
    onEvent: () => () => {},
  } as unknown as PluginRuntimeApi;

  const send = (...lines: string[]) =>
    plugin.onEvent!(api, {
      name: 'shatteredarchive:raw-data',
      payload: { rawText: `${lines.join('\r\n')}\r\n` },
    } as never);
  const flush = () => jest.advanceTimersByTimeAsync(10_000);
  /** A start whose `pq info` shows the quest in hand (the kit answers "free to request" only to a plain start). */
  const startActive = async (lines: string[]) => {
    plugin.onAlias!(api, 'pq resume');
    send(...lines);
    await flush();
  };
  const arrive = () => {
    world.walking = false;
    world.arrived = true;
    world.here = 'master';
    listeners.forEach((listener) => listener());
  };
  /** What the quest guide does with the step line: the quest's room becomes the destination. */
  const guideSets = () => {
    destination = { roomIds: ['cave'], label: 'Glowing Cave', source: 'quest' };
  };
  return { guideSets, plugin, api, sent, settings, world, starts, send, flush, startActive, arrive };
}

beforeEach(() => {
  localStorage.clear();
  resetEmergencyStopForTests();
  jest.useFakeTimers();
});

afterEach(() => {
  setQuestWalkProvider(null);
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe('a start asks the route before recalling', () => {
  const start = async (world: Partial<ReturnType<typeof setup>['world']>, config: Record<string, unknown> = {}) => {
    const bot = setup(config);
    Object.assign(bot.world, world);
    bot.plugin.onAlias!(bot.api, 'pq start');
    await bot.flush();
    return bot;
  };

  it('asks for the quest where it stands when already with the task master', async () => {
    const bot = await start({ here: 'master' });

    expect(bot.sent).toEqual(['pq request find']);
    expect(bot.starts).toEqual([]);
  });

  it('walks by the map when that is shorter than recall and the home path, then asks', async () => {
    const bot = await start({ length: 3 });
    expect(bot.sent).not.toContain('recall');
    expect(bot.starts).toEqual(['master']);
    expect(bot.sent).not.toContain('pq request find');

    bot.arrive();
    await bot.flush();

    expect(bot.sent).toContain('pq request find');
    expect(bot.sent).not.toContain('recall');
  });

  it.each([
    ['the walk is as long', { length: HOME_MOVES }, {}],
    ['walking when shorter is off', { length: 3 }, { walkWhenShorter: false }],
    ['the map has no route', { length: null }, {}],
  ])('recalls when %s', async (_why, world, config) => {
    const bot = await start(world, config);

    expect(bot.sent[0]).toBe('recall');
    expect(bot.starts).toEqual([]);
    expect(bot.sent.at(-1)).toBe('pq request find');
  });

  it('looks first when the map cannot place the player', async () => {
    const bot = setup();
    bot.world.here = null;
    bot.plugin.onAlias!(bot.api, 'pq start');
    expect(bot.sent).toEqual(['look', 'worth']);

    bot.world.here = 'master';
    bot.send(WORTH);
    await bot.flush();

    expect(bot.sent).toEqual(['look', 'worth', 'pq request find']);
  });
});

describe('a resumed quest goes on from where the player stands', () => {
  it('reads the inventory, and walks to the quest area with no recall when the item is not carried', async () => {
    const bot = setup({ normalByMap: true });
    await bot.startActive(ACTIVE);
    expect(bot.sent).toEqual(['pq info', 'inventory', 'worth']);
    bot.guideSets();

    bot.send('You are carrying:', '     a loaf of bread', WORTH);
    await bot.flush();

    expect(bot.sent).not.toContain('recall');
    expect(bot.sent).not.toContain('pq complete');
    expect(bot.starts).toEqual(['cave']);
  });

  it.each([
    ['Normal', ACTIVE],
    ['Elite', ELITE_ACTIVE],
  ])('takes a carried item of a %s quest to the task master, not to the quest area', async (_kind, lines) => {
    const bot = setup();
    await bot.startActive(lines);
    bot.world.here = 'master';

    bot.send('You are carrying:', '     (Glowing) the royal signet ring', WORTH);
    await bot.flush();

    expect(bot.sent).toContain('pq complete');
    expect(bot.sent).not.toContain('recall');
    expect(bot.starts).toEqual([]);
  });

  it('recalls with a carried item when that is the shorter way', async () => {
    const bot = setup();
    await bot.startActive(ACTIVE);

    bot.send('     the royal signet ring', WORTH);
    await bot.flush();

    expect(bot.sent).toContain('recall');
    expect(bot.sent).toContain('pq complete');
  });

  it('sends nothing more when stopped while the inventory is being read', async () => {
    const bot = setup();
    await bot.startActive(ACTIVE);
    bot.plugin.onAlias!(bot.api, 'pq stop');
    const before = bot.sent.length;

    bot.send('     the royal signet ring', WORTH);
    await bot.flush();

    expect(bot.sent).toHaveLength(before);
  });
});
