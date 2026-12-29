// apps/game-client/src/features/questWalk.ts
//
// The one place the quest bot (a plugin) can ask the route feature to walk to the destination now shown. The route registers a provider when the app starts;
// nothing here sends anything by itself: the walk starts only when the bot calls start(), which the bot does only after the player typed `pq start`
// (RUNLOOP-14), and the walker still asks `mayStartAutomation()` and ends on an emergency stop, a fight, a lost connection or another move.
// The counterpart of questMasterPath.ts, which goes the other way (the plugin registers, the route reads).

import type { Destination, DestinationStore } from './worldmap/route/destination';
import type { PositionService } from './worldmap/position/positionService';
import type { RouteService } from './worldmap/route/routeService';
import type { RouteSettingsStore } from './worldmap/route/routeSettings';
import type { RouteWalker } from './worldmap/route/routeWalker';

export interface QuestWalkState {
  walking: boolean;
  /** Why a walk cannot start now (no sure position, not in the game, a fight, no route), or null. */
  blocked: string | null;
  /** The last walk ended in the destination's room and the position is sure. Only meaningful once `walking` is false. */
  arrived: boolean;
  /** How the last walk ended, or null (the route walker's own line). */
  notice: string | null;
}

export interface QuestWalk {
  /** Starts the walk to the destination shown. False when none is shown or the walker may not start (no sure position, fighting, emergency stop held ...). */
  start(): boolean;
  stop(): void;
  state(): QuestWalkState;
  subscribe(listener: () => void): () => void;
  /** "Guide me for quests" is on: the guide is what turns a quest step into a destination. */
  guideOn(): boolean;
  destination(): Destination | null;
  /** Replaces the destination shown (the quest bot narrows a step's rooms to the ones it has not visited). False when it was refused. */
  narrow(roomIds: readonly string[]): boolean;
  /** The room the player is in when the map is sure of it (or the walk's arrival says which of several look-alike rooms it reached), else null. */
  here(): string | null;
  /** The destination shown, or the one the last walk went to when its arrival cleared it (a step with several rooms is narrowed after the arrival). Absent: `destination()`. */
  goal?(): Destination | null;
  /** A new quest step begins: the destination the route has arrived at so far belongs to the steps before it, so it is not this step's goal. */
  newStep?(): void;
  /** Resolves when the quest guide has finished reading the lines it was given (a step line sets its destination asynchronously) AND the route to that destination has been searched (the route service only searches while held, and a search takes a moment). */
  settled(): Promise<void>;
  /** Shows the way to a room of an area by its title (the room with the cabinet); true when that room is now the destination and its route has been searched. Starts no walk. */
  goToPlace(area: string, room: string): Promise<boolean>;
  /** Shows the way to a room by its id (the room the player started in); true when it is now the destination and its route has been searched. Starts no walk. Absent: it cannot. */
  goToRoom?(roomIds: readonly string[], label: string): Promise<boolean>;
  /**
   * Shows the way to the home's own task master (the room the quest bot's walk from the recall room leads to); true when it is now the destination
   * and its route has been searched. False when that room is not known. Starts no walk. Absent: it cannot.
   */
  goToTaskMaster?(): Promise<boolean>;
  /** How many moves the route now shown takes from where the player stands, or null when no route is shown (not searched, none found, or the player is not placed). Absent: unknown. */
  routeLength?(): number | null;
  /** The route now shown goes over the open sea (a continent named for it): a character on foot cannot walk it. False when none is shown or it does not. Absent: unknown. */
  routeAtSea?(): boolean;
}

export interface QuestWalkDeps {
  walker: Pick<RouteWalker, 'get' | 'subscribe' | 'bind' | 'start' | 'stop'>;
  /** `subscribe` is what lets `settled` wait for the way to be found; without it `settled` waits for the guide alone. */
  route: Pick<RouteService, 'get'> & Partial<Pick<RouteService, 'subscribe' | 'bind'>>;
  settings: Pick<RouteSettingsStore, 'get'>;
  destination: Pick<DestinationStore, 'get' | 'set'>;
  position: Pick<PositionService, 'get'>;
  settled: () => Promise<void>;
  /** The guide's lookup of a room by area and title; without it `goToPlace` is always false. */
  place?: (area: string, room: string) => Promise<boolean>;
  /** The home's task master room, or null when not known; without it `goToTaskMaster` is always false. */
  taskMaster?: () => Promise<string | null>;
}

/** The longest `settled` waits for a route search, and the longest the hold it takes is kept when no walk follows. */
const ROUTE_WAIT_MS = 20_000;
const HOLD_MS = 120_000;

/** The map holds the open sea as a continent of its own (the Oceans): a route through it is a voyage, not a walk. */
const SEA_CONTINENT = /^oceans?$/i;

const sameGoal = (a: Destination, b: Destination): boolean =>
  a.source === b.source &&
  a.label === b.label &&
  a.continentId === b.continentId &&
  a.areaId === b.areaId &&
  a.roomIds.length === b.roomIds.length &&
  a.roomIds.every((id, i) => id === b.roomIds[i]);

