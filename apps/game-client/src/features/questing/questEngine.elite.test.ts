// The quest bot playing an Elite Find quest: each step's room is walked through the route, the yellow hint's command is sent at the spot, and the
// item is picked up. The route is a fake bridge; what is asserted is what the bot sends to the game and when it stops.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { createQuestBotPlugin } from './questEngineTestKit';

const ESC = String.fromCharCode(27);
const hint = (command: string): string => `A cold wind blows here. ${ESC}[1;33m${command}${ESC}[0m\r\n`;
/** The game's answer to the sentinel the bot sends behind a look: the look and its hint are through. */
const WORTH = 'Your current worth: 100 gold';
const STEP1 = 'Question the old hermit at An Ice Crystal Cavern in The Venerable Forest.';
const STEP2 = 'Question the snow witch at An Ice Crystal Cavern in The Venerable Forest.';
const STEP3 = 'Look for the cache at An Ice Crystal Cavern in The Venerable Forest.';
const REQUEST = [
  'You ask The Royal Taskmaster of Verminasia for a quest.',
  "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
  'Elite Find - 200 to 300 QP and gold.',
];

interface FakeRoute {
  walking: boolean;
  arrived: boolean;
  notice: string | null;
  blocked: string | null;
  dest: Destination | null;
  here: string | null;
  guide: boolean;
  allowStart: boolean;
  rejectSettled: boolean;
  starts: number;
  stops: number;
  narrowed: string[][];
  /** An arrival clears the destination, as the real route service does (the bridge keeps the walk's goal for the narrowing). */
  clearOnArrive: boolean;
  walked: Destination | null;
  /** How many quest steps began (the bot tells the route so, and the route stops counting the earlier arrival as the step's goal). */
  newSteps: number;
  /** The route shown crosses the open sea. */
  atSea: boolean;
  /** The rooms the bot asked for by title (area, room), and whether the map has them. */
  places: Array<[string, string]>;
  placeFound: boolean;
  arrive(room: string | null): void;
  endWithout(notice: string): void;
  bridge: QuestWalk;
}

function fakeRoute(): FakeRoute {
  const listeners = new Set<() => void>();
  const notify = (): void => listeners.forEach((l) => l());
  const r: FakeRoute = {
    walking: false,
    arrived: false,
    notice: null as string | null,
    blocked: null as string | null,
    dest: { roomIds: ['a', 'b', 'c'], label: 'Cave', source: 'quest' } as Destination | null,
    here: null as string | null,
    guide: true,
    allowStart: true,
    rejectSettled: false,
    starts: 0,
    stops: 0,
    narrowed: [] as string[][],
    clearOnArrive: false,
    walked: null as Destination | null,
    newSteps: 0,
    atSea: false,
    places: [] as Array<[string, string]>,
    placeFound: true,
    arrive(room: string | null) {
      r.walking = false;
      r.arrived = true;
      r.here = room;
      if (r.clearOnArrive) {
        r.walked = r.dest;
        r.dest = null;
      }
      notify();
    },
    endWithout(notice: string) {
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
        notify();
      },
      state: () => ({ walking: r.walking, arrived: r.arrived, notice: r.notice, blocked: r.blocked }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      guideOn: () => r.guide,
      destination: () => r.dest,
      goal: () => r.dest ?? (r.arrived ? r.walked : null),
      routeAtSea: () => r.atSea,
      newStep: () => {
        r.newSteps += 1;
      },
      narrow: (ids: readonly string[]) => {
        r.narrowed.push([...ids]);
        const base = r.dest ?? (r.arrived ? r.walked : null);
        if (base === null) return false;
        r.dest = { ...base, roomIds: [...ids] };
        return true;
      },
      here: () => r.here,
      settled: () => (r.rejectSettled ? Promise.reject(new Error('no')) : Promise.resolve()),
      goToPlace: (area: string, room: string) => {
        r.places.push([area, room]);
        if (r.placeFound) r.dest = { roomIds: ['kitchen'], label: `${room} (${area})`, source: 'quest' };
        return Promise.resolve(r.placeFound);
      },
    } as QuestWalk,
  };
  return r;
}

