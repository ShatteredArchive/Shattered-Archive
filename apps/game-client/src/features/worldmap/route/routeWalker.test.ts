// apps/game-client/src/features/worldmap/route/routeWalker.test.ts
import type { RouteStep } from '@shatteredarchive/shattered-maps-core';
import { __resetForTests as resetCharData, setCharData } from '../../charData/charDataStore';
import { startSessionGate, type SessionState } from '../../connection/sessionGate';
import { engageEmergencyStop, resetEmergencyStopForTests, runAsScript } from '../../emergencyStop/emergencyStop';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import { createDestinationStore, type Destination, type DestinationStore } from './destination';
import type { RouteState, RouteSummary } from './routeService';
import {
  createRouteWalker,
  SETTLE_MS,
  SHORTCUT_TIMEOUT_MS,
  STEP_TIMEOUT_MS,
  type RouteWalker,
  type RouteWalkerDeps,
} from './routeWalker';

const SKIPS = { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };
const GOAL: Destination = { roomIds: ['d'], label: 'The Old Inn', source: 'map' };

const step = (from: string, to: string, command: string, extra: Partial<RouteStep> = {}): RouteStep => ({
  from,
  to,
  dir: 'N',
  command,
  door: null,
  floorChange: null,
  shortcut: null,
  ...extra,
});

/** a n b e c s d */
const STEPS = [step('a', 'b', 'n'), step('b', 'c', 'e'), step('c', 'd', 's')];

function summary(steps: RouteStep[] = STEPS): RouteSummary {
  return {
    start: steps[0].from,
    goal: steps[steps.length - 1].to,
    rooms: [steps[0].from, ...steps.map((s) => s.to)],
    titles: {},
    areaNames: {},
    steps,
    cost: steps.length,
    expanded: steps.length,
    areaIds: [],
    skips: SKIPS,
  };
}

let state: RouteState;
let routeListeners: Set<() => void>;
let routeBinds: number;
let destination: DestinationStore;
let session: SessionState;
let sessionListeners: Set<(s: SessionState) => void>;
let worldListeners: Set<() => void>;
let sent: string[];
let echoed: string[];
let walker: RouteWalker;
let release: () => void;

let failedCasts: string[];

const route = {
  shortcutFailed: (command: string) => void failedCasts.push(command),
  get: () => state,
  subscribe(listener: () => void) {
    routeListeners.add(listener);
    return () => void routeListeners.delete(listener);
  },
  bind() {
    routeBinds += 1;
    return () => void (routeBinds -= 1);
  },
};

function publish(next: RouteState): void {
  state = next;
  [...routeListeners].forEach((listener) => listener());
}

const onRoute = (at: number, found: RouteSummary = summary()): RouteState => ({
  phase: 'route',
  destination: destination.get() ?? GOAL,
  route: found,
  at,
  ignored: [],
});

function changeSession(next: SessionState): void {
  session = next;
  [...sessionListeners].forEach((listener) => listener(next));
}

/** The map placed the player at `at` of the route already followed. */
const arriveAt = (at: number): void => publish({ ...(state as Extract<RouteState, { phase: 'route' }>), at });
const settle = (): void => void jest.advanceTimersByTime(SETTLE_MS);
const fight = (on: boolean): void => DispatchEvent('game:char-data', { is_fighting: on });

