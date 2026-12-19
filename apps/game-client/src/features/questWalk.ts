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
  /** The room the player is in when the map is sure of it, else null. */
  here(): string | null;
  /** Resolves when the quest guide has finished reading the lines it was given (a step line sets its destination asynchronously). */
  settled(): Promise<void>;
}

export interface QuestWalkDeps {
  walker: Pick<RouteWalker, 'get' | 'subscribe' | 'bind' | 'start' | 'stop'>;
  route: Pick<RouteService, 'get'>;
  settings: Pick<RouteSettingsStore, 'get'>;
  destination: Pick<DestinationStore, 'get' | 'set'>;
  position: Pick<PositionService, 'get'>;
  settled: () => Promise<void>;
}

export function createQuestWalk(deps: QuestWalkDeps): QuestWalk {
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
      release = deps.walker.bind();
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
    narrow(roomIds) {
      const shown = deps.destination.get();
      return shown !== null && deps.destination.set({ ...shown, roomIds: [...roomIds] });
    },
    here() {
      const view = deps.position.get();
      if (view.phase !== 'done' || view.location.status !== 'located' || !view.location.sure) return null;
      return view.location.roomIds[0] ?? null;
    },
    settled: deps.settled,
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