function setup(config: Record<string, unknown> = { questDifficulty: 'elite' }) {
  (window as any).__SA_RUNTIME__ = {
    runtime: { getAllScripts: () => [], upsertScript: jest.fn(), cancelDoAfterTimers: jest.fn() },
  };
  const route = fakeRoute();
  setQuestWalkProvider(() => route.bridge);
  const plugin = createQuestBotPlugin();
  const cfg: Record<string, unknown> = { ...plugin.configSchema!.defaults, ...config };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const handlers = new Map<string, () => void>();
  const timerListeners = new Set<(name: string) => void>();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => {};
    },
    // the host's signal for a user timer script firing
    onUserTimer: (listener: (name: string) => void) => {
      timerListeners.add(listener);
      return () => void timerListeners.delete(listener);
    },
  } as unknown as PluginRuntimeApi;
  const fireTimer = (name: string) => timerListeners.forEach((listener) => listener(name));
  const send = (...lines: string[]) =>
    plugin.onEvent!(api, {
      name: 'shatteredarchive:raw-data',
      payload: { rawText: lines.map((l) => `${l}\r\n`).join('') },
    });
  const flush = async () => {
    jest.advanceTimersByTime(0);
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  const sent = () => sendCommand.mock.calls.map((c) => String(c[0]));
  const said = () =>
    writeTerminal.mock.calls.map((c) =>
      String(c[0])
        .replace(/\{[A-Za-z]/g, '')
        .replace(/\n$/, ''),
    );
  const running = () => {
    plugin.onAlias!(api, 'pq status');
    return String(writeTerminal.mock.calls.at(-1)?.[0]).includes('running={Wtrue');
  };
  return {
    plugin,
    api,
    route,
    handlers,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    fighting: (is_fighting: boolean) => plugin.onEvent!(api, { name: 'game:char-data', payload: { is_fighting } }),
    points: (move: number, max_move = 100) =>
      plugin.onEvent!(api, { name: 'game:char-data', payload: { move, max_move } }),
    send,
    flush,
    sent,
    said,
    running,
    sendCommand,
    fireTimer,
  };
}

/** Started and asked: the request answered, the first step read and the walk to it begun. */
async function atFirstStep(config?: Record<string, unknown>) {
  const bot = setup(config);
  bot.alias('pq start');
  bot.send(...REQUEST, STEP1);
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

describe('the request (E34, E45)', () => {
  it('asks for a Normal quest exactly as before when no difficulty was ever chosen', () => {
    const bot = setup({});
    delete (bot.api.getConfig() as Record<string, unknown>).questDifficulty;
    bot.alias('pq start');
    expect(bot.sent()).toContain('pq request find');
    expect(bot.sent()).not.toContain('pq request find elite');
  });

  it('asks for an Elite quest when Elite is chosen', () => {
    const bot = setup();
    bot.alias('pq start');
    expect(bot.sent()).toContain('pq request find elite');
    expect(bot.running()).toBe(true);
  });

  it.each([
    ['Guide me for quests is off', (r: FakeRoute) => void (r.guide = false)],
    ['the route has not registered', () => setQuestWalkProvider(null)],
  ])('does not start an Elite run when %s, and sends nothing', (_why, change) => {
    const bot = setup();
    change(bot.route);
    expect(bot.alias('pq start')).toBe(true);
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.said().join('\n')).toContain('Elite quests need "Guide me for quests" on');
    expect(bot.running()).toBe(false);
  });
});

describe('the question hint in both forms, as the game prints it since 2026-12-24 (E61)', () => {
  it('sends "pq question hermit" once for "PQ QUESTION hermit or PQ ASK hermit", never the ask, and does not move on to another room', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']); // the sentinel behind the look
    bot.send(
      `A nervous hermit beckons you closer. ${ESC}[1;33mPQ QUESTION hermit${ESC}[0m or ${ESC}[1;33mPQ ASK hermit${ESC}[0m\r\n`,
    );
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(1);
    expect(bot.sent().some((c) => /pq ask/i.test(c))).toBe(false);
  });
});

describe('movement on the legs of an Elite walk', () => {
  it('refreshes before a leg when movement is known and low, and starts the walk once it worked', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.points(5);
    bot.sendCommand.mockClear();
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.sent()).toEqual(['cast refresh']);
    expect(bot.route.starts).toBe(0);

    bot.send('You feel less tired.');
    bot.points(90);
    expect(bot.route.starts).toBe(1);
  });

  it('starts the leg at once when movement is fine, and with no cast when nothing is known', async () => {
    const fine = setup();
    fine.alias('pq start');
    fine.points(90);
    fine.sendCommand.mockClear();
    fine.send(...REQUEST, STEP1);
    await fine.flush();
    expect(fine.sent()).not.toContain('cast refresh');
    expect(fine.route.starts).toBe(1);

    const unknown = await atFirstStep();
    expect(unknown.route.starts).toBe(1);
  });

  it('drops a leg that waits for a refresh when the bot is stopped', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.points(5);
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    bot.alias('pq stop');
    bot.send('You feel less tired.');
    bot.points(90);
    expect(bot.route.starts).toBe(0);
  });
});