function make(extra: Partial<RouteWalkerDeps> = {}): RouteWalker {
  return createRouteWalker({
    world: 'test',
    route,
    destination,
    session: () => session,
    watchSession: (listener) => {
      sessionListeners.add(listener);
      return () => void sessionListeners.delete(listener);
    },
    watchWorld: (listener) => {
      worldListeners.add(listener);
      return () => void worldListeners.delete(listener);
    },
    send: (command) => void sent.push(command),
    echo: (line) => void echoed.push(line),
    ...extra,
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
  resetCharData();
  routeListeners = new Set();
  routeBinds = 0;
  sessionListeners = new Set();
  worldListeners = new Set();
  session = 'live';
  sent = [];
  echoed = [];
  failedCasts = [];
  destination = createDestinationStore();
  destination.set(GOAL);
  state = onRoute(0);
  walker = make();
  release = walker.bind();
});

afterEach(() => {
  release();
  jest.useRealTimers();
});

describe('walking the route', () => {
  it('sends one move per arrival, in order, waits for the settling pause, and says it arrived', () => {
    expect(walker.get()).toEqual({ walking: false, blocked: null, notice: null });
    expect(walker.start()).toBe(true);
    expect(sent).toEqual(['n']);
    expect(walker.get()).toEqual({ walking: true, blocked: null, notice: null });
    expect(routeBinds).toBe(1);

    arriveAt(1);
    expect(sent).toEqual(['n']);
    // a second placing of the same room while settling adds nothing
    arriveAt(1);
    jest.advanceTimersByTime(SETTLE_MS - 1);
    expect(sent).toEqual(['n']);
    jest.advanceTimersByTime(1);
    expect(sent).toEqual(['n', 'e']);

    arriveAt(2);
    settle();
    expect(sent).toEqual(['n', 'e', 's']);

    destination.clear();
    publish({ phase: 'arrived', destination: GOAL, sure: true });
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Arrived at The Old Inn.');
    expect(echoed).toEqual(['Arrived at The Old Inn.']);
    expect(routeBinds).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('sends nothing when a destination is chosen, a continent included, until Walk is pressed (RUNLOOP-14)', () => {
    expect(destination.set({ roomIds: [], continentId: 'c2', label: 'Far Land', source: 'area' })).toBe(true);
    publish(onRoute(0));
    jest.advanceTimersByTime(SETTLE_MS * 4);
    expect(sent).toEqual([]);
    expect(walker.get().walking).toBe(false);
    expect(walker.start()).toBe(true);
    expect(sent).toEqual(['n']);
  });

  it('waits while the room is still the one it left, and while the map is searching', () => {
    walker.start();
    arriveAt(0);
    publish({ phase: 'searching', destination: GOAL });
    jest.advanceTimersByTime(SETTLE_MS * 4);
    expect(sent).toEqual(['n']);
    expect(walker.get().walking).toBe(true);
  });

  it('carries on along the new route after an arrival off the old one', () => {
    walker.start();
    const again = summary([step('x', 'c', 'w'), step('c', 'd', 's')]);
    publish(onRoute(0, again));
    settle();
    expect(sent).toEqual(['n', 'w']);
  });

  it('ignores a second press of Walk while walking', () => {
    walker.start();
    expect(walker.start()).toBe(false);
    expect(sent).toEqual(['n']);
  });

  it('stops when the settling pause finds no route left to follow', () => {
    walker.start();
    arriveAt(3);
    settle();
    expect(sent).toEqual(['n']);
    expect(walker.get().notice).toBe('Walk stopped: there is no route to follow.');
  });
});

describe('an exit the map has and the game does not', () => {
  let blocked: [string, string][];
  /** A walker whose route service can leave an exit out. */
  function walkerThatCanBlock(): void {
    release();
    blocked = [];
    walker = make({ route: { ...route, blockExit: (room: string, dir: string) => void blocked.push([room, dir]) } });
    release = walker.bind();
  }
  const refused = (cmd: string, reasonLine = 'Alas, you cannot go that way.'): void =>
    void DispatchEvent('shatteredarchive:movement-failed', { cmd, reasonLine });

  it('sends the step whatever exits the game lists, because a shut door the map does not flag is missing from that list too', () => {
    walkerThatCanBlock();
    walker.start();
    expect(sent).toEqual(['n']);
    expect(blocked).toEqual([]);
    expect(echoed).toEqual([]);
  });

  it('searches again when the game answers that there is no such exit, and carries on from the same room by the new route', () => {
    walkerThatCanBlock();
    walker.start();
    refused('n');
    expect(blocked).toEqual([['a', 'n']]);
    expect(echoed).toEqual(['The map is wrong here (the game refused the move). Looking for another way.']);
    expect(walker.get().walking).toBe(true);
    publish(onRoute(0, summary([step('a', 'q', 's'), step('q', 'd', 'e')])));
    expect(sent).toEqual(['n']);
    settle();
    expect(sent).toEqual(['n', 's']);
    expect(walker.get().walking).toBe(true);
  });

  it('opens a shut way instead of calling it a map error', () => {
    walkerThatCanBlock();
    walker.start();
    refused('n', 'The gate is closed.');
    expect(sent).toEqual(['n', 'open n', 'n']);
    expect(blocked).toEqual([]);
  });

  it('ends the walk when no other way turns up in time', () => {
    walkerThatCanBlock();
    walker.start();
    refused('n');
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Walk stopped: no other way was found. Type look, then press Walk.');
  });

  it('ends the walk after the third search, with a line saying the map is wrong along the way', () => {
    walkerThatCanBlock();
    walker.start();
    refused('n');
    for (const next of ['w', 'u', 'd']) {
      publish(onRoute(0, summary([step('a', 'x', next), step('x', 'd', 'e')])));
      settle();
      refused(next);
    }
    expect(blocked).toHaveLength(3);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe(
      'Walk stopped: the map has too many exits the game does not show on this way (the game refused the move).',
    );
  });

  it('still ends the walk on a refusal that is not "no exit", and when the service cannot leave an exit out', () => {
    walkerThatCanBlock();
    walker.start();
    refused('n', 'You are too exhausted.');
    expect(walker.get().notice).toBe('Walk stopped: the move failed. You are too exhausted.');
    expect(blocked).toEqual([]);

    release();
    walker = make();
    release = walker.bind();
    walker.start();
    refused('n');
    expect(walker.get().notice).toBe('Walk stopped: the move failed. Alas, you cannot go that way.');
  });
});

describe('doors and shortcuts', () => {
  const closed = (cmd: string, reasonLine = 'The gate is closed.'): void =>
    void DispatchEvent('shatteredarchive:movement-failed', { cmd, reasonLine });

  it('walks into a mapped door like any other move, since the map cannot say whether it is shut now', () => {
    const doored = summary([step('a', 'b', 'n'), step('b', 'c', 'e', { door: 'door' })]);
    state = onRoute(0, doored);
    walker.start();
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n', 'e']);
    expect(walker.get().walking).toBe(true);
    expect(walker.get().notice).toBeNull();
  });

  it('opens a way the game says is closed and tries the same move once more, taking both echoes as its own', () => {
    walker.start();
    closed('n');
    expect(sent).toEqual(['n', 'open n', 'n']);
    expect(echoed).toEqual(['The gate is closed. Opening it (open n) and trying once more.']);
    // the connection reports our two lines once each; neither counts as the player moving
    DispatchEvent('shatteredarchive:command-sent', { text: 'open n' });
    DispatchEvent('shatteredarchive:command-sent', { text: 'n' });
    expect(walker.get().walking).toBe(true);
    // the retried move arrives, and the walk goes on with the next step
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n', 'open n', 'n', 'e']);
  });

  describe('a shut way the map shows no door on', () => {
    let shut: [string, string][];
    function walkerThatReports(steps = summary()): void {
      release();
      shut = [];
      state = onRoute(0, steps);
      walker = make({ route: { ...route, reportShut: (room: string, dir: string) => void shut.push([room, dir]) } });
      release = walker.bind();
    }

    it('lets the route service know once the game says it is shut, and still opens it', () => {
      walkerThatReports();
      walker.start();
      closed('n');
      expect(shut).toEqual([['a', 'n']]);
      expect(sent).toEqual(['n', 'open n', 'n']);
    });

    it('says nothing about a way the map already shows a door on', () => {
      walkerThatReports(summary([step('a', 'b', 'n', { door: 'door' }), step('b', 'c', 'e')]));
      walker.start();
      closed('n');
      expect(shut).toEqual([]);
      expect(sent).toEqual(['n', 'open n', 'n']);
    });

    it('keeps the door it knew of when it opens the way, so a way that stays shut is not taken for one without a door', () => {
      walkerThatReports(summary([step('a', 'b', 'n', { door: 'door' }), step('b', 'c', 'e')]));
      walker.start();
      closed('n');
      closed('n');
      expect(shut).toEqual([]);
    });

    it('says nothing for a typed command, which has no door to open, or a cast', () => {
      walkerThatReports(summary([step('a', 'b', 'enter portal', { dir: null }), step('b', 'c', 'e')]));
      walker.start();
      closed('enter portal');
      expect(shut).toEqual([]);
    });
  });

  it('ends the walk when the way is still shut after opening it, and does not loop', () => {
    walker.start();
    closed('n');
    closed('n', 'The gate is closed.');
    expect(sent).toEqual(['n', 'open n', 'n']);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Walk stopped: the way is still shut after opening it. The gate is closed.');
  });

  it('allows one opening for each room the walk leaves, not one for the whole walk', () => {
    walker.start();
    closed('n');
    arriveAt(1);
    settle();
    closed('e', 'The door is closed.');
    expect(sent).toEqual(['n', 'open n', 'n', 'e', 'open e', 'e']);
    expect(walker.get().walking).toBe(true);
  });

  it('does not try to open for a move the walk did not send, or a refusal that is not a shut way', () => {
    walker.start();
    closed('w');
    expect(sent).toEqual(['n']);
    expect(walker.get().walking).toBe(true);
    closed('n', 'The gate is locked.');
    expect(walker.get().notice).toBe('Walk stopped: the move failed. The gate is locked.');
    expect(sent).toEqual(['n']);
  });

  it('does not try to open for a shortcut cast', () => {
    const cast = step('a', 'c', 'cast gate x', {
      dir: null,
      shortcut: { spell: 'gate', label: 'gate', command: 'cast gate x' },
    });
    state = onRoute(0, summary([cast, step('c', 'd', 's')]));
    walker.start();
    closed('cast gate x');
    expect(sent).toEqual(['cast gate x']);
    expect(walker.get().notice).toBe('Walk stopped: the move failed. The gate is closed.');
  });

  it('ends the walk when the retried move is never placed', () => {
    walker.start();
    closed('n');
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(walker.get().notice).toBe('Walk stopped: the move was not confirmed. Type look, then press Walk.');
  });

  it('the emergency stop during the retry sends nothing more', () => {
    walker.start();
    closed('n');
    engageEmergencyStop();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(sent).toEqual(['n', 'open n', 'n']);
    expect(walker.get().walking).toBe(false);
  });

  const jump = (command: string, then?: string): RouteStep =>
    step('a', 'c', command, {
      dir: null,
      shortcut: { spell: 'gate', label: command, command, ...(then ? { then } : {}) },
    });
  const echoOwn = (text: string): void => DispatchEvent('shatteredarchive:command-sent', { text });

  it('sends a shortcut exactly as it was typed, waits for the arrival like a move, and walks on', () => {
    const line = 'C  gate  Bob; now ';
    publish(onRoute(0, summary([jump(line), step('c', 'd', 's')])));
    expect(walker.get().blocked).toBeNull();
    walker.start();
    expect(sent).toEqual([line]);
    echoOwn(line);
    jest.advanceTimersByTime(STEP_TIMEOUT_MS + 1);
    expect(walker.get().walking).toBe(true);
    arriveAt(1);
    settle();
    expect(sent).toEqual([line, 's']);
    expect(failedCasts).toEqual([]);
  });

  it('sends the cast and then the line that goes through it, and takes both echoes as its own', () => {
    publish(onRoute(0, summary([jump('cast portal bob', 'enter portal')])));
    walker.start();
    expect(sent).toEqual(['cast portal bob', 'enter portal']);
    echoOwn('cast portal bob');
    echoOwn('enter portal');
    expect(walker.get().walking).toBe(true);
  });

  const spellJump = (spell: 'gate' | 'portal' | 'nexus', command: string, then?: string): RouteStep =>
    step('a', 'c', command, {
      dir: null,
      shortcut: { spell, label: command, command, ...(then ? { then } : {}) },
    });

  it('takes a glittering stone out of its container and holds it before a portal, then casts and enters', () => {
    walker = make({ stoneContainer: () => ' pouch ' });
    publish(onRoute(0, summary([spellJump('portal', 'cast portal bob', 'enter portal')])));
    walker.start();
    expect(sent).toEqual(['get glittering pouch', 'hold glittering', 'cast portal bob', 'enter portal']);
    for (const line of sent) echoOwn(line);
    expect(walker.get().walking).toBe(true); // the stone lines are its own: another move did not end the walk
  });

  it('does the same for a nexus, and for a gate sends no stone at all', () => {
    walker = make({ stoneContainer: () => 'pouch' });
    publish(onRoute(0, summary([spellJump('nexus', 'cast nexus bob', 'enter portal')])));
    walker.start();
    expect(sent.slice(0, 2)).toEqual(['get glittering pouch', 'hold glittering']);
    walker.stop();

    sent.length = 0;
    walker = make({ stoneContainer: () => 'pouch' });
    publish(onRoute(0, summary([spellJump('gate', 'cast gate bob')])));
    walker.start();
    expect(sent).toEqual(['cast gate bob']);
  });

  it('sends no stone line for a portal when no container is named: the player holds the stone', () => {
    walker = make({ stoneContainer: () => '  ' });
    publish(onRoute(0, summary([spellJump('portal', 'cast portal bob', 'enter portal')])));
    walker.start();
    expect(sent).toEqual(['cast portal bob', 'enter portal']);
  });

  it('gives up on a shortcut that moved nobody, and tells the route to leave it out', () => {
    publish(onRoute(0, summary([jump('cast gate bob')])));
    walker.start();
    jest.advanceTimersByTime(SHORTCUT_TIMEOUT_MS - 1);
    expect(walker.get().walking).toBe(true);
    jest.advanceTimersByTime(1);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe(
      'Walk stopped: "cast gate bob" did not take you anywhere. The route leaves it out for this destination.',
    );
    expect(failedCasts).toEqual(['cast gate bob']);
    expect(sent).toEqual(['cast gate bob']);
  });

  it.each([
    ['the cast', 'cast gate bob\nquit', undefined],
    ['the line after it', 'cast portal bob', 'enter portal\r\nquit'],
  ])('sends nothing when %s holds a line break', (_name, command, then) => {
    publish(onRoute(0, summary([jump(command, then)])));
    walker.start();
    expect(sent).toEqual([]);
    expect(walker.get().notice).toBe('Walk stopped: the shortcut cannot be sent as one line.');
  });

  it('sends no second line once the first has ended the walk', () => {
    release();
    walker = make({
      send: (command) => {
        sent.push(command);
        walker.stop();
      },
    });
    release = walker.bind();
    publish(onRoute(0, summary([jump('cast portal bob', 'enter portal')])));
    walker.start();
    expect(sent).toEqual(['cast portal bob']);
  });
});

describe('a typed exit', () => {
  // a n b, then "enter tempest" (no compass direction), then s
  const typedSteps = [step('a', 'b', 'n'), step('b', 'c', 'enter tempest', { dir: null }), step('c', 'd', 's')];

  it('sends the typed command as the step, waits while the room is still the one it left, and walks on once another is placed (MAPID-12)', () => {
    publish(onRoute(1, summary(typedSteps)));
    walker.start();
    expect(sent).toEqual(['enter tempest']);
    // the game prints the room it stands in again before the arrival: the same room placed again does not end the wait
    arriveAt(1);
    jest.advanceTimersByTime(SETTLE_MS * 4);
    expect(sent).toEqual(['enter tempest']);
    expect(walker.get().walking).toBe(true);
    arriveAt(2);
    settle();
    expect(sent).toEqual(['enter tempest', 's']);
  });

  it('does not answer a refusal of a typed command by opening it (only a compass exit has a door to open)', () => {
    publish(onRoute(1, summary(typedSteps)));
    walker.start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'enter tempest', reasonLine: 'The gate is closed.' });
    expect(sent).toEqual(['enter tempest']);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Walk stopped: the move failed. The gate is closed.');
  });
});

describe('when Walk may not start', () => {
  const refused = (why: string): void => {
    expect(walker.get().blocked).toBe(why);
    expect(walker.start()).toBe(false);
    expect(sent).toEqual([]);
    expect(walker.get().walking).toBe(false);
  };

  it('refuses a route from a guessed room', () => {
    publish({ phase: 'tentative', destination: GOAL, route: summary(), candidates: 2, ignored: [] });
    refused('Say which room you are in first (I am here).');
  });

  it('refuses with no route, and with a route that has no step left', () => {
    publish({ phase: 'idle' });
    refused('There is no route to walk.');
    publish(onRoute(3));
    refused('There is no route to walk.');
  });

  it('refuses until a character is in the game', () => {
    changeSession('awaiting-login');
    refused('Connect and enter the game to walk.');
    changeSession('live');
    expect(walker.get().blocked).toBeNull();
  });

  it('refuses during a fight, one already known when the window opens included', () => {
    fight(true);
    refused('You are fighting.');
    fight(false);
    expect(walker.get().blocked).toBeNull();

    release();
    setCharData({ vitals: {} as never, ancillary: { isFighting: true } as never });
    walker = make();
    release = walker.bind();
    refused('You are fighting.');
    changeSession('down');
    expect(walker.get().blocked).toBe('Connect and enter the game to walk.');
    changeSession('live');
    expect(walker.get().blocked).toBeNull();
  });

  it('refuses a script starting it while the emergency stop is held, but not the player', () => {
    walker.start();
    engageEmergencyStop();
    expect(runAsScript(() => walker.start())).toBe(false);
    expect(sent).toEqual(['n']);
    expect(walker.start()).toBe(true);
    expect(sent).toEqual(['n', 'n']);
  });
});

describe('stopping', () => {
  const nothingMoreIsSent = (): void => {
    const before = [...sent];
    arriveAt(1);
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n', reasonLine: 'You are too exhausted.' });
    fight(false);
    changeSession('live');
    jest.advanceTimersByTime(STEP_TIMEOUT_MS * 2);
    expect(sent).toEqual(before);
    expect(jest.getTimerCount()).toBe(0);
  };

  it('ends at once on Stop, and a late arrival sends nothing', () => {
    walker.start();
    walker.stop();
    expect(walker.get()).toEqual({ walking: false, blocked: null, notice: 'Walk stopped.' });
    expect(echoed).toEqual(['Walk stopped.']);
    nothingMoreIsSent();
    walker.stop();
    expect(echoed).toEqual(['Walk stopped.']);
  });

  it('is ended by the emergency stop, which names it, and does so only while walking', () => {
    expect(engageEmergencyStop()).toEqual([]);
    walker.start();
    arriveAt(1); // between the arrival and the next move
    expect(engageEmergencyStop()).toEqual(['route walk']);
    expect(walker.get().walking).toBe(false);
    expect(echoed).toEqual([]);
    nothingMoreIsSent();
    expect(engageEmergencyStop()).toEqual([]);
  });

  it('pauses with a line when a move is never placed, without sending it again', () => {
    walker.start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS - 1);
    expect(walker.get().walking).toBe(true);
    jest.advanceTimersByTime(1);
    expect(walker.get().notice).toBe('Walk stopped: the move was not confirmed. Type look, then press Walk.');
    expect(sent).toEqual(['n']);
    nothingMoreIsSent();
  });

  it('keeps walking when the arrival is late but inside the allowance', () => {
    walker.start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS - 1);
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n', 'e']);
  });

  it('stops when the game says our move failed, and ignores a failure of another move', () => {
    walker.start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'w', reasonLine: 'Alas, you cannot go that way.' });
    expect(walker.get().walking).toBe(true);
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n', reasonLine: 'Alas, you cannot go that way.' });
    expect(walker.get().notice).toBe('Walk stopped: the move failed. Alas, you cannot go that way.');
    nothingMoreIsSent();
  });

  it('gives a reason-less failure a plain line, and ignores a failure while settling', () => {
    walker.start();
    arriveAt(1);
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n' });
    expect(walker.get().walking).toBe(true);
    settle();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'e' });
    expect(walker.get().notice).toBe('Walk stopped: the move failed.');
  });

  it('takes its own move back from the connection once, and stops for any other move', () => {
    walker.start();
    DispatchEvent('shatteredarchive:command-sent', { text: 'n\r\n' });
    DispatchEvent('shatteredarchive:command-sent', { text: 'say hello' });
    DispatchEvent('shatteredarchive:command-sent', {});
    expect(walker.get().walking).toBe(true);
    // the same word again is the player's own move
    DispatchEvent('shatteredarchive:command-sent', { text: 'n' });
    expect(walker.get().notice).toBe('Walk stopped: another move was sent.');
    nothingMoreIsSent();
  });

  it('stops for a move the player types while it is settling', () => {
    walker.start();
    arriveAt(1);
    DispatchEvent('shatteredarchive:command-sent', { text: 'd' });
    settle();
    expect(sent).toEqual(['n']);
    expect(walker.get().walking).toBe(false);
  });

  it('stops for a fight whichever comes first, the arrival or the fight data', () => {
    walker.start();
    arriveAt(1);
    fight(true);
    settle();
    expect(sent).toEqual(['n']);
    expect(walker.get().notice).toBe('Walk stopped: a fight started.');

    release();
    sent = [];
    resetCharData();
    state = onRoute(0);
    walker = make();
    release = walker.bind();
    walker.start();
    fight(true);
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n']);
  });

  it('ends when the connection drops, and nothing fires after it', () => {
    walker.start();
    changeSession('down');
    expect(walker.get().notice).toBe('Walk stopped: the connection was lost.');
    nothingMoreIsSent();
  });

  it('checks the connection and the fight again before every move', () => {
    walker.start();
    arriveAt(1);
    session = 'awaiting-login'; // no announcement reached us
    settle();
    expect(sent).toEqual(['n']);
    expect(walker.get().notice).toBe('Walk stopped: the connection is not in the game.');
  });

  it('ends when the destination changes, and not when the same one is only announced', () => {
    walker.start();
    destination.set(GOAL);
    expect(walker.get().walking).toBe(true);
    destination.set({ roomIds: ['z'], label: 'The Bank', source: 'map' });
    expect(walker.get().notice).toBe('Walk stopped: the destination changed.');
    nothingMoreIsSent();
  });

  it('keeps walking when only the label of the destination changes (the quest guide adds the hint to it), and still ends for other rooms', () => {
    destination.set({ roomIds: ['d'], label: 'The Old Inn (Town)', source: 'quest', areaId: 'town' });
    walker.start();
    destination.set({
      roomIds: ['d'],
      label: 'The Old Inn (Town) - pq question beggar',
      source: 'quest',
      areaId: 'town',
    });
    expect(walker.get().walking).toBe(true);
    expect(walker.get().notice).toBeNull();
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n', 'e']); // the walk went on to the route's next move
    // the same label but another room, another kind of destination or another area is a change
    destination.set({ roomIds: ['e'], label: 'The Old Inn (Town) - pq question beggar', source: 'quest', areaId: 'town' });
    expect(walker.get().notice).toBe('Walk stopped: the destination changed.');
  });

  it.each<[string, Destination]>([
    ['another kind', { roomIds: ['d'], label: 'The Old Inn', source: 'map', areaId: 'town' }],
    ['another area', { roomIds: ['d'], label: 'The Old Inn', source: 'quest', areaId: 'castle' }],
    ['more rooms', { roomIds: ['d', 'e'], label: 'The Old Inn', source: 'quest', areaId: 'town' }],
  ])('ends when the destination differs in %s, whatever the label', (_what, other) => {
    destination.set({ roomIds: ['d'], label: 'The Old Inn', source: 'quest', areaId: 'town' });
    walker.start();
    destination.set(other);
    expect(walker.get().notice).toBe('Walk stopped: the destination changed.');
  });

  it('ends when the route is cleared', () => {
    walker.start();
    destination.clear();
    publish({ phase: 'idle' });
    expect(walker.get().notice).toBe('Walk stopped: the route was cleared.');
  });

  it.each<[RouteState, string]>([
    [{ phase: 'arrived', destination: GOAL, sure: false }, 'the map cannot tell whether this room is the destination.'],
    [
      { phase: 'tentative', destination: GOAL, route: summary(), candidates: 2, ignored: [] },
      'the map is not sure which room you are in.',
    ],
    [
      {
        phase: 'no-route',
        destination: GOAL,
        blockedBy: null,
        blockedByMany: [],
        nothingHelps: true,
        via: [],
        approaches: [],
        moreApproaches: 0,
        gateRules: {},
        skips: SKIPS,
        ignored: [],
      },
      'there is no route from here.',
    ],
    [{ phase: 'limit', destination: GOAL, expanded: 9 }, 'the destination is too far to search.'],
    [{ phase: 'error', destination: GOAL, error: null }, 'the map could not be read.'],
    [
      { phase: 'unavailable', destination: GOAL, reason: 'unmapped', message: 'This room is not on the map.' },
      'This room is not on the map.',
    ],
  ])('ends with a line when the route becomes %o', (next, why) => {
    walker.start();
    publish(next);
    expect(walker.get().notice).toBe(`Walk stopped: ${why}`);
    nothingMoreIsSent();
  });

  it('ends when another map world is shown, and ignores that when not walking', () => {
    worldListeners.forEach((listener) => listener());
    expect(echoed).toEqual([]);
    walker.start();
    worldListeners.forEach((listener) => listener());
    expect(walker.get().notice).toBe('Walk stopped: another map world is shown.');
  });
});

