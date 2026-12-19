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

function make(options: { walker?: ReturnType<typeof fakeWalker>; dest?: Destination | null; guide?: boolean } = {}) {
  const walker = options.walker ?? fakeWalker();
  let route: RouteState = { phase: 'idle' } as RouteState;
  let view: WorldMapView = { phase: 'idle' };
  let shown: Destination | null = options.dest === undefined ? GOAL : options.dest;
  const settled = jest.fn(() => Promise.resolve());
  const deps: QuestWalkDeps = {
    walker: walker.walker,
    route: { get: () => route },
    settings: { get: () => ({ guideQuests: options.guide ?? true }) as ReturnType<QuestWalkDeps['settings']['get']> },
    destination: {
      get: () => shown,
      set: (next) => {
        shown = next;
        return true;
      },
    },
    position: { get: () => view },
    settled,
  };
  return {
    walker,
    settled,
    bridge: createQuestWalk(deps),
    setRoute: (next: RouteState) => void (route = next),
    setView: (next: WorldMapView) => void (view = next),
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

  it('waits for the guide through settled', async () => {
    const { bridge, settled } = make();
    await bridge.settled();
    expect(settled).toHaveBeenCalledTimes(1);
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