describe('an Elite area the player avoids (E65)', () => {
  const FOREST = { avoidAreas: 'the venerable forest', questDifficulty: 'elite' };
  const JOVAR = 'Question the old hermit at Second Floor in Jovar.';

  it('clears at once, before any walking, and asks again after the delay', async () => {
    const bot = setup(FOREST);
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
    expect(bot.route.starts).toBe(0);
    expect(bot.said().join('\n')).toContain('the venerable forest is on your avoid list');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(1_000);
    expect(bot.sent()).toEqual(['pq request find elite']);
  });

  it('walks a quest in another area, and a list with spaces, commas and capitals still matches', async () => {
    const other = setup(FOREST);
    other.alias('pq start');
    other.send(...REQUEST, JOVAR);
    await other.flush();
    expect(other.sent()).not.toContain('pq clear');
    expect(other.route.starts).toBe(1);

    const listed = setup({ ...FOREST, avoidAreas: 'Ivory Waste,  The Venerable Forest ;Jovar' });
    listed.alias('pq start');
    listed.send(...REQUEST, STEP1);
    await listed.flush();
    expect(listed.sent()).toContain('pq clear');
  });

  it('matches a picked part of an area named in the step, and not a name that is only part of a longer word', async () => {
    const part = setup({ ...FOREST, avoidAreas: 'Second Floor' });
    part.alias('pq start');
    part.send(...REQUEST, JOVAR);
    await part.flush();
    expect(part.sent()).toContain('pq clear');

    const longer = setup({ ...FOREST, avoidAreas: 'Jova' });
    longer.alias('pq start');
    longer.send(...REQUEST, JOVAR);
    await longer.flush();
    expect(longer.sent()).not.toContain('pq clear');
  });

  it('waits out the backoff by default, so an avoided quest is cleared even with no free clear', async () => {
    const bot = setup(FOREST);
    bot.alias('pq start');
    for (let i = 0; i < 3; i++) bot.send('Quest cleared.');
    bot.sendCommand.mockClear();
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
  });

  it('takes the quest when no clear is free and the backoff is not waited out, and says why', async () => {
    const bot = setup({ ...FOREST, waitOutBackoff: false });
    bot.alias('pq start');
    for (let i = 0; i < 3; i++) bot.send('Quest cleared.'); // three clears of the player's own in the hour
    bot.sendCommand.mockClear();
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.sent()).not.toContain('pq clear');
    expect(bot.route.starts).toBe(1);
    expect(bot.said().join('\n')).toContain('no clear is free');
  });

  it("with the backoff waited out it clears anyway, and asks again after the game's minute", async () => {
    const bot = setup({ ...FOREST, waitOutBackoff: true });
    bot.alias('pq start');
    for (let i = 0; i < 3; i++) bot.send('Quest cleared.');
    bot.sendCommand.mockClear();
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(59_999);
    expect(bot.sent()).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(bot.sent()).toEqual(['pq request find elite']);
  });

  it('does not count the quests it clears by choice toward the three bad ones that end the cycle', async () => {
    const bot = setup({ ...FOREST, waitOutBackoff: true });
    bot.alias('pq start');
    for (let i = 0; i < 5; i++) {
      bot.send(...REQUEST, STEP1);
      await bot.flush();
      jest.advanceTimersByTime(5 * 60_000);
    }
    expect(bot.said().join('\n')).not.toContain('3 consecutive bad quests');
    expect(bot.running()).toBe(true);
    expect(bot.sent().filter((c) => c === 'pq clear')).toHaveLength(5);
  });

  it('leaves a quest that pq info shows again alone: the player clears that one', async () => {
    const bot = setup(FOREST);
    bot.alias('pq start');
    bot.send(...REQUEST, JOVAR); // taken: another area
    await bot.flush();
    bot.sendCommand.mockClear();
    bot.send(STEP1); // a step line while the quest runs (pq info prints them again)
    await bot.flush();
    expect(bot.sent()).not.toContain('pq clear');
  });
});

describe('a whole Elite quest (E31, E42)', () => {
  it('walks each step, sends each hint once, picks the item up and turns it in', async () => {
    const bot = await atFirstStep();
    expect(bot.route.starts).toBe(1);

    // step 1: arrive, the bot looks once, the hint shows (twice: only one command)
    bot.route.arrive('a');
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']); // the sentinel behind the look
    bot.send(hint('PQ question hermit'));
    bot.send(hint('PQ question hermit'));
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(1);

    // step 2: the game names the next step, in another room
    bot.route.dest = { roomIds: ['b'], label: 'Cave', source: 'quest' };
    bot.send('The old hermit whispers, Follow the trail.', STEP2);
    await bot.flush();
    expect(bot.route.starts).toBe(2);
    bot.route.arrive('b');
    bot.send(hint('PQ question witch'));
    expect(bot.sent()).toContain('pq question witch');

    // step 3: the action, the item uncovered, picked up (a ring the old pickup list did not know)
    bot.route.dest = { roomIds: ['c'], label: 'Cave', source: 'quest' };
    bot.send(STEP3);
    await bot.flush();
    bot.route.arrive('c');
    bot.send(hint('PQ dig'));
    expect(bot.sent()).toContain('pq dig');
    bot.send('You uncover a royal signet ring! Pick it up with GET.');
    expect(bot.sent().at(-1)).toMatch(/^get all\./);
    bot.send('You get a royal signet ring.');
    await bot.flush(); // the guide shows no task master here: the old way back
    expect(bot.sent()).toContain('pq complete');
    expect(bot.route.starts).toBe(3);
  });

  it('reads the quest from lines that arrive in pieces', async () => {
    const bot = setup();
    bot.alias('pq start');
    const text = [...REQUEST, STEP1].map((l) => `${l}\r\n`).join('');
    bot.plugin.onEvent!(bot.api, { name: 'shatteredarchive:raw-data', payload: { rawText: text.slice(0, 120) } });
    bot.plugin.onEvent!(bot.api, { name: 'shatteredarchive:raw-data', payload: { rawText: text.slice(120) } });
    await bot.flush();
    expect(bot.route.starts).toBe(1);
  });

  it('takes the same step printed again (pq info) for the same step', async () => {
    const bot = await atFirstStep();
    bot.send(STEP1);
    await bot.flush();
    expect(bot.route.starts).toBe(1);
  });

  it('stays at the spot when the player is already in a room of the step', async () => {
    const bot = setup();
    bot.route.here = 'b';
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.route.starts).toBe(0);
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']); // the sentinel behind the look
  });

  it('takes the item name from the uncover line when the quest master was not heard', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You ask The Royal Taskmaster of Verminasia for a quest.', 'Elite Find - 200 QP.', STEP3);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'));
    bot.send('You uncover the Queen moonstone comb! Pick it up with GET.');
    expect(bot.sent().at(-1)).toBe('get all.comb');
    bot.send('You get the queen moonstone comb.');
    await bot.flush();
    expect(bot.sent()).toContain('pq complete');
  });
});

