// A Normal quest walked by the map (Phase 9 and 10 of 2026-12-23_quest-tool-window-and-shadow-route-fixes): the guide has set the quest's
// rooms as the destination, the bot walks to the nearest, asks for the item once with `get all.<item>`, and the game's own answer
// ("I see no <item> here.") sends it on to the next room. The route is a fake bridge; what is asserted is what the engine sends to the
// game, in what order, and what it does when the route cannot be used.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { createQuestBotPlugin } from './questEngineTestKit';

const ASK = [
  'You ask The Royal Taskmaster of Verminasia for a quest.',
  "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
  "The Royal Taskmaster of Verminasia says 'Look in the general vicinity of Arkane Sewers for Glowing Cave!'",
  'Normal Find - 100 to 150 QP and gold.',
  'May the gods go with you!',
];
const NOTHING = 'I see no ring here.';
const PICKED = 'You get a royal signet ring.';

interface FakeRoute {
  walking: boolean;
  arrived: boolean;
  notice: string | null;
  blocked: string | null;
  dest: Destination | null;
  here: string | null;
  allowStart: boolean;
  allowNarrow: boolean;
  starts: number;
  stops: number;
  narrowed: string[][];
  guide: boolean;
  settleRejects: boolean;
  /** While set, the route search of a destination is not done: `settled` waits for it. */
  hold: Promise<void> | null;
  arrive(room: string): void;
  endWithout(notice: string | null): void;
  bridge: QuestWalk;
}

function fakeRoute(rooms: string[]): FakeRoute {
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());
  const r: FakeRoute = {
    walking: false,
    arrived: false,
    notice: null,
    blocked: null,
    dest: { roomIds: rooms, label: 'Glowing Cave', source: 'quest' },
    here: null,
    allowStart: true,
    allowNarrow: true,
    starts: 0,
    stops: 0,
    narrowed: [],
    guide: true,
    settleRejects: false,
    hold: null,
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
        r.stops += 1;
        r.walking = false;
      },
      state: () => ({ walking: r.walking, arrived: r.arrived, notice: r.notice, blocked: r.blocked }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      guideOn: () => r.guide,
      destination: () => r.dest,
      narrow: (ids: readonly string[]) => {
        if (!r.allowNarrow) return false;
        r.narrowed.push([...ids]);
        if (r.dest) r.dest = { ...r.dest, roomIds: [...ids] };
        return true;
      },
      here: () => r.here,
      settled: () => (r.settleRejects ? Promise.reject(new Error('unreadable')) : (r.hold ?? Promise.resolve())),
      goToPlace: () => Promise.resolve(false),
    } as QuestWalk,
  };
  return r;
}

function setup(config: Record<string, unknown> = {}, rooms = ['near', 'far', 'farther']) {
  (window as unknown as { __SA_RUNTIME__: unknown }).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
  };
  const route = fakeRoute(rooms);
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
  // one event per line, as the game's text arrives (the Normal quest's capture reads a line at a time)
  const send = (...lines: string[]) =>
    lines.forEach((l) => plugin.onEvent!(api, { name: 'shatteredarchive:raw-data', payload: { rawText: `${l}\r\n` } }));
  const flush = async () => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return {
    api,
    route,
    send,
    flush,
    sendCommand,
    cfg,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    charData: (payload: Record<string, unknown>) => plugin.onEvent!(api, { name: 'game:char-data', payload }),
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
    said: () => writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n'),
    status: () => {
      plugin.onAlias!(api, 'pq status');
      return String(writeTerminal.mock.calls.at(-1)?.[0]);
    },
  };
}

/** The quest is accepted and the map comb is looking for the route. */
async function accepted(config?: Record<string, unknown>, rooms?: string[]) {
  const bot = setup(config, rooms);
  bot.alias('pq start');
  bot.send(...ASK);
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
  delete (window as unknown as { __SA_RUNTIME__?: unknown }).__SA_RUNTIME__;
});

