// The shortcut from the clan hall (E66): the home's gate spell, then the map walks the rest to the quest master. A gate that does not open, a
// map that has no way on, or a stop each end in a defined place: the usual walk, or nothing sent. The route is a fake bridge.
import type { PluginRuntimeApi } from '@shatteredarchive/types-client';
import { resetEmergencyStopForTests } from '../emergencyStop/emergencyStop';
import { setQuestWalkProvider, type QuestWalk } from '../questWalk';
import type { Destination } from '../worldmap/route/destination';
import { createQuestBotPlugin } from './questEngineTestKit';

const ESC = String.fromCharCode(27);
const hint = (command: string): string => `A cold wind blows here. ${ESC}[1;33m${command}${ESC}[0m\r\n`;
const REQUEST = [
  'You ask The Royal Taskmaster of Verminasia for a quest.',
  "The Royal Taskmaster of Verminasia says 'Vile thieves have stolen a royal signet ring from the royal treasury!'",
  'Elite Find - 200 to 300 QP and gold.',
];
const GATE = 'c gate slum lord';
const OPENED = 'You step through a gate and vanish.';
const WORTH = 'Your current worth: 100 gold';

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
  placeFound: boolean;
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
    placeFound: true,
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
      settled: () => Promise.resolve(),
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

function setup(config: Record<string, unknown> = {}, hostExtra: Record<string, unknown> = {}) {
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
    useShortcuts: true,
    ...config,
  };
  const sendCommand = jest.fn();
  const writeTerminal = jest.fn();
  const handlers = new Map<string, () => void>();
  const api = {
    getConfig: () => cfg,
    updateConfig: jest.fn(),
    sendCommand,
    writeTerminal,
    log: jest.fn(),
    onEvent: (name: string, cb: () => void) => {
      handlers.set(name, cb);
      return () => handlers.delete(name);
    },
    ...hostExtra,
  } as unknown as PluginRuntimeApi;
  plugin.onEnable!(api);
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
    plugin,
    api,
    handlers,
    route,
    send,
    flush,
    sendCommand,
    alias: (cmd: string) => plugin.onAlias!(api, cmd),
    prompt: () => plugin.onEvent!(api, { name: 'game:char-data', payload: {} }),
    sent: () => sendCommand.mock.calls.map((c) => String(c[0])),
    said: () => writeTerminal.mock.calls.map((c) => String(c[0]).replace(/\{[A-Za-z]/g, '')).join('\n'),
  };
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

const casts = (bot: ReturnType<typeof setup>): number => bot.sent().filter((c) => c === GATE).length;
const requested = (bot: ReturnType<typeof setup>): boolean => bot.sent().some((c) => c.startsWith('pq request'));

describe("the travel spells by the game\u2019s own list of affects", () => {
  const affects = (list: { n: string; d: number }[]) => ({ affects: () => list });

  it('casts none that the list shows on with ticks to spare, a permanent one included, and goes straight to the gate', () => {
    const bot = setup(
      { travelBuffs: 'c fly, c pass, c invis self' },
      affects([
        { n: 'Fly', d: 40 },
        { n: 'pass door', d: -1 },
        { n: 'invisibility', d: 5 },
      ]),
    );
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', GATE]);
  });

  it('casts again one that has fewer than five ticks left, and one the list does not show', () => {
    const bot = setup(
      { travelBuffs: 'c fly, c pass, c invis self' },
      affects([
        { n: 'fly', d: 4 },
        { n: 'invisibility', d: 30 },
      ]),
    );
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', 'c fly']);
    jest.advanceTimersByTime(2_500);
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass']);
    jest.advanceTimersByTime(3_100); // pass: 2.5 s plus the 0.6 s fly still had queued
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass', 'worth']); // the gate waits for an empty queue
    bot.send(WORTH);
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass', 'worth', GATE]);
  });

  it('casts a known spell when the host has no affects list at all (the older way, by the bot\u2019s own lines)', () => {
    const bot = setup({ travelBuffs: 'c fly' });
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', 'c fly']);
  });

  it("keeps going by the game\u2019s lines for a spell the list does not know (a custom command is cast once)", () => {
    const bot = setup({ travelBuffs: 'c haste' }, affects([{ n: 'haste', d: 50 }]));
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', 'c haste']);
  });
});