describe('a step read just before the bot stopped', () => {
  it('does not walk to it', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    jest.advanceTimersByTime(0); // the guide is being asked...
    bot.alias('pq stop'); // ...and the bot is stopped before it answers
    await bot.flush();
    expect(bot.route.starts).toBe(0);
  });

  it('does not report the guide failing for it', async () => {
    const bot = setup();
    bot.route.rejectSettled = true;
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    jest.advanceTimersByTime(0); // the guide is being asked...
    bot.alias('pq stop'); // ...and the bot is stopped before it answers
    await bot.flush();
    expect(bot.said().join('\n')).not.toContain('could not read the line');
  });
});

describe('nothing is sent unless the bot was started (E35)', () => {
  it('does not walk or send when the lines are read by an idle bot', async () => {
    const bot = setup();
    bot.send(...REQUEST, STEP1, hint('PQ question hermit'));
    await bot.flush();
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.starts).toBe(0);
  });
});

describe('every way the run ends (E36, E40)', () => {
  it('pq stop ends the walk and sends nothing after', async () => {
    const bot = await atFirstStep();
    bot.sendCommand.mockClear();
    bot.alias('pq stop');
    expect(bot.route.stops).toBeGreaterThan(0);
    bot.send(hint('PQ question hermit'));
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('the emergency stop ends the walk and the timers', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.sendCommand.mockClear();
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(true);
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.stops).toBe(0); // the arrival had already ended the walk
  });

  it('a lost connection stops the bot', async () => {
    const bot = setup();
    bot.plugin.onEnable!(bot.api);
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    bot.handlers.get('game:remote-server:close')!();
    expect(bot.route.stops).toBe(1);
    expect(bot.said().join('\n')).toContain('Connection lost');
    expect(bot.running()).toBe(false);
  });

  it('a player-kill interrupt stops the walk', async () => {
    const bot = await atFirstStep();
    bot.send('Help!  I am being attacked by a thief');
    expect(bot.route.stops).toBe(1);
    expect(bot.running()).toBe(false);
  });

  it('clearing the quest during the steps stops the bot', async () => {
    const bot = await atFirstStep();
    bot.send('Quest cleared.');
    expect(bot.running()).toBe(false);
    expect(bot.route.stops).toBe(1);
    expect(bot.said().join('\n')).toContain('cleared during its steps');
  });

  it('a fight stops the walk, and the step is asked for again when it is over', async () => {
    const bot = await atFirstStep();
    bot.fighting(true);
    expect(bot.route.stops).toBe(1);
    bot.sendCommand.mockClear();
    bot.fighting(false);
    jest.advanceTimersByTime(30_000);
    expect(bot.sent()).toEqual(['pq info']);
    bot.send(STEP1);
    await bot.flush();
    expect(bot.route.starts).toBe(2);
  });
});

describe('rooms that share a title (E37)', () => {
  it('walks to the next room of the step when no hint shows, and sends the command where it does', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(WORTH); // the look is answered
    await bot.flush(); // the narrowed destination's route is awaited before the walk starts
    expect(bot.route.narrowed).toEqual([['b', 'c']]);
    expect(bot.route.starts).toBe(2);
    bot.route.arrive('b');
    bot.send(WORTH); // the look is answered
    await bot.flush();
    expect(bot.route.narrowed.at(-1)).toEqual(['c']);
    bot.route.arrive('c');
    bot.send(hint('PQ question hermit'));
    expect(bot.sent()).toContain('pq question hermit');
  });

  it('walks on to the other rooms when the arrival cleared the destination and the map could not say which look-alike room it reached (the Ice Crystal Cavern, 2026-12-26)', async () => {
    const bot = await atFirstStep();
    bot.route.clearOnArrive = true;
    bot.route.arrive('a'); // the arrival names the room the route led to
    bot.send(WORTH); // the look is answered
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['b', 'c']]);
    expect(bot.route.starts).toBe(2);
    bot.route.clearOnArrive = true;
    bot.route.arrive('b');
    bot.send(WORTH); // the look is answered
    await bot.flush();
    expect(bot.route.narrowed.at(-1)).toEqual(['c']);
    expect(bot.running()).toBe(true);
  });

  it('moves on as soon as the game has answered the look, not after the full wait (the look took 0.5 s and the bot waited 6 s, 2026-12-26)', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    jest.advanceTimersByTime(500); // the game's answer to the look and the sentinel behind it
    expect(bot.route.narrowed).toEqual([]);
    bot.send(WORTH);
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['b', 'c']]);
    expect(bot.route.starts).toBe(2);
  });

  it('does not move on when the hint comes with the answer to the look: the hint is sent and the sentinel changes nothing', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(hint('PQ question hermit'));
    bot.send(WORTH);
    await bot.flush();
    expect(bot.sent()).toContain('pq question hermit');
    expect(bot.route.narrowed).toEqual([]);
    expect(bot.route.starts).toBe(1);
  });

  it('still decides by the wait when the game never answers the sentinel', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    jest.advanceTimersByTime(5_999);
    expect(bot.route.narrowed).toEqual([]);
    jest.advanceTimersByTime(60_000); // the wait is 6 s plus whatever lag the log still counts
    await bot.flush();
    expect(bot.route.narrowed).toEqual([['b', 'c']]);
  });

  it('looks in the room it stands in when the step was arrived at the moment it was set, and does not stop for a missing destination (the pilgrim, 2026-12-26)', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.route.dest = null; // the route arrived at once and cleared the destination
    bot.route.arrived = true;
    bot.route.here = 'a';
    bot.route.walked = { roomIds: ['a', 'b'], label: 'Cave', source: 'quest' };
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.route.newSteps).toBe(1);
    expect(bot.running()).toBe(true);
    expect(bot.said().join('\n')).not.toContain('no room for this step');
    expect(bot.sent().slice(-2)).toEqual(['look', 'worth']);
    expect(bot.route.starts).toBe(0);
  });

  it('still stops, saying so, when the step has no destination at all', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.route.dest = null;
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain('no room for this step');
  });

  it('stops when every room of the step was tried', async () => {
    const bot = await atFirstStep();
    bot.route.dest = { roomIds: ['a'], label: 'Cave', source: 'quest' };
    bot.route.arrive('a');
    bot.send(WORTH); // the look is answered
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain('No hint showed');
  });

  it('stops when the room it stands in is not known', async () => {
    const bot = await atFirstStep();
    bot.route.arrive(null);
    bot.send(WORTH); // the look is answered
    expect(bot.running()).toBe(false);
  });

  it('stops when the destination was taken away before the next room', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.route.dest = null;
    bot.send(WORTH); // the look is answered
    expect(bot.running()).toBe(false);
  });
});