describe('binding', () => {
  it('ends a walk only when the last window lets go, and then watches nothing', () => {
    const second = walker.bind();
    walker.start();
    second();
    second();
    expect(walker.get().walking).toBe(true);
    release();
    expect(walker.get().notice).toBe('Walk stopped: the route window was closed.');
    expect(routeListeners.size).toBe(0);
    expect(sessionListeners.size).toBe(0);
    expect(worldListeners.size).toBe(0);
    expect(routeBinds).toBe(0);
  });

  it('tells its listeners only when something it shows changes, until they leave', () => {
    const seen = jest.fn();
    const leave = walker.subscribe(seen);
    publish(onRoute(0));
    expect(seen).not.toHaveBeenCalled();
    publish({ phase: 'idle' });
    expect(seen).toHaveBeenCalledTimes(1);
    leave();
    publish(onRoute(0));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('leaves other listeners of the same events in place (their own keys)', () => {
    const before = jest.fn();
    const offBefore = ListenEvent('shatteredarchive:command-sent', before);
    walker.start();
    const after = jest.fn();
    const offAfter = ListenEvent('shatteredarchive:movement-failed', after);
    DispatchEvent('shatteredarchive:command-sent', { text: 'n' });
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'w' });
    walker.stop();
    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
    offBefore();
    offAfter();
  });

  it('works without a world to watch', () => {
    release();
    walker = make({ watchWorld: undefined });
    release = walker.bind();
    walker.start();
    expect(sent).toEqual(['n']);
  });
});