describe('the gate from the hall (E66)', () => {
  it('casts the gate instead of walking out of the hall, and sends nothing else yet', () => {
    const bot = setup();
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', GATE]);
    expect(requested(bot)).toBe(false);
  });

  it('puts the travel spells on before the gate, and casts the gate only after them', () => {
    const bot = setup({ travelBuffs: 'c fly, c pass' });
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', 'c fly']);
    jest.advanceTimersByTime(2_500); // no answer counts as on
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass']);
    expect(casts(bot)).toBe(0);
    jest.advanceTimersByTime(3_100);
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass', 'worth']);
    expect(casts(bot)).toBe(0);
    bot.send(WORTH);
    expect(bot.sent()).toEqual(['stand', 'c fly', 'c pass', 'worth', GATE]);
  });

  it('casts the gate only after the game has answered a sentinel behind the spell cast just before it, and a late answer is still taken', async () => {
    const bot = setup({ travelBuffs: 'c fly' });
    bot.alias('pq start');
    jest.advanceTimersByTime(2_500); // the spell went unanswered (taken as on) while the game is busy 0.6 s more
    expect(bot.sent()).toEqual(['stand', 'c fly', 'worth']);
    expect(casts(bot)).toBe(0);
    bot.send(WORTH);
    expect(bot.sent()).toEqual(['stand', 'c fly', 'worth', GATE]);
    jest.advanceTimersByTime(3_900); // inside the 4 s the gate is given on an empty queue
    expect(bot.sent()).not.toContain('recall');
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
  });

  it('asks the game before it gives up on a gate that never answered, and walks the usual way once the game has answered', () => {
    const bot = setup({ travelBuffs: 'c fly' });
    bot.alias('pq start');
    jest.advanceTimersByTime(2_500);
    bot.send(WORTH); // the gate is cast into an empty queue
    jest.advanceTimersByTime(3_999);
    expect(bot.sent().filter((c) => c === 'worth')).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(bot.sent().filter((c) => c === 'worth')).toHaveLength(2); // the second sentinel: is the game through its queue?
    expect(bot.sent()).not.toContain('recall');
    bot.send(WORTH);
    expect(bot.said()).toContain('no answer');
    expect(bot.sent()).toContain('recall');
  });

  it('walks to the quest master room by the map once the gate opens, and asks there', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toEqual([['Verminasia', 'Room of Holy Ceremony']]);
    expect(bot.route.starts).toBe(1);
    expect(requested(bot)).toBe(false);
    bot.route.arrive('kitchen');
    expect(requested(bot)).toBe(true);
    expect(bot.sent()).not.toContain('recall'); // the gate replaced the recall walk
  });

  it('starts the walk only once the game has answered a sentinel behind the gate\u2019s lag, so the first move is not judged on a late answer', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    expect(bot.sent().at(-1)).toBe('worth');
    expect(bot.route.places).toEqual([]);
    expect(bot.route.starts).toBe(0);
    bot.send(WORTH);
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.route.starts).toBe(1);
  });

  it('walks the usual way, saying so, when the game does not answer the sentinel behind the gate in time', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    jest.advanceTimersByTime(181_000);
    await bot.flush();
    expect(bot.said()).toContain('The game did not answer in time after the gate');
    expect(bot.route.places).toEqual([]);
    expect(bot.sent()).toContain('recall');
  });

  it('asks at once when the gate lands in the quest master room', async () => {
    const bot = setup();
    bot.route.here = 'kitchen';
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.starts).toBe(0);
    expect(requested(bot)).toBe(true);
  });

  it('casts again when the first cast fails, and goes on when the second opens', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You failed.');
    expect(casts(bot)).toBe(2);
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
  });

  it('also casts the gate for the next quest when the bot rests in its hall', async () => {
    const bot = setup({ returnByRecall: true });
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.route.arrive('kitchen');
    bot.send(...REQUEST, 'Look for the cache at The Cave in The Venerable Forest.');
    await bot.flush();
    bot.route.arrive('a');
    bot.send(hint('PQ dig'), 'You uncover a royal signet ring! Pick it up with GET.');
    bot.send('You get a royal signet ring.');
    await bot.flush();
    bot.send('You hand a royal signet ring to The Royal Taskmaster of Verminasia.');
    jest.advanceTimersByTime(60_000); // the next quest starts a good while after the last cast
    bot.sendCommand.mockClear();
    bot.send('You can now quest again.');
    expect(bot.sent()).toEqual(['stand', GATE]);
    bot.send('You failed.');
    bot.send('You failed.');
    bot.send('You failed.');
    expect(bot.sent()).toContain('enter mirror'); // the hall path, as there was no recall to walk from
    expect(requested(bot)).toBe(true);
  });

  it('walks the usual way after every cast failed', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You failed.');
    bot.send('You lost your concentration.');
    bot.send('You failed.');
    expect(casts(bot)).toBe(3);
    expect(bot.said()).toContain('3 casts failed');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('nw');
    expect(requested(bot)).toBe(true);
  });

  it('walks the usual way at once when there is not enough mana', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You do not have enough mana.');
    expect(casts(bot)).toBe(1);
    expect(bot.said()).toContain('Not enough mana for the gate');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('nw');
  });

  it('walks the usual way when the game does not answer the cast', () => {
    const bot = setup();
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    expect(bot.sent().at(-1)).toBe('worth'); // not sure yet: the game is asked whether it is through its queue
    expect(bot.sent()).not.toContain('recall');
    bot.send(WORTH);
    expect(bot.said()).toContain('no answer');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('nw');
    expect(requested(bot)).toBe(true);
  });

  it.each([
    ['the map has no such room', (r: FakeRoute) => void (r.placeFound = false), 'the map has no room'],
    [
      'the walk will not start',
      (r: FakeRoute) => void ((r.allowStart = false), (r.blocked = 'You are fighting.')),
      'You are fighting.',
    ],
  ])('recalls and walks from the recall room when %s', async (_why, change, said) => {
    const bot = setup();
    change(bot.route);
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.said()).toContain(said);
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('nw'); // the last step of the recall-room path to the quest master
    expect(bot.sent()).not.toContain('enter mirror');
    expect(requested(bot)).toBe(true);
  });

  it('recalls and walks when the walk ends short of the room', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    bot.route.endWithout('Walk stopped: another move was sent.');
    expect(bot.said()).toContain('another move was sent');
    expect(bot.sent()).toContain('recall');
    expect(requested(bot)).toBe(true);
  });

  it('sends nothing more when the bot is stopped while the gate is being cast', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.send(OPENED);
    await bot.flush();
    jest.advanceTimersByTime(10_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
  });

  it('sends nothing more when the bot is stopped on the walk from the gate', async () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send(OPENED);
    await bot.flush();
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    bot.route.arrive('kitchen');
    expect(bot.sendCommand).not.toHaveBeenCalled();
  });
});