describe('the hint and the walk in either order (E38)', () => {
  it('sends the command once when the hint shows before the walk reports its arrival', async () => {
    const bot = await atFirstStep();
    bot.send(hint('PQ question hermit'));
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(1);
    expect(bot.route.stops).toBe(1);
    bot.route.arrive('a'); // the walk ends later: nothing more is sent
    expect(bot.sent()).not.toContain('look');
  });

  it('ignores the last step hint printed again before the new step is walked', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(hint('PQ question hermit'));
    bot.send(STEP2, hint('PQ question hermit'));
    await bot.flush();
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(1);
    bot.route.arrive('b');
    bot.send(hint('PQ question witch'));
    expect(bot.sent()).toContain('pq question witch');
  });

  it('sends the same command again for a new step once the bot has walked to it', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(hint('PQ question hermit'));
    bot.route.dest = { roomIds: ['b'], label: 'Cave', source: 'quest' };
    bot.send(STEP2);
    await bot.flush();
    bot.route.arrive('b');
    bot.send(hint('PQ question hermit'));
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(2);
  });

  it('sends nothing for a hint that is not yellow', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send('Somebody says, Try PQ question hermit');
    bot.send('You may PQ dig here');
    expect(bot.sent().filter((c) => c.startsWith('pq '))).toEqual(['pq request find elite']);
  });
});

describe('a step that does not go on (E39)', () => {
  it('stops after a wait and never sends the command again', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(hint('PQ question hermit'));
    jest.advanceTimersByTime(20_000);
    expect(bot.running()).toBe(false);
    expect(bot.sent().filter((c) => c === 'pq question hermit')).toHaveLength(1);
    expect(bot.said().join('\n')).toContain('did not go on after "pq question hermit"');
  });

  it('stops when the item was uncovered and not picked up', async () => {
    const bot = await atFirstStep();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    jest.advanceTimersByTime(20_000);
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain('not picked up');
  });
});

describe('a quest the bot does not play (E41)', () => {
  it('clears it and asks again instead of stopping', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.sendCommand.mockClear();
    bot.send('You ask The Royal Taskmaster of Verminasia for a quest.', 'Hard Bounty - 50 to 80 QP.');
    bot.send('May the gods go with you!');
    await bot.flush();
    expect(bot.sent()).toEqual(['worth', 'pq clear']);
    expect(bot.running()).toBe(true);
    expect(bot.said().join('\n')).toContain('hard bounty quest: the bot cannot place it on the map');
  });

  it('does not walk an Elite quest by the old area flow when the farewell comes before any step', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You ask The Royal Taskmaster of Verminasia for a quest.', 'Elite Find - 200 to 300 QP and gold.');
    bot.sendCommand.mockClear();
    bot.send('May the gods go with you!');
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.said().join('\n')).not.toContain('Unknown area');
  });
});