describe('what the page gives it', () => {
  it('sends moves on the programmatic send event, writes its line to the terminal and follows the session gate', () => {
    release();
    const commands: string[] = [];
    const lines: string[] = [];
    const offSend = ListenEvent<{ cmd: string }>('shatteredarchive:send-command', (p) => commands.push(p.cmd), {
      key: 'test::send',
    });
    const offWrite = ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => lines.push(p.rawText), {
      key: 'test::write',
    });
    const real = createRouteWalker({ world: 'page', route, destination });
    release = real.bind();
    // no connection yet in this page: the real session gate keeps Walk off
    expect(real.get().blocked).toBe('Connect and enter the game to walk.');
    expect(real.start()).toBe(false);

    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    expect(real.get().blocked).toBeNull();
    real.start();
    expect(commands).toEqual(['n']);
    DispatchEvent('game:remote-server:close', {});
    expect(lines.join('')).toContain('Walk stopped: the connection was lost.');
    expect(lines.join('')).toContain('[route]');

    stopGate();
    offSend();
    offWrite();
  });
});

describe('while the game is busy with casts sent before the move (E21, E22)', () => {
  /** A walker that reads the lag the game still has queued, from a number the test moves. */
  let lag: number;
  let blocked: [string, string][];
  function laggedWalker(): void {
    release();
    lag = 0;
    blocked = [];
    walker = make({
      lagMs: () => lag,
      route: { ...route, blockExit: (room: string, dir: string) => void blocked.push([room, dir]) },
    });
    release = walker.bind();
  }

  it('keeps walking when the arrival comes after the usual time but inside the queued lag', () => {
    laggedWalker();
    lag = 12_000;
    walker.start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS + 4_000);
    expect(walker.get().walking).toBe(true);
    arriveAt(1);
    settle();
    expect(sent).toEqual(['n', 'e']);
  });

  it('ends the walk at the usual time plus the lag, and not later', () => {
    laggedWalker();
    lag = 12_000;
    walker.start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS + 12_000 - 1);
    expect(walker.get().walking).toBe(true);
    jest.advanceTimersByTime(1);
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Walk stopped: the move was not confirmed. Type look, then press Walk.');
    expect(sent).toEqual(['n']);
  });

  it('reads the lag when the move is sent: lag that arrives later does not stretch the wait', () => {
    laggedWalker();
    walker.start();
    lag = 12_000; // casts sent after the move are queued behind it
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(walker.get().walking).toBe(false);
  });

  it('is not delayed by lag when the game refuses the move: the walk ends at once', () => {
    laggedWalker();
    lag = 12_000;
    walker.start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n', reasonLine: 'You are too tired.' });
    expect(walker.get().walking).toBe(false);
    expect(walker.get().notice).toBe('Walk stopped: the move failed. You are too tired.');
  });

  it('searches again at once when the game says there is no exit that way, whatever the lag', () => {
    laggedWalker();
    lag = 12_000;
    walker.start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n', reasonLine: 'Alas, you cannot go that way.' });
    expect(blocked).toEqual([['a', 'n']]);
    expect(walker.get().walking).toBe(true);
  });

  it('gives the retry after opening a shut way the same extra time', () => {
    laggedWalker();
    lag = 10_000;
    walker.start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'n', reasonLine: 'The gate is closed.' });
    expect(sent).toEqual(['n', 'open n', 'n']);
    jest.advanceTimersByTime(STEP_TIMEOUT_MS + 10_000 - 1);
    expect(walker.get().walking).toBe(true);
    jest.advanceTimersByTime(1);
    expect(walker.get().walking).toBe(false);
  });

  it('gives a shortcut the same extra time before it is called a failure and left out', () => {
    laggedWalker();
    lag = 9_000;
    publish(
      onRoute(
        0,
        summary([step('a', 'c', 'cast gate bob', { dir: null, shortcut: { spell: 'gate', label: 'gate', command: 'cast gate bob' } })]),
      ),
    );
    walker.start();
    jest.advanceTimersByTime(SHORTCUT_TIMEOUT_MS + 9_000 - 1);
    expect(walker.get().walking).toBe(true);
    expect(failedCasts).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(walker.get().walking).toBe(false);
    expect(failedCasts).toEqual(['cast gate bob']);
  });

  it.each([
    ['nothing queued', 0],
    ['a lag that is not a number', Number.NaN],
    ['a negative lag', -5_000],
  ])('keeps the usual times for %s', (_why, value) => {
    laggedWalker();
    lag = value;
    walker.start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS - 1);
    expect(walker.get().walking).toBe(true);
    jest.advanceTimersByTime(1);
    expect(walker.get().walking).toBe(false);
  });
});