describe('the gate and the game\u2019s queue (RUNLOOP-16, RUNLOOP-17)', () => {
  /** A cast sent just before the quest cycle (what the start alias leaves queued): the log counts it, the game has not answered yet. */
  const queued = (): void =>
    void window.dispatchEvent(new CustomEvent('shatteredarchive:command-sent', { detail: { text: 'c armor' } }));
  function withRoom(key: string | null = 'hall') {
    const room = { key };
    return { room, extra: { roomKey: () => room.key } };
  }

  it('does not take a failure line of an earlier queued cast for the gate: the gate is cast once, after the sentinel (E2)', () => {
    const bot = setup();
    queued(); // after the bot exists: a new bot starts with an empty log
    bot.alias('pq start');
    expect(bot.sent()).toEqual(['stand', 'worth']); // no gate into a busy queue
    bot.send('You lost your concentration.'); // the queued cast failing: nobody's gate
    expect(casts(bot)).toBe(0);
    bot.send(WORTH);
    expect(bot.sent()).toEqual(['stand', 'worth', GATE]);
    expect(casts(bot)).toBe(1);
  });

  it('says so and walks the usual way when the game never answers the sentinel before the gate, after three minutes (E3)', () => {
    const bot = setup();
    queued(); // after the bot exists: a new bot starts with an empty log
    bot.alias('pq start');
    jest.advanceTimersByTime(179_000);
    expect(casts(bot)).toBe(0);
    expect(bot.sent()).not.toContain('recall');
    jest.advanceTimersByTime(2_000);
    expect(bot.said()).toContain('did not answer in time, so the gate was not cast');
    expect(casts(bot)).toBe(0);
    expect(bot.sent()).toContain('recall');
  });

  it.each([
    ['the room data comes before the gate line', true],
    ['the gate line comes before the room data', false],
  ])('goes on by the map when the room changed: %s (E9)', async (_order, roomFirst) => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    if (roomFirst) room.key = 'town';
    bot.send(OPENED);
    if (!roomFirst) room.key = 'town';
    expect(bot.route.places).toEqual([]); // not decided before the prompt that follows the arrival
    bot.prompt();
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
  });

  it('waits for the room data that comes a moment after the prompt, and goes on by the map, not the usual way (the 2026-12-26 run)', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    bot.prompt(); // the prompt of the arrival: the room is not read yet
    await bot.flush();
    expect(bot.route.places).toEqual([]);
    jest.advanceTimersByTime(300);
    room.key = 'town'; // the room data arrives
    jest.advanceTimersByTime(100);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
    expect(bot.said()).not.toContain('did not change');
  });

  it('reads the room after three seconds when no prompt follows the gate line', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    room.key = 'town';
    jest.advanceTimersByTime(2_999);
    expect(bot.route.places).toEqual([]);
    jest.advanceTimersByTime(1);
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
  });

  it('says so and walks the usual way when the gate said it opened and the room did not change (E19)', async () => {
    const { extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    bot.prompt();
    await bot.flush();
    expect(bot.said()).not.toContain('The gate said it opened but the room did not change'); // the room may only be late
    jest.advanceTimersByTime(2_000);
    await bot.flush();
    expect(bot.route.places).toEqual([]);
    expect(bot.said()).toContain('The gate said it opened but the room did not change');
    expect(bot.sent()).toContain('recall');
    expect(bot.sent()).toContain('nw');
    expect(requested(bot)).toBe(true);
  });

  it('takes the gate\u2019s word when the room cannot be read before or after (E20)', async () => {
    const { extra } = withRoom(null);
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    bot.prompt();
    await bot.flush();
    bot.send(WORTH); // the gate's lag is still out: the game answers the sentinel before the walk starts
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
  });

  it('goes on by the map when the gate gave no answer but the room changed (the line was missed)', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    expect(bot.sent().at(-1)).toBe('worth');
    room.key = 'town';
    bot.send(WORTH); // the silent gate's sentinel: the room changed
    await bot.flush();
    bot.send(WORTH); // the sentinel behind the gate's lag
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
  });

  it('walks the usual way, saying how long it waited, when the gate gave no answer and the room is the same', () => {
    const { extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    bot.send(WORTH);
    expect(bot.said()).toContain('no answer after 4 s and the room is the same');
    expect(bot.sent()).toContain('recall');
    expect(requested(bot)).toBe(true);
  });

  it('takes a gate line that arrives while the sentinel is out, and sends no recall for it', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    room.key = 'town';
    bot.send(OPENED); // late, but it is the gate's answer
    bot.prompt();
    // the game answers both sentinels, in order: the one the silent gate was waiting on (dropped by the gate's line, its answer is counted off), then
    // the one the walk after the gate waits for
    bot.send(WORTH);
    await bot.flush();
    expect(bot.route.places).toHaveLength(0); // the first answer is the dropped sentinel's: the map is not asked yet
    bot.send(WORTH);
    await bot.flush();
    expect(bot.route.places).toHaveLength(1);
    expect(bot.sent()).not.toContain('recall');
  });

  it('says so and walks the usual way when the sentinel after a silent gate is not answered for three minutes', () => {
    const { extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    jest.advanceTimersByTime(179_000);
    expect(bot.sent()).not.toContain('recall');
    jest.advanceTimersByTime(2_000);
    expect(bot.said()).toContain('and the game did not answer in time either');
    expect(bot.sent()).toContain('recall');
  });

  it('casts the retry behind the failed cast and gives it that cast\u2019s lag on top of its wait (E5)', () => {
    const bot = setup();
    bot.alias('pq start');
    bot.send('You failed.');
    expect(casts(bot)).toBe(2);
    jest.advanceTimersByTime(4_000); // the old wait would be over: the first cast keeps the game busy 3.1 s
    expect(bot.sent()).not.toContain('worth');
    jest.advanceTimersByTime(3_100);
    expect(bot.sent().at(-1)).toBe('worth');
  });

  it('sends nothing when the bot is stopped while the sentinel is out, whatever the game answers later (E8)', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    jest.advanceTimersByTime(4_000);
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    room.key = 'town';
    bot.send(WORTH, OPENED);
    bot.prompt();
    await bot.flush();
    jest.advanceTimersByTime(200_000);
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
  });

  it('counts the bot as running while it waits for the prompt after the gate line, and the emergency stop ends it', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED); // the room is read at the next prompt, not yet
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(true);
    bot.sendCommand.mockClear();
    room.key = 'town';
    bot.prompt();
    jest.advanceTimersByTime(10_000);
    await bot.flush();
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(false); // nothing left waiting
  });

  it('drops the wait for the prompt after the gate line when the connection closes, so a late prompt does nothing', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    bot.handlers.get('game:remote-server:close')!();
    bot.sendCommand.mockClear();
    room.key = 'town';
    bot.prompt();
    jest.advanceTimersByTime(200_000);
    await bot.flush();
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
    expect(bot.plugin.onEmergencyStop!(bot.api)).toBe(false);
  });

  it('sends nothing when the bot is stopped while the room is being read after the gate', async () => {
    const { room, extra } = withRoom('hall');
    const bot = setup({}, extra);
    bot.alias('pq start');
    bot.send(OPENED);
    bot.alias('pq stop');
    bot.sendCommand.mockClear();
    room.key = 'town';
    bot.prompt();
    jest.advanceTimersByTime(10_000);
    await bot.flush();
    expect(bot.sendCommand).not.toHaveBeenCalled();
    expect(bot.route.places).toEqual([]);
  });
});

describe('when the shortcut is not used (E66)', () => {
  it.each([
    ['it is switched off', { useShortcuts: false }],
    ['the home has no gate', { homeLocation: 'wargar' }],
  ])('walks the usual way when %s', (_why, config) => {
    const bot = setup(config);
    bot.alias('pq start');
    expect(casts(bot)).toBe(0);
    expect(requested(bot)).toBe(true);
  });

  it('walks the usual way when there is no route to walk by (a Normal quest needs none)', () => {
    const bot = setup({ questDifficulty: 'normal' });
    setQuestWalkProvider(null);
    bot.alias('pq start');
    expect(casts(bot)).toBe(0);
    expect(bot.sent()).toContain('recall');
  });
});