describe('walking the quest by the map', () => {
  it('starts the walk to the quest rooms instead of sending the area paths', async () => {
    const bot = await accepted();
    expect(bot.route.starts).toBe(1);
    expect(bot.route.walking).toBe(true);
    // nothing is asked for on the way, and the quest is not cleared
    expect(bot.sent().some((c) => c.startsWith('get all.'))).toBe(false);
    expect(bot.sent()).not.toContain('pq clear');
    expect(bot.status()).toContain('state={Wnavigating');
  });

  it('asks for the item once on arrival, and not before', async () => {
    const bot = await accepted();
    expect(bot.sent()).not.toContain('get all.ring');
    bot.route.arrive('near');
    expect(bot.sent().filter((c) => c === 'get all.ring')).toHaveLength(1);
  });

  it('hands the quest in when the item is picked up, and stops looking', async () => {
    const bot = await accepted();
    bot.route.arrive('near');
    bot.sendCommand.mockClear();
    bot.send(PICKED);
    expect(bot.sent()).toContain('pq complete');
    // no further room is walked to after the pickup
    const starts = bot.route.starts;
    jest.advanceTimersByTime(30_000);
    expect(bot.route.starts).toBe(starts);
    expect(bot.sent().filter((c) => c === 'get all.ring')).toHaveLength(0);
  });

  it('goes on to the next room when the game says the item is not there, without revisiting', async () => {
    const bot = await accepted();
    bot.route.arrive('near');
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['far', 'farther']]);
    expect(bot.route.starts).toBe(2);
    bot.route.arrive('far');
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.route.narrowed.at(-1)).toEqual(['farther']);
    bot.route.arrive('farther');
    expect(bot.sent().filter((c) => c === 'get all.ring')).toHaveLength(3);
  });

  it('starts the walk to the next room only when the route to it has been found', async () => {
    const bot = await accepted();
    bot.route.arrive('near');
    let found!: () => void;
    bot.route.hold = new Promise<void>((resolve) => (found = resolve));
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['far', 'farther']]);
    expect(bot.route.starts).toBe(1); // the search of the narrowed destination is not done
    found();
    await bot.flush();
    expect(bot.route.starts).toBe(2);
  });

  it('goes on when the game gives no answer within the wait', async () => {
    const bot = await accepted();
    bot.route.arrive('near');
    jest.advanceTimersByTime(6000);
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['far', 'farther']]);
  });

  it('does not take a pickup line as the answer of the wait, and ignores an "I see no" about another thing before asking', async () => {
    const bot = await accepted();
    bot.send(NOTHING); // before the bot has asked for anything
    await bot.flush();
    expect(bot.route.narrowed).toEqual([]);
    expect(bot.route.starts).toBe(1);
  });

  it('looks here at once when the character already stands in a room of the quest', async () => {
    const bot = setup();
    bot.route.here = 'near';
    bot.alias('pq start');
    bot.send(...ASK);
    await bot.flush();
    expect(bot.sent()).toContain('get all.ring');
    expect(bot.route.starts).toBe(0);
  });

  it('gives the quest up when every room was looked in, going back to the task master first', async () => {
    const bot = await accepted({}, ['only']);
    bot.route.arrive('only');
    bot.sendCommand.mockClear();
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.said()).toContain('was not in any of the 1 room(s)');
    const sent = bot.sent();
    expect(sent[0]).toBe('recall');
    expect(sent).toContain('pq clear');
    expect(sent.indexOf('pq clear')).toBeGreaterThan(sent.indexOf('recall'));
  });

  it('gives the quest up when the route refuses to narrow', async () => {
    const bot = await accepted();
    bot.route.allowNarrow = false;
    bot.route.arrive('near');
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.said()).toContain('The map comb ended');
    expect(bot.sent()).toContain('pq clear');
  });
});

describe('when the map cannot be used', () => {
  it('uses the area tables when the walk cannot start at all', async () => {
    const bot = setup({ normalByMap: true });
    bot.route.allowStart = false;
    bot.alias('pq start');
    bot.send(...ASK.map((l) => l.replace('Arkane Sewers', 'Old Mine')));
    await bot.flush();
    expect(bot.route.starts).toBe(1);
    // the tables know no "Glowing Cave" in the built-in areas: it is the old "unknown" answer, not a stall
    expect(bot.said()).toMatch(/Unknown (area|room)/);
    expect(bot.sent()).toContain('pq clear');
  });

  it('uses the tables when the destination is not a quest room', async () => {
    const bot = setup();
    bot.route.dest = { roomIds: ['x'], label: 'Quest master', source: 'quest-master' } as Destination;
    bot.alias('pq start');
    bot.send(...ASK);
    await bot.flush();
    expect(bot.route.starts).toBe(0);
    expect(bot.said()).toMatch(/Unknown (area|room)/);
  });

  it('uses the tables when the guide could not read the line', async () => {
    const bot = setup();
    bot.route.settleRejects = true;
    bot.alias('pq start');
    bot.send(...ASK);
    await bot.flush();
    expect(bot.route.starts).toBe(0);
    expect(bot.said()).toMatch(/Unknown (area|room)/);
  });

  it('uses the tables when the guide is off', async () => {
    const bot = setup();
    bot.route.guide = false;
    bot.alias('pq start');
    // with the guide off the bot cannot take an Elite quest; a Normal one is walked by the tables
    bot.send(...ASK);
    await bot.flush();
    expect(bot.route.starts).toBe(0);
  });

  it('uses the tables when the setting is off, whatever the route says', async () => {
    const bot = await accepted({ normalByMap: false });
    expect(bot.route.starts).toBe(0);
  });

  it('stops with a line when the walk ends short of the room, and asks again from the task master', async () => {
    const bot = await accepted();
    bot.sendCommand.mockClear();
    bot.route.endWithout('a door is locked');
    await bot.flush();
    expect(bot.said()).toContain('the walk ended: a door is locked');
    expect(bot.sent()[0]).toBe('recall');
    expect(bot.sent()).toContain('pq clear');
  });

  it('waits for the game, looks and walks on when the walk ended because the game answered late (a timer macro held its queue), and clears nothing', async () => {
    const bot = await accepted();
    const startsBefore = bot.route.starts;
    bot.sendCommand.mockClear();
    bot.route.endWithout('Walk stopped: the move failed. (timeout)');
    await bot.flush();
    expect(bot.sent()).toContain('worth'); // the sentinel: the game's answer says everything sent before it is through
    expect(bot.sent()).not.toContain('recall');
    bot.send('Your current worth: 100 gold');
    expect(bot.sent()).toContain('look');
    jest.advanceTimersByTime(1000);
    await bot.flush();
    expect(bot.route.starts).toBe(startsBefore + 1);
    expect(bot.sent()).not.toContain('pq clear');
  });

  it('gives up after the first leg when the route cannot start again', async () => {
    const bot = await accepted();
    bot.route.allowStart = false;
    bot.route.blocked = 'no sure position';
    bot.route.arrive('near');
    bot.send(NOTHING);
    await bot.flush();
    expect(bot.said()).toContain('no sure position');
    expect(bot.sent()).toContain('pq clear');
  });
});