export function createQuestWalk(deps: QuestWalkDeps): QuestWalk {
  /** The destination of the walk last started (an arrival at it clears the one shown). */
  let walked: Destination | null = null;
  /** The destination the route had arrived at when the step began that is now over (by identity: two steps can name the same place). */
  let spent: Destination | null = null;

  /**
   * The destination the route arrived at, which the arrival cleared: the one the last walk went to, or one set for a new step in the room the
   * player already stood in (the route arrives at once and clears it, the pilgrim of the Ice Crystal Cavern, 2026-12-26). Null when it was taken
   * away by anyone else (the route is then idle), or when it is the arrival of an earlier step.
   */
  function arrivedGoal(): Destination | null {
    const route = deps.route.get();
    if (route.phase !== 'arrived' || route.destination === spent) return null;
    return walked !== null && sameGoal(route.destination, walked) ? walked : route.destination;
  }
  /** The route service searches only while something holds it: `settled` holds it until the walk starts and takes its own hold. */
  let early: (() => void) | null = null;
  let earlyTimer: ReturnType<typeof setTimeout> | null = null;

  function dropEarly(): void {
    if (earlyTimer !== null) clearTimeout(earlyTimer);
    earlyTimer = null;
    early?.();
    early = null;
  }

  /** Holds the route service and waits for the search of the destination now shown (the walker refuses to start before it is done). */
  async function holdAndFind(): Promise<void> {
    if (deps.route.subscribe === undefined) return;
    dropEarly();
    // the route service is what searches (the walker only reads it), so it is the route service that is held
    early = deps.route.bind ? deps.route.bind() : deps.walker.bind();
    earlyTimer = setTimeout(dropEarly, HOLD_MS);
    await whenFound();
  }

  /** The route shown is the one for the destination now set, and no search is running. */
  function found(): boolean {
    const goal = deps.destination.get();
    if (goal === null) return true;
    const shown = deps.route.get();
    if (shown.phase === 'searching') return false;
    if (shown.phase === 'idle') return shown.notice !== undefined;
    return sameGoal(shown.destination, goal);
  }

  function whenFound(): Promise<void> {
    const subscribe = deps.route.subscribe;
    if (subscribe === undefined || found()) return Promise.resolve();
    return new Promise((resolve) => {
      let stop: (() => void) | null = null;
      const done = (): void => {
        clearTimeout(timer);
        stop?.();
        resolve();
      };
      const timer = setTimeout(done, ROUTE_WAIT_MS);
      stop = subscribe(() => {
        if (found()) done();
      });
    });
  }

  /** Holds the walker's listeners (fight, connection, world) for as long as a walk the bot started runs. */
  let release: (() => void) | null = null;
  let unwatch: (() => void) | null = null;

  function letGo(): void {
    unwatch?.();
    release?.();
    unwatch = null;
    release = null;
  }

  return {
    start() {
      // a walk already running keeps its hold: starting again is refused by the walker too
      if (deps.destination.get() === null || deps.walker.get().walking) return false;
      letGo();
      walked = deps.destination.get();
      release = deps.walker.bind();
      dropEarly(); // the walk holds the route service itself now
      if (!deps.walker.start()) {
        letGo();
        return false;
      }
      unwatch = deps.walker.subscribe(() => {
        if (!deps.walker.get().walking) letGo();
      });
      // a walk that ended while it started (the connection was not in the game) has already published
      if (!deps.walker.get().walking) letGo();
      return true;
    },
    stop() {
      dropEarly();
      deps.walker.stop();
    },
    state() {
      const { walking, notice, blocked } = deps.walker.get();
      const route = deps.route.get();
      return { walking, notice, blocked, arrived: !walking && route.phase === 'arrived' && route.sure };
    },
    subscribe: (listener) => deps.walker.subscribe(listener),
    guideOn: () => deps.settings.get().guideQuests,
    destination: () => deps.destination.get(),
    goal: () => deps.destination.get() ?? arrivedGoal(),
    newStep() {
      const route = deps.route.get();
      spent = route.phase === 'arrived' ? route.destination : null;
    },
    narrow(roomIds) {
      const shown = deps.destination.get() ?? arrivedGoal();
      if (shown === null) return false;
      const narrowed = { ...shown, roomIds: [...roomIds] };
      const set = deps.destination.set(narrowed);
      if (set) walked = narrowed;
      return set;
    },
    here() {
      const view = deps.position.get();
      if (view.phase === 'done' && view.location.status === 'located' && view.location.sure) {
        return view.location.roomIds[0] ?? null;
      }
      // not sure which of several look-alike rooms, but the route led to one and arrived there
      const route = deps.route.get();
      return route.phase === 'arrived' && route.sure ? (route.room ?? null) : null;
    },
    routeLength() {
      const route = deps.route.get();
      return route.phase === 'route' ? route.route.steps.length : null;
    },
    routeAtSea() {
      const route = deps.route.get();
      return route.phase === 'route' && (route.route.continentNames ?? []).some((name) => SEA_CONTINENT.test(name));
    },
    async settled() {
      await deps.settled();
      await holdAndFind();
    },
    async goToRoom(roomIds, label) {
      const set = deps.destination.set({ roomIds: [...roomIds], label, source: 'map' });
      if (set) await holdAndFind();
      return set;
    },
    async goToTaskMaster() {
      const room = deps.taskMaster ? await deps.taskMaster() : null;
      if (room === null) return false;
      const set = deps.destination.set({ roomIds: [room], label: 'Quest master', source: 'quest-master' });
      if (set) await holdAndFind();
      return set;
    },
    async goToPlace(area, room) {
      const shown = deps.place ? await deps.place(area, room) : false;
      if (shown) await holdAndFind();
      return shown;
    },
  };
}

type Provider = () => QuestWalk | null;
let provider: Provider | null = null;

/** The latest registration wins. */
export function setQuestWalkProvider(next: Provider | null): void {
  provider = next;
}

/** The walk for the world shown, or null when the route feature has not registered. */
export function questWalk(): QuestWalk | null {
  return provider === null ? null : provider();
}