describe('walking through a portal', () => {
  const portal = step('a', 'b', 'enter mirror', { dir: null });
  const through = () => summary([portal, step('b', 'c', 'e')]);
  let failed: [string, string][];
  const start = (found: RouteSummary = through()): void => {
    failed = [];
    state = onRoute(0, found);
    walker = make({ route: { ...route, portalFailed: (from: string, command: string) => void failed.push([from, command]) } });
    release = walker.bind();
    expect(walker.start()).toBe(true);
    expect(sent).toEqual(['enter mirror']);
  };
  afterEach(() => release());

  it('ends the walk naming the command and leaves the portal out when nothing moves, sending it once', () => {
    start();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(walker.get()).toMatchObject({ walking: false, notice: 'Walk stopped: "enter mirror" did not take you anywhere. The route leaves it out for this destination.' });
    expect(failed).toEqual([['a', 'enter mirror']]);
    jest.advanceTimersByTime(STEP_TIMEOUT_MS);
    expect(sent).toEqual(['enter mirror']);
  });

  it('leaves the portal out when the game refuses the command', () => {
    start();
    DispatchEvent('shatteredarchive:movement-failed', { cmd: 'enter mirror', reasonLine: 'You cannot enter that.' });
    expect(walker.get().walking).toBe(false);
    expect(failed).toEqual([['a', 'enter mirror']]);
  });

  it('says when it led elsewhere and goes on by the new route', () => {
    start();
    publish(onRoute(0, summary([step('x', 'c', 'w')])));
    expect(echoed).toEqual(['"enter mirror" did not lead where the map says. Going on from here.']);
    settle();
    expect(sent).toEqual(['enter mirror', 'w']);
  });

  it('says nothing when it landed where the map said', () => {
    start();
    arriveAt(1);
    settle();
    expect(echoed).toEqual([]);
    expect(sent).toEqual(['enter mirror', 'e']);
    expect(failed).toEqual([]);
  });

  it.each([
    ['the player stops', () => walker.stop()],
    ['the connection drops', () => changeSession('down')],
  ])('sends and re-plans nothing once %s', (_name, stop) => {
    start();
    stop();
    jest.advanceTimersByTime(STEP_TIMEOUT_MS * 2);
    expect(sent).toEqual(['enter mirror']);
    expect(failed).toEqual([]);
  });
});
