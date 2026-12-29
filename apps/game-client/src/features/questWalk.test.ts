// The bridge that lets the quest bot start the route walk, and read how it went.
import { createQuestWalk, questWalk, setQuestWalkProvider, type QuestWalkDeps } from './questWalk';
import type { WorldMapView } from './worldmap/position/positionService';
import type { Destination } from './worldmap/route/destination';
import type { RouteState } from './worldmap/route/routeService';

const GOAL: Destination = { roomIds: ['r1'], label: 'Quest spot', source: 'quest' };

/** A walker that records what the bridge asks of it: how many binds are held, and whether it is walking. */
function fakeWalker(allow = true) {
  const listeners = new Set<() => void>();
  const w = {
    walking: false,
    notice: null as string | null,
    blocked: null as string | null,
    binds: 0,
    starts: 0,
    stops: 0,
    allow,
    endOnStart: false,
    announce: () => listeners.forEach((l) => l()),
    walker: {
      get: () => ({ walking: w.walking, blocked: w.blocked, notice: w.notice }),
      subscribe: (l: () => void) => {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      bind: () => {
        w.binds += 1;
        let done = false;
        return () => {
          if (!done) w.binds -= 1;
          done = true;
        };
      },
      start: () => {
        w.starts += 1;
        if (!w.allow) return false;
        w.walking = !w.endOnStart;
        if (w.endOnStart) w.notice = 'Walk stopped: the connection is not in the game.';
        return true;
      },
      stop: () => {
        w.stops += 1;
        w.walking = false;
        w.announce();
      },
    },
    listeners,
  };
  return w;
}

function make(
  options: {
    walker?: ReturnType<typeof fakeWalker>;
    dest?: Destination | null;
    guide?: boolean;
    place?: (area: string, room: string) => Promise<boolean>;
    /** The route service can be listened to, so `settled` waits for the search. */
    searchable?: boolean;
    /** The route service can be held (it is what searches): `settled` holds it instead of the walker. */
    holdable?: boolean;
    /** The destination store refuses what is set. */
    refuseDestination?: boolean;
  } = {},
) {
  const walker = options.walker ?? fakeWalker();
  let route: RouteState = { phase: 'idle' } as RouteState;
  const routeListeners = new Set<() => void>();
  const routeHolds = { held: 0 };
  let view: WorldMapView = { phase: 'idle' };
  let shown: Destination | null = options.dest === undefined ? GOAL : options.dest;
  const settled = jest.fn(() => Promise.resolve());
  const deps: QuestWalkDeps = {
    walker: walker.walker,
    route: {
      get: () => route,
      ...(options.holdable
        ? {
            bind: () => {
              routeHolds.held += 1;
              let done = false;
              return () => {
                if (!done) routeHolds.held -= 1;
                done = true;
              };
            },
          }
        : {}),
      ...(options.searchable
        ? {
            subscribe: (l: () => void) => {
              routeListeners.add(l);
              return () => void routeListeners.delete(l);
            },
          }
        : {}),
    },
    settings: { get: () => ({ guideQuests: options.guide ?? true }) as ReturnType<QuestWalkDeps['settings']['get']> },
    destination: {
      get: () => shown,
      set: (next) => {
        if (options.refuseDestination) return false;
        shown = next;
        return true;
      },
    },
    position: { get: () => view },
    settled,
    ...(options.place ? { place: options.place } : {}),
  };
  return {
    walker,
    settled,
    bridge: createQuestWalk(deps),
    setRoute: (next: RouteState) => {
      route = next;
      routeListeners.forEach((l) => l());
    },
    routeListeners,
    routeHolds,
    setView: (next: WorldMapView) => void (view = next),
    /** The route service clears the destination when a walk arrives. */
    clearDestination: () => void (shown = null),
  };
}

afterEach(() => setQuestWalkProvider(null));

describe('starting a walk', () => {
  it('starts the walker, holds its listeners while it walks and lets them go when it ends', () => {
    const { walker, bridge } = make();
    expect(bridge.start()).toBe(true);
    expect(walker.starts).toBe(1);
    expect(walker.binds).toBe(1);
    walker.walking = false;
    walker.notice = 'Arrived at Quest spot.';
    walker.announce();
    expect(walker.binds).toBe(0);
    expect(walker.listeners.size).toBe(0);
  });

  it('keeps holding them while the walker still walks when something else is announced', () => {
    const { walker, bridge } = make();
    bridge.start();
    walker.announce();
    expect(walker.binds).toBe(1);
  });

  it('does nothing when no destination is shown', () => {
    const { walker, bridge } = make({ dest: null });
    expect(bridge.start()).toBe(false);
    expect(walker.starts).toBe(0);
    expect(walker.binds).toBe(0);
  });

  it('gives back what it held when the walker may not start (a fight, a held emergency stop)', () => {
    const { walker, bridge } = make({ walker: fakeWalker(false) });
    expect(bridge.start()).toBe(false);
    expect(walker.binds).toBe(0);
  });

  it('gives back what it held when the walk ended while it started', () => {
    const walker = fakeWalker();
    walker.endOnStart = true;
    const { bridge } = make({ walker });
    expect(bridge.start()).toBe(true);
    expect(walker.binds).toBe(0);
    expect(bridge.state()).toEqual({
      walking: false,
      blocked: null,
      arrived: false,
      notice: 'Walk stopped: the connection is not in the game.',
    });
  });

  it('refuses to start again during a walk and keeps the listeners it holds', () => {
    const { walker, bridge } = make();
    bridge.start();
    expect(bridge.start()).toBe(false);
    expect(walker.starts).toBe(1);
    expect(walker.binds).toBe(1);
    expect(walker.listeners.size).toBe(1);
  });
});

describe('stopping and reading the walk', () => {
  it('stop ends the walk and lets the listeners go', () => {
    const { walker, bridge } = make();
    bridge.start();
    bridge.stop();
    expect(walker.stops).toBe(1);
    expect(walker.binds).toBe(0);
  });

  it('is arrived only when the walk is over and the route says the player is in the destination with a sure position', () => {
    const { bridge, setRoute, walker } = make();
    bridge.start();
    setRoute({ phase: 'arrived', destination: GOAL, sure: true });
    expect(bridge.state().arrived).toBe(false); // still walking
    walker.walking = false;
    expect(bridge.state().arrived).toBe(true);
    setRoute({ phase: 'arrived', destination: GOAL, sure: false });
    expect(bridge.state().arrived).toBe(false);
    setRoute({ phase: 'searching' } as RouteState);
    expect(bridge.state().arrived).toBe(false);
  });

  it("passes the walker's announcements, the guide setting and the destination through", () => {
    const { bridge, walker } = make({ guide: false });
    const heard = jest.fn();
    const stop = bridge.subscribe(heard);
    walker.announce();
    stop();
    walker.announce();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(bridge.guideOn()).toBe(false);
    expect(bridge.destination()).toBe(GOAL);
  });
});

describe('what the bot reads and asks for beside the walk', () => {
  const located = (sure: boolean, roomIds: string[]): WorldMapView =>
    ({ phase: 'done', title: 't', location: { status: 'located', sure, roomIds } }) as unknown as WorldMapView;

  it('says why a walk cannot start', () => {
    const walker = fakeWalker();
    walker.blocked = 'You are fighting.';
    expect(make({ walker }).bridge.state().blocked).toBe('You are fighting.');
  });

  it('narrows the destination shown to the rooms given, and refuses when none is shown', () => {
    const { bridge } = make();
    expect(bridge.narrow(['r2', 'r3'])).toBe(true);
    expect(bridge.destination()).toEqual({ ...GOAL, roomIds: ['r2', 'r3'] });
    expect(make({ dest: null }).bridge.narrow(['r2'])).toBe(false);
  });

  it('knows the room only when the map is sure of it', () => {
    const { bridge, setView } = make();
    expect(bridge.here()).toBeNull();
    setView(located(true, ['r9', 'r8']));
    expect(bridge.here()).toBe('r9');
    setView(located(false, ['r9']));
    expect(bridge.here()).toBeNull();
    setView({ phase: 'done', title: 't', location: { status: 'unmapped' } } as WorldMapView);
    expect(bridge.here()).toBeNull();
    setView(located(true, []));
    expect(bridge.here()).toBeNull();
  });

  it('knows the room an arrival reached in rooms that look alike, where the position is not sure', () => {
    const { bridge, setView, setRoute } = make();
    setView(located(false, ['r9', 'r8', 'r7']));
    setRoute({ phase: 'arrived', destination: GOAL, sure: true, room: 'r8' });
    expect(bridge.here()).toBe('r8');
    setRoute({ phase: 'arrived', destination: GOAL, sure: true }); // no room said
    expect(bridge.here()).toBeNull();
    setRoute({ phase: 'arrived', destination: GOAL, sure: false, room: 'r8' }); // a guess
    expect(bridge.here()).toBeNull();
    setRoute({ phase: 'idle' } as RouteState);
    expect(bridge.here()).toBeNull();
  });

  it('keeps the destination of the walk after its arrival cleared it, so a step with several rooms can be narrowed', () => {
    const many = { ...GOAL, roomIds: ['r1', 'r2', 'r3'] };
    const { bridge, clearDestination, setRoute } = make({ dest: many });
    expect(bridge.goal?.()?.roomIds).toEqual(['r1', 'r2', 'r3']);
    expect(bridge.start()).toBe(true);
    clearDestination(); // the arrival
    setRoute({ phase: 'arrived', destination: many, sure: true, room: 'r1' });
    expect(bridge.destination()).toBeNull();
    expect(bridge.goal?.()?.roomIds).toEqual(['r1', 'r2', 'r3']);
    expect(bridge.narrow(['r2', 'r3'])).toBe(true);
    expect(bridge.destination()?.roomIds).toEqual(['r2', 'r3']);
    expect(bridge.goal?.()?.roomIds).toEqual(['r2', 'r3']);
  });

  it('has no goal once the destination was taken away by someone else (the route is idle), so the walk is not carried on', () => {
    const { bridge, clearDestination, setRoute } = make();
    expect(bridge.start()).toBe(true);
    clearDestination();
    setRoute({ phase: 'idle' } as RouteState);
    expect(bridge.goal?.()).toBeNull();
    expect(bridge.narrow(['r2'])).toBe(false);
  });

  it('takes the destination a new step was arrived at at once (set in the room the player stands in) as the step\u2019s goal, and not the one of the step before', () => {
    const { bridge, clearDestination, setRoute } = make();
    expect(bridge.start()).toBe(true);
    clearDestination();
    const first = { ...GOAL, label: 'Cavern' };
    setRoute({ phase: 'arrived', destination: first, sure: true });
    expect(bridge.goal?.()).toEqual(first); // the step just walked
    bridge.newStep?.(); // the next step's line: the guide has not set its destination yet
    expect(bridge.goal?.()).toBeNull(); // nothing of this step yet, the earlier arrival is not its goal
    const second = { ...GOAL, label: 'Cavern' }; // the same place, another step: a new object
    setRoute({ phase: 'arrived', destination: second, sure: true });
    expect(bridge.goal?.()).toBe(second);
    expect(bridge.narrow(['r9'])).toBe(true);
  });

  it('says whether the route shown goes over the open sea', () => {
    const base = { phase: 'route', destination: GOAL, at: 0, ignored: [] };
    const route = (continentNames?: string[]) =>
      ({ ...base, route: { steps: [], rooms: [], continentNames } }) as unknown as RouteState;
    const { bridge, setRoute } = make();
    setRoute(route(['Icewall', 'Oceans', 'Althainia', 'Arkane']));
    expect(bridge.routeAtSea?.()).toBe(true);
    setRoute(route(['Althainia', 'Arkane']));
    expect(bridge.routeAtSea?.()).toBe(false);
    setRoute(route(undefined));
    expect(bridge.routeAtSea?.()).toBe(false);
    setRoute({ phase: 'idle' } as RouteState);
    expect(bridge.routeAtSea?.()).toBe(false);
  });

  it('keeps no spent destination when the route had not arrived anywhere as the step began', () => {
    const { bridge, clearDestination, setRoute } = make();
    clearDestination();
    setRoute({ phase: 'idle' } as RouteState);
    bridge.newStep?.();
    const next = { ...GOAL, label: 'Next' };
    setRoute({ phase: 'arrived', destination: next, sure: true });
    expect(bridge.goal?.()).toBe(next);
  });

  it('has no goal to narrow when no walk was started and none is shown', () => {
    const { bridge } = make({ dest: null });
    expect(bridge.goal?.()).toBeNull();
    expect(bridge.narrow(['r1'])).toBe(false);
  });

  it('keeps the old goal when the destination store refuses the narrowed one', () => {
    const walker = fakeWalker();
    const deps = {
      walker: walker.walker,
      route: { get: () => ({ phase: 'idle' }) as RouteState },
      settings: { get: () => ({ guideQuests: true }) as ReturnType<QuestWalkDeps['settings']['get']> },
      destination: { get: () => GOAL, set: () => false },
      position: { get: () => ({ phase: 'idle' }) as WorldMapView },
      settled: () => Promise.resolve(),
    } as QuestWalkDeps;
    const bridge = createQuestWalk(deps);
    expect(bridge.narrow(['r5'])).toBe(false);
    expect(bridge.goal?.()).toEqual(GOAL);
  });

  it('waits for the guide through settled', async () => {
    const { bridge, settled } = make();
    await bridge.settled();
    expect(settled).toHaveBeenCalledTimes(1);
  });
});

describe('settled waits for the route to the destination (the walk would otherwise find no route)', () => {
  const found = (destination: Destination = GOAL): RouteState =>
    ({ phase: 'route', destination }) as unknown as RouteState;

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it('holds the route service and resolves only when the route for this destination is found', async () => {
    const { bridge, walker, setRoute } = make({ searchable: true });
    setRoute({ phase: 'searching', destination: GOAL } as RouteState);
    let done = false;
    void bridge.settled().then(() => (done = true));
    await flush();
    expect(walker.binds).toBe(1);
    expect(done).toBe(false);
    setRoute(found());
    await flush();
    expect(done).toBe(true);
  });

  it('does not take the route of an earlier destination for this one', async () => {
    const { bridge, setRoute } = make({ searchable: true });
    setRoute(found({ roomIds: ['elsewhere'], label: 'Old place', source: 'quest' }));
    let done = false;
    void bridge.settled().then(() => (done = true));
    await flush();
    expect(done).toBe(false);
    setRoute(found());
    await flush();
    expect(done).toBe(true);
  });

  it('is done at once when the route is already found, and when a no-route answer names this destination', async () => {
    const { bridge, setRoute } = make({ searchable: true });
    setRoute(found());
    await bridge.settled();
    setRoute({ phase: 'no-route', destination: GOAL } as unknown as RouteState);
    await bridge.settled();
  });

  it('waits through an idle service that has not begun, and is done when it says why it will not', async () => {
    const { bridge, setRoute } = make({ searchable: true });
    let done = false;
    void bridge.settled().then(() => (done = true));
    await flush();
    expect(done).toBe(false);
    setRoute({ phase: 'idle', notice: 'Not on the map.' });
    await flush();
    expect(done).toBe(true);
  });

  it('gives up waiting after twenty seconds, so the walker can say what is wrong', async () => {
    const { bridge, setRoute, routeListeners } = make({ searchable: true });
    setRoute({ phase: 'searching', destination: GOAL } as RouteState);
    let done = false;
    void bridge.settled().then(() => (done = true));
    await flush();
    jest.advanceTimersByTime(20_000);
    await flush();
    expect(done).toBe(true);
    expect(routeListeners.size).toBe(0);
  });

  it('keeps its hold until the walk takes its own, then lets the early one go', async () => {
    const { bridge, walker, setRoute } = make({ searchable: true });
    setRoute(found());
    await bridge.settled();
    expect(walker.binds).toBe(1);
    expect(bridge.start()).toBe(true);
    expect(walker.binds).toBe(1); // the walk's own hold only
  });

  it('lets the hold go when no walk follows (a stop, or two minutes)', async () => {
    const stopped = make({ searchable: true });
    stopped.setRoute(found());
    await stopped.bridge.settled();
    stopped.bridge.stop();
    expect(stopped.walker.binds).toBe(0);

    const idle = make({ searchable: true });
    idle.setRoute(found());
    await idle.bridge.settled();
    expect(idle.walker.binds).toBe(1);
    jest.advanceTimersByTime(120_000);
    expect(idle.walker.binds).toBe(0);
  });

  it('holds the route service itself when it can be held (the walker only reads what the service finds)', async () => {
    const { bridge, walker, setRoute, routeHolds } = make({ searchable: true, holdable: true });
    setRoute(found());
    await bridge.settled();
    expect(routeHolds.held).toBe(1);
    expect(walker.binds).toBe(0);
    bridge.stop();
    expect(routeHolds.held).toBe(0);
  });

  it('takes no hold and waits for nothing when no destination is shown', async () => {
    const { bridge } = make({ searchable: true, dest: null });
    await bridge.settled();
  });
});

describe('walking to a room by its title (goToPlace)', () => {
  it('asks the guide for the room and answers what it found', async () => {
    const place = jest.fn(() => Promise.resolve(true));
    const { bridge } = make({ place });
    await expect(bridge.goToPlace('jovar', 'Kitchen')).resolves.toBe(true);
    expect(place).toHaveBeenCalledWith('jovar', 'Kitchen');
  });

  it('answers false when the guide has no such room', async () => {
    const { bridge } = make({ place: () => Promise.resolve(false) });
    await expect(bridge.goToPlace('jovar', 'Attic')).resolves.toBe(false);
  });

  it('answers false when no guide was given', async () => {
    const { bridge } = make();
    await expect(bridge.goToPlace('jovar', 'Kitchen')).resolves.toBe(false);
  });
});

describe('walking to a room by its id (goToRoom)', () => {
  it('makes the room the destination and answers true, without starting a walk', async () => {
    const { bridge, walker } = make({ dest: null });
    await expect(bridge.goToRoom?.(['r1', 'r2'], 'Common room')).resolves.toBe(true);
    expect(bridge.destination()).toEqual({ roomIds: ['r1', 'r2'], label: 'Common room', source: 'map' });
    expect(walker.starts).toBe(0);
  });

  it('answers false and leaves the destination alone when the store refuses it', async () => {
    const { bridge } = make({ refuseDestination: true });
    await expect(bridge.goToRoom?.(['r1'], 'Common room')).resolves.toBe(false);
    expect(bridge.destination()).toEqual(GOAL);
  });
});

describe('how long the route shown is (routeLength)', () => {
  it('counts the moves of a route, and gives null while there is none', () => {
    const { bridge, setRoute } = make();
    expect(bridge.routeLength?.()).toBeNull();
    setRoute({ phase: 'searching' } as RouteState);
    expect(bridge.routeLength?.()).toBeNull();
    setRoute({ phase: 'route', route: { steps: [{}, {}, {}] } } as unknown as RouteState);
    expect(bridge.routeLength?.()).toBe(3);
    setRoute({ phase: 'route', route: { steps: [] } } as unknown as RouteState);
    expect(bridge.routeLength?.()).toBe(0);
  });
});

describe('the registered provider', () => {
  it('gives none until the route registers one, or after it is removed', () => {
    expect(questWalk()).toBeNull();
    const { bridge } = make();
    setQuestWalkProvider(() => bridge);
    expect(questWalk()).toBe(bridge);
    setQuestWalkProvider(null);
    expect(questWalk()).toBeNull();
  });
});

describe('walking to the task master (goToTaskMaster)', () => {
  it('shows the way to the home room as the quest master destination', async () => {
    const { bridge } = make();
    const shown: Destination = { roomIds: ['m1'], label: 'Quest master', source: 'quest-master' };
    const withMaster = createMaster('m1');
    await expect(withMaster.goToTaskMaster!()).resolves.toBe(true);
    expect(withMaster.destination()).toEqual(shown);
    await expect(bridge.goToTaskMaster!()).resolves.toBe(false); // no lookup is wired
  });

  it('shows nothing when the room is not known', async () => {
    const bridge = createMaster(null);
    const before = bridge.destination();
    await expect(bridge.goToTaskMaster!()).resolves.toBe(false);
    expect(bridge.destination()).toEqual(before);
  });
});

/** A bridge whose task master lookup answers `room`. */
function createMaster(room: string | null) {
  let shown: Destination | null = null;
  return createQuestWalk({
    walker: fakeWalker().walker,
    route: { get: () => ({ phase: 'idle' }) as RouteState },
    settings: { get: () => ({ guideQuests: true }) as ReturnType<QuestWalkDeps['settings']['get']> },
    destination: {
      get: () => shown,
      set: (next) => {
        shown = next;
        return true;
      },
    },
    position: { get: () => ({ phase: 'idle' }) as unknown as WorldMapView },
    settled: () => Promise.resolve(),
    taskMaster: async () => room,
  });
}