describe('the route cannot take the bot (E43)', () => {
  it.each([
    [
      'the walk will not start',
      (r: FakeRoute) => {
        r.allowStart = false;
        r.blocked = 'You are fighting.';
      },
      'You are fighting.',
    ],
    [
      'the walk will not start and says nothing',
      (r: FakeRoute) => {
        r.allowStart = false;
      },
      'there is no route from here',
    ],
    [
      'the step has no destination',
      (r: FakeRoute) => {
        r.dest = null;
      },
      'no room for this step',
    ],
    [
      "the destination is not the quest's",
      (r: FakeRoute) => {
        r.dest = { roomIds: ['a'], label: 'x', source: 'map' };
      },
      'no room for this step',
    ],
    [
      'the guide could not read the step',
      (r: FakeRoute) => {
        r.rejectSettled = true;
      },
      'could not read the line',
    ],
  ])('stops when %s', async (_why, change, said) => {
    const bot = setup();
    change(bot.route);
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain(said);
  });

  it('stops when the route is gone by the time the step is read', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    setQuestWalkProvider(null);
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain('route is not available');
  });

  it('stops when the walk ends without arriving', async () => {
    const bot = await atFirstStep();
    bot.route.endWithout('Walk stopped: a fight started.');
    expect(bot.running()).toBe(false);
    expect(bot.said().join('\n')).toContain('a fight started');
  });

  it.each([
    'Walk stopped: the move failed. Alas, you cannot go that way.',
    'Walk stopped: the way is still shut after opening it.',
    'Walk stopped: "c gate slum lord" did not take you anywhere. The route leaves it out for this destination.',
    // the map lacks the room the game put the bot in (a renamed hallway), cannot tell it, or has no way on from it: the bot goes home, it does not stand there
    'Walk stopped: This room is not on the map.',
    'Walk stopped: the map is not sure which room you are in.',
    'Walk stopped: no other way was found. Type look, then press Walk.',
    'Walk stopped: there is no route from here.',
    'Walk stopped: the destination is too far to search.',
    'Walk stopped: the map could not be read.',
  ])('clears the quest and asks anew when the game refuses a step (%s)', async (notice) => {
    const bot = await atFirstStep();
    bot.sendCommand.mockClear();
    bot.route.endWithout(notice);
    expect(bot.running()).toBe(true); // not stopped
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('pq clear');
    expect(bot.said().join('\n')).toContain('The walk to the quest step ended');
    expect(bot.said().join('\n')).toContain('then another quest');
  });

  describe('the walk reaches a room of the step but the map cannot tell which look-alike room it is (a cavern of one title, 2026-12-26)', () => {
    const UNSURE = 'Walk stopped: the map cannot tell whether this room is the destination.';

    it('looks once, and when no hint shows clears the quest and asks anew instead of standing there', async () => {
      const bot = await atFirstStep();
      bot.sendCommand.mockClear();
      bot.route.endWithout(UNSURE);
      expect(bot.sent().slice(-2)).toEqual(['look', 'worth']); // the look, with the sentinel behind it
      expect(bot.sent()).not.toContain('recall');
      bot.send(WORTH); // the game answered the look and no hint came with it
      expect(bot.running()).toBe(true); // not stopped
      expect(bot.sent()).toContain('recall');
      expect(bot.sent()).toContain('pq clear');
      expect(bot.said().join('\n')).toContain('the map cannot tell whether this room is the destination');
    });

    it('carries on with the step when the look shows its hint', async () => {
      const bot = await atFirstStep();
      bot.sendCommand.mockClear();
      bot.route.endWithout(UNSURE);
      bot.send(hint('PQ question hermit'));
      expect(bot.sent()).toContain('pq question hermit');
      bot.send(WORTH);
      expect(bot.sent()).not.toContain('pq clear');
      expect(bot.running()).toBe(true);
    });
  });

  describe('a walk stalled by a game that answered late (a timer macro held its input queue, 2026-12-26)', () => {
    const TIMEOUT = 'Walk stopped: the move failed. (timeout)';
    const NOT_CONFIRMED = 'Walk stopped: the move was not confirmed. Type look, then press Walk.';

    /** The walk ends with `notice`; the game then answers the sentinel and the bot looks and walks on after its pause. */
    async function stallAndRecover(bot: Awaited<ReturnType<typeof atFirstStep>>, notice: string) {
      bot.sendCommand.mockClear();
      bot.route.endWithout(notice);
      if (bot.sent().includes('recall')) return;
      expect(bot.sent()).toContain('worth'); // waits for the game to answer everything sent before
      expect(bot.sent()).not.toContain('look');
      bot.send(WORTH);
      expect(bot.sent()).toContain('look');
      jest.advanceTimersByTime(1000);
      await bot.flush();
    }

    it.each([TIMEOUT, NOT_CONFIRMED])('waits for the game, looks and walks on instead of clearing the quest (%s)', async (notice) => {
      const bot = await atFirstStep();
      const startsBefore = bot.route.starts;
      await stallAndRecover(bot, notice);
      expect(bot.sent()).not.toContain('recall');
      expect(bot.sent()).not.toContain('pq clear');
      expect(bot.route.starts).toBe(startsBefore + 1);
      expect(bot.running()).toBe(true);
    });

    it('gives up after two stalls with no timer to blame: the third clears the quest as before', async () => {
      const bot = await atFirstStep();
      await stallAndRecover(bot, TIMEOUT);
      await stallAndRecover(bot, TIMEOUT);
      await stallAndRecover(bot, TIMEOUT);
      expect(bot.sent()).toContain('recall');
      expect(bot.sent()).toContain('pq clear');
    });

    it('is more patient when a user timer fired just before: the tries are not used up until a longer limit', async () => {
      const bot = await atFirstStep();
      const startsBefore = bot.route.starts;
      bot.fireTimer('food');
      for (let i = 0; i < 6; i++) {
        await stallAndRecover(bot, TIMEOUT);
        expect(bot.sent()).not.toContain('recall');
        bot.fireTimer('food');
      }
      expect(bot.route.starts).toBe(startsBefore + 6);
      await stallAndRecover(bot, TIMEOUT);
      expect(bot.sent()).toContain('pq clear'); // the seventh is too many
    });

    it('does not blame a timer that fired long ago', async () => {
      const bot = await atFirstStep();
      bot.fireTimer('food');
      jest.advanceTimersByTime(31_000);
      await stallAndRecover(bot, TIMEOUT);
      await stallAndRecover(bot, TIMEOUT);
      await stallAndRecover(bot, TIMEOUT);
      expect(bot.sent()).toContain('pq clear');
    });

    it('does not walk on when the bot was stopped during the pause after the look', async () => {
      const bot = await atFirstStep();
      const startsBefore = bot.route.starts;
      bot.sendCommand.mockClear();
      bot.route.endWithout(TIMEOUT);
      bot.send(WORTH);
      expect(bot.sent()).toContain('look');
      bot.alias('pq stop');
      jest.advanceTimersByTime(2000);
      await bot.flush();
      expect(bot.route.starts).toBe(startsBefore);
    });

    it('does not look or walk on when the quest moved on while it waited: the hint came with the late answers and its command was sent', async () => {
      const bot = await atFirstStep();
      const startsBefore = bot.route.starts;
      bot.sendCommand.mockClear();
      bot.route.endWithout(TIMEOUT);
      bot.send(hint('PQ question hermit')); // the room's hint arrived behind the stalled move: the step is done
      expect(bot.sent()).toContain('pq question hermit');
      bot.send(WORTH);
      jest.advanceTimersByTime(2000);
      await bot.flush();
      expect(bot.sent()).not.toContain('look');
      expect(bot.route.starts).toBe(startsBefore);
    });

    it('does not walk on when the bot was stopped while it waited for the game', async () => {
      const bot = await atFirstStep();
      const startsBefore = bot.route.starts;
      bot.sendCommand.mockClear();
      bot.route.endWithout(TIMEOUT);
      bot.alias('pq stop');
      bot.send(WORTH);
      jest.advanceTimersByTime(2000);
      await bot.flush();
      expect(bot.route.starts).toBe(startsBefore);
      expect(bot.sent()).not.toContain('look');
    });
  });

  it('goes on toward the destination the guide moved to when it ends the walk ("the destination changed"), and clears nothing', async () => {
    const bot = await atFirstStep();
    const startsBefore = bot.route.starts;
    bot.sendCommand.mockClear();
    bot.route.endWithout('Walk stopped: the destination changed.');
    await bot.flush();
    expect(bot.running()).toBe(true);
    expect(bot.route.starts).toBe(startsBefore + 1); // a new walk toward the quest's destination now shown
    expect(bot.sent()).not.toContain('recall');
    expect(bot.sent()).not.toContain('pq clear');
  });

  it('starts no new walk when the bot was stopped before the new destination settled', async () => {
    const bot = await atFirstStep();
    const startsBefore = bot.route.starts;
    bot.route.endWithout('Walk stopped: the destination changed.');
    bot.alias('pq stop'); // the player stops the bot while the route is still settling
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.route.starts).toBe(startsBefore);
  });

  it('still goes on toward the new destination when the route cannot say it has settled', async () => {
    const bot = await atFirstStep();
    const startsBefore = bot.route.starts;
    bot.route.rejectSettled = true;
    bot.route.endWithout('Walk stopped: the destination changed.');
    await bot.flush();
    expect(bot.running()).toBe(true);
    expect(bot.route.starts).toBe(startsBefore + 1);
  });

  it('stops when the destination changed to one that is not the quest step (the player chose another place)', async () => {
    const bot = await atFirstStep();
    const startsBefore = bot.route.starts;
    bot.route.dest = { roomIds: ['x'], label: 'Somewhere else', source: 'map' };
    bot.route.endWithout('Walk stopped: the destination changed.');
    await bot.flush();
    expect(bot.running()).toBe(false);
    expect(bot.route.starts).toBe(startsBefore);
    expect(bot.sent()).not.toContain('pq clear');
  });

  it('still stops, and clears nothing, when the player or a fight ended the walk', async () => {
    const bot = await atFirstStep();
    bot.sendCommand.mockClear();
    bot.route.endWithout('Walk stopped: another move was sent.');
    expect(bot.running()).toBe(false);
    expect(bot.sent()).not.toContain('pq clear');
  });

  it.each(['Walk stopped.', 'Walk stopped: the connection was lost.', 'Walk stopped: the route window was closed.'])(
    'does not mistake the player closing or stopping the walk for a map failure (%s)',
    async (notice) => {
      const bot = await atFirstStep();
      bot.sendCommand.mockClear();
      bot.route.endWithout(notice);
      expect(bot.running()).toBe(false);
      expect(bot.sent()).not.toContain('recall');
      expect(bot.sent()).not.toContain('pq clear');
    },
  );

  it('stops when the walk ends at once without a reason', async () => {
    const bot = await atFirstStep();
    bot.route.notice = null;
    bot.route.endWithout(null as unknown as string);
    expect(bot.said().join('\n')).toContain('it did not arrive');
  });

  it('stops when the walk ended while it started', async () => {
    const bot = setup();
    bot.route.bridge.start = () => {
      bot.route.starts += 1;
      bot.route.walking = false;
      bot.route.notice = 'Walk stopped: the connection is not in the game.';
      return true;
    };
    bot.alias('pq start');
    bot.send(...REQUEST, STEP1);
    await bot.flush();
    expect(bot.said().join('\n')).toContain('connection is not in the game');
  });
});