describe('stopping and fights during the map comb', () => {
  it('a stop ends the walk and sends nothing more', async () => {
    const bot = await accepted();
    bot.sendCommand.mockClear();
    bot.alias('pq stop');
    expect(bot.route.stops).toBeGreaterThan(0);
    bot.route.arrive('near');
    jest.advanceTimersByTime(30_000);
    expect(bot.sent().filter((c) => c.startsWith('get all.'))).toEqual([]);
  });

  it('a stop while waiting for the answer leaves no timer to ask again', async () => {
    const bot = await accepted();
    bot.route.arrive('near');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(60_000);
    await bot.flush();
    expect(bot.route.narrowed).toEqual([]);
    expect(bot.sent()).toEqual([]);
  });

  it('a fight stops the walk, and the comb resumes from the task master by the map after it', async () => {
    const bot = await accepted();
    bot.charData({ is_fighting: true });
    expect(bot.said()).toContain('Combat detected');
    bot.charData({ is_fighting: false });
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(30_000);
    await bot.flush();
    expect(bot.sent()[0]).toBe('recall');
    // the resume refreshes movement first (no answer here: the wait ends), then walks the quest by the map again
    jest.advanceTimersByTime(20_000);
    await bot.flush();
    expect(bot.route.starts).toBe(2);
  });
});

describe('an area the player avoids, for a Normal quest too', () => {
  it('clears the quest at once, before any walking, and asks again after the delay', async () => {
    const bot = setup({ avoidAreas: 'arkane sewers' });
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    bot.send(...ASK);
    await bot.flush();
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
    expect(bot.route.starts).toBe(0);
    expect(bot.said()).toContain('arkane sewers is on your avoid list');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(1_000);
    expect(bot.sent()).toEqual(['pq request find']);
  });

  it('walks a quest in an area that is not on the list, even when the list names others', async () => {
    const bot = setup({ avoidAreas: 'jovar, ivory waste' });
    bot.alias('pq start');
    bot.send(...ASK);
    await bot.flush();
    expect(bot.sent()).not.toContain('pq clear');
    expect(bot.route.starts).toBe(1);
  });

  it('plays an avoided area when no clear is free and the backoff is not waited out', async () => {
    const bot = setup({ avoidAreas: 'arkane sewers', waitOutBackoff: false });
    bot.alias('pq start');
    // three clears in the last hour use up the free ones
    for (let i = 0; i < 3; i++) bot.send('You can now quest again.');
    bot.send('Quest cleared.', 'Quest cleared.', 'Quest cleared.');
    bot.sendCommand.mockClear();
    bot.send(...ASK);
    await bot.flush();
    expect(bot.sent()).not.toContain('pq clear');
  });
});

describe('a quest type the bot cannot place', () => {
  it('clears a bounty just asked for and asks again, once, however many lines follow it', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    bot.send(
      'You ask The Royal Taskmaster of Verminasia for a quest.',
      'Hard Bounty - 50 to 80 QP.',
      'Hard Bounty - 50 to 80 QP.',
    );
    await bot.flush();
    expect(bot.sent().filter((c) => c === 'pq clear')).toHaveLength(1);
    expect(bot.said()).toContain('hard bounty quest: the bot cannot place it on the map');
    expect(bot.route.starts).toBe(0);
  });
});