describe('the way back to the task master (E44)', () => {
  const MASTER: Destination = { roomIds: ['m1', 'm2'], label: 'Quest master', source: 'quest-master' };

  /** The item is picked up, and the guide has put the task master on the route. */
  async function pickedUp(change: (r: FakeRoute) => void = () => {}) {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP3);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.route.dest = MASTER;
    change(bot.route);
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    await bot.flush();
    return bot;
  }

  it('walks to the room the route shows and hands the quest in there', async () => {
    const bot = await pickedUp();
    expect(bot.route.starts).toBe(2);
    expect(bot.sent()).not.toContain('recall');
    bot.route.arrive('m1');
    expect(bot.sent()).toEqual(['pq complete', 'worth']);
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    expect(bot.sent()).toContain('recall'); // the rest walk of the old flow
    jest.advanceTimersByTime(60_000);
    expect(bot.sent().filter((c) => c === 'pq complete')).toHaveLength(1);
  });

  it('hands in at once when the player already stands in the task master room', async () => {
    const bot = await pickedUp((r) => void (r.here = 'm2'));
    expect(bot.route.starts).toBe(1);
    expect(bot.sent()).toEqual(['pq complete', 'worth']);
  });

  it.each([
    ['no task master is known', (r: FakeRoute) => void (r.dest = null), 'no task master is known'],
    [
      'the walk will not start',
      (r: FakeRoute) => void ((r.allowStart = false), (r.blocked = 'You are fighting.')),
      'You are fighting.',
    ],
    [
      'the walk will not start and says nothing',
      (r: FakeRoute) => void (r.allowStart = false),
      'there is no route from here',
    ],
    ['the guide cannot read the line', (r: FakeRoute) => void (r.rejectSettled = true), 'could not read the line'],
  ])('uses the old way back when %s', async (_why, change, said) => {
    const bot = await pickedUp(change);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('pq complete');
    expect(bot.said().join('\n')).toContain(said);
    expect(bot.running()).toBe(true);
  });

  it('uses the old way back, saying the way crosses the open sea, when the walk to the task master would go over it', async () => {
    const bot = await pickedUp((r) => void (r.atSea = true));
    expect(bot.route.starts).toBe(1); // no walk was started for the way back
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('pq complete');
    expect(bot.said().join('\n')).toContain('crosses the open sea');
  });

  it('uses the old way back when the route is gone', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP3);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.sendCommand.mockClear();
    bot.send('You get a royal signet ring.');
    setQuestWalkProvider(null);
    await bot.flush();
    expect(bot.sent()).toContain('pq complete');
    expect(bot.said().join('\n')).toContain('The route is not available');
  });

  it('uses the old way back when the walk ends without arriving', async () => {
    const bot = await pickedUp();
    bot.sendCommand.mockClear();
    bot.route.endWithout('Walk stopped: another move was sent.');
    expect(bot.sent()).toContain('recall');
    expect(bot.said().join('\n')).toContain('another move was sent');
  });

  it('uses the old way back when the walk ends with no reason given', async () => {
    const bot = await pickedUp();
    bot.route.endWithout(null as unknown as string);
    expect(bot.said().join('\n')).toContain('it did not arrive');
  });

  it('uses the old way once when nobody takes the quest', async () => {
    const bot = await pickedUp();
    bot.route.arrive('m1');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(20_000);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent().filter((c) => c === 'pq complete')).toHaveLength(1);
    expect(bot.said().join('\n')).toContain('nobody took the quest');
  });

  it('does not use the old way after the quest master congratulated the player', async () => {
    const bot = await pickedUp();
    bot.route.arrive('m1');
    bot.send('The Royal Taskmaster says Congratulations on completing the quest!');
    bot.sendCommand.mockClear();
    jest.advanceTimersByTime(60_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });

  it('stops the walk when the bot is stopped on the way', async () => {
    const bot = await pickedUp();
    bot.alias('pq stop');
    expect(bot.route.stops).toBe(1);
    bot.route.arrive('m1');
    expect(bot.sent()).not.toContain('pq complete');
  });

  it('finishes the hand-in the old way after a fight on the way back', async () => {
    const bot = await pickedUp();
    bot.fighting(true);
    expect(bot.route.stops).toBe(1);
    bot.sendCommand.mockClear();
    bot.fighting(false);
    jest.advanceTimersByTime(30_000);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('pq complete');
  });

  it('does not walk back for a quest that was stopped before the guide answered', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(...REQUEST, STEP3);
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.', 'You get a royal signet ring.');
    jest.advanceTimersByTime(0);
    bot.alias('pq stop');
    bot.route.rejectSettled = true;
    bot.sendCommand.mockClear();
    await bot.flush();
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });
});
