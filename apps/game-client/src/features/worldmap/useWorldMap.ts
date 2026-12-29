// apps/game-client/src/features/worldmap/useWorldMap.ts
//
// The page's shared map pieces (one api client and one session per world, one position service) and the hook the window reads the player's
// position with. The service does the following (position/positionService.ts); the hook only subscribes. Production feature, not flag-gated.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { siteApiBase } from '../auth/siteApi';
import { questMasterPath } from '../questMasterPath';
import { createQuestWalk, setQuestWalkProvider, type QuestWalk } from '../questWalk';
import { hasIndexedDb, indexedDbKvStore } from '../autoleveling/autoleveling-idb';
import { sharedCommandLog } from '../autoleveling/autoleveling-queue';
import { createWorldMapApi, type LoadedArea, type WorldMapApi } from './api';
import { currentScope } from './fog/identity';
import { withLayer } from './mine/layeredApi';
import { portalOverlay, usablePortals } from './mine/portalOverlay';
import { sharedLayerStore, sharedMineKv, sharedPortalStore } from './mine/shared';
import { createLearnedLinks } from './position/learnedLinks';
import { createRoomVariants } from './position/roomVariants';
import {
  createPositionService,
  type PositionService,
  type SetHereResult,
  type WorldMapView,
} from './position/positionService';
import { sharedDestination, type Destination } from './route/destination';
import { createQuestGuide, type QuestGuide } from './route/questGuide';
import {
  createQuestGiverLearner,
  createQuestGiverStore,
  type QuestGiverLearner,
  type QuestGiverStore,
} from './route/questGivers';
import { currentCharacterKey } from '../character/characterStore';
import { createRecallStore } from './route/recallStore';
import { createRecallTracker, findHomeTaskMaster, type RecallTracker } from './route/questMaster';
import { createRouteGraph, type ClientRouteGraph } from './route/routeGraph';
import { createTaleGuide, type TaleGuide } from './route/taleGuide';
import { getLevelProgress } from '../charData/levelProgressStore';
import { loadAreaMeta } from './route/areaMeta';
import { createGateDetector, type GateDetector } from './route/gateDetect';
import { createGateStore, type GateStore } from './route/gateRecords';
import { isMeteredConnection } from './route/connection';
import { createLearnedExits } from './route/learnedExits';
import { bindUnknownRoomFindings, exitFindingSink } from './report';
import { createRouteService, type RouteService, type RouteState } from './route/routeService';
import { sharedRouteSettings, type RouteSettings } from './route/routeSettings';
import { createRouteWalker, type RouteWalker } from './route/routeWalker';
import { sharedRouteWindow } from './route/routeWindow';
import { createWorldMapSession, type WorldMapSession } from './session';
import { activeMapWorld, subscribeMapWorld, type MapWorld } from './world';

export type { WorldMapView } from './position/positionService';

// one client and one session per world: a world's areas never reach another world's window (a production build has only the DSL's)
const apis = new Map<string, WorldMapApi>();
const sessions = new Map<string, WorldMapSession>();
let positions: PositionService | undefined;
const routes = new Map<string, RouteService>();
const walkers = new Map<string, RouteWalker>();

/** One client for the whole page per world: the areas it has read stay in memory while the map window is closed and opened. */
export function sharedWorldMapApi(world: MapWorld = activeMapWorld()): WorldMapApi {
  let api = apis.get(world.id);
  if (api === undefined) {
    // the player's own rooms are laid over the published map, so a room they added is found like any other
    api = withLayer(
      createWorldMapApi({ baseUrl: siteApiBase(), mapPrefix: world.mapPrefix }),
      sharedLayerStore(),
      world.id,
      sharedPortalStore(),
    );
    apis.set(world.id, api);
  }
  return api;
}

/** One session for the whole page per world, over that world's client and that world's learned links. */
export function sharedWorldMapSession(world: MapWorld = activeMapWorld()): WorldMapSession {
  let session = sessions.get(world.id);
  if (session === undefined) {
    session = createWorldMapSession(sharedWorldMapApi(world), createLearnedLinks(sharedMineKv(), world.id), {
      variants: createRoomVariants(sharedMineKv(), world.id),
    });
    sessions.set(world.id, session);
  }
  return session;
}

/** A service over the page's world, scope and own rooms, with the session given. */
function serviceFor(session: () => WorldMapSession): PositionService {
  return createPositionService({
    session,
    scope: () => currentScope(activeMapWorld().id),
    watchWorld: subscribeMapWorld,
    watchRooms: (listener) =>
      sharedLayerStore().subscribe((changed) => {
        if (changed === activeMapWorld().id) listener();
      }),
  });
}

/** The one position service of the page. The app binds it for its whole life, so the walk is followed with the map closed. */
export function sharedPositionService(): PositionService {
  if (positions === undefined) {
    positions = serviceFor(() => sharedWorldMapSession());
    // a room the map does not know is reported when the player allows it (a local build only; a no-op in a production one)
    bindUnknownRoomFindings(positions);
  }
  return positions;
}

/** One route service per world, over that world's client, destination and options. It computes only while its world is the one shown. */
export function sharedRouteService(world: MapWorld = activeMapWorld()): RouteService {
  let service = routes.get(world.id);
  if (service === undefined) {
    const findings = exitFindingSink();
    service = createRouteService({
      world: world.id,
      position: sharedPositionService(),
      destination: sharedDestination(world.id),
      settings: sharedRouteSettings(world.id),
      api: () => sharedWorldMapApi(world),
      active: () => activeMapWorld().id === world.id,
      watchWorld: subscribeMapWorld,
      gates: {
        list: () => sharedGateStore().list(currentScope(world.id)),
        subscribe: (listener) => sharedGateStore().subscribe(listener),
      },
      level: () => getLevelProgress().level,
      portals: sharedPortalStore(),
      layer: sharedLayerStore(),
      // the route skeleton is kept between sessions and the rest of the map is loaded behind the player (routeSkeleton.ts)
      skeleton: { ...(hasIndexedDb() ? { store: indexedDbKvStore('shatteredarchive-route', 'skeleton') } : {}), warm: true },
      metered: isMeteredConnection,
      // the exits the game refused are kept between sessions, and reported when the player allows it (a local build only)
      learned: createLearnedExits(sharedMineKv(), world.id),
      ...(findings === null ? {} : { findings }),
    });
    routes.set(world.id, service);
  }
  return service;
}

/** One walker per world, over that world's route and destination. Only the player's press of Walk starts it. */
export function sharedRouteWalker(world: MapWorld = activeMapWorld()): RouteWalker {
  let walker = walkers.get(world.id);
  if (walker === undefined) {
    sharedCommandLog(); // listening from here on, so no cast sent before the first walk is missed
    walker = createRouteWalker({
      world: world.id,
      route: sharedRouteService(world),
      destination: sharedDestination(world.id),
      stoneContainer: () => sharedRouteSettings(world.id).get().stoneContainer,
      watchWorld: subscribeMapWorld,
      // a cast sent just before a move holds the game's queue, and the move is placed late: the walk is not ended for that
      lagMs: () => sharedCommandLog().allowanceMs(),
    });
    walkers.set(world.id, walker);
  }
  return walker;
}

const questWalks = new Map<string, QuestWalk>();

/** Lets the quest bot ask for a walk to the destination shown, in the world shown. The app binds it for its whole life; it starts nothing by itself: only the bot's own start, after the player typed pq start, calls it (RUNLOOP-14). */
export function bindQuestWalk(): () => void {
  setQuestWalkProvider(() => {
    const world = activeMapWorld();
    let walk = questWalks.get(world.id);
    if (walk === undefined) {
      walk = createQuestWalk({
        walker: sharedRouteWalker(world),
        route: sharedRouteService(world),
        settings: sharedRouteSettings(world.id),
        destination: sharedDestination(world.id),
        position: sharedPositionService(),
        settled: () => sharedQuestGuide().whenSettled(),
        place: (area, room) => sharedQuestGuide().routeToPlace(area, room),
        taskMaster: () =>
          findHomeTaskMaster(
            {
              path: questMasterPath,
              recallRoomId: () => sharedRecallTracker().recallRoomId(),
              graph: (signal) => openRouteGraph(signal),
            },
            new AbortController().signal,
          ),
      });
      questWalks.set(world.id, walk);
    }
    return walk;
  });
  return () => setQuestWalkProvider(null);
}

let quests: QuestGuide | undefined;

/** The one quest listener of the page, for whichever world is shown when the line arrives. The app binds it for its whole life. */
export function sharedQuestGuide(): QuestGuide {
  quests ??= createQuestGuide({
    api: () => sharedWorldMapApi(),
    settings: () => sharedRouteSettings(activeMapWorld().id),
    destination: () => sharedDestination(activeMapWorld().id),
    show: () => sharedRouteWindow().open(),
    rememberTaskMaster: (roomIds) => {
      const world = activeMapWorld().id;
      roomIds.forEach(
        (roomId) =>
          void sharedQuestGivers()
            .learn(world, roomId, Date.now())
            .catch(() => undefined),
      );
    },
    taskMasters: () => ({
      path: questMasterPath,
      recallRoomId: () => sharedRecallTracker().recallRoomId(),
      givers: async () => (await sharedQuestGivers().usable(activeMapWorld().id)).map((g) => g.roomId),
      graph: (signal) => openRouteGraph(signal),
    }),
  });
  return quests;
}

/** The route graph over the published map (reads the area pages as the search asks), or null when the map index cannot be read. */
export async function openRouteGraph(signal: AbortSignal): Promise<ClientRouteGraph | null> {
  const api = sharedWorldMapApi();
  await api.checkFresh(signal);
  const index = await api.getIndex(signal);
  if (!index.ok) return null;
  const portals = usablePortals(await sharedPortalStore().list(activeMapWorld().id), index.value);
  return createRouteGraph({ api, index: index.value, signal, overlay: portalOverlay(portals) });
}

let tales: TaleGuide | undefined;

/** The one tale being followed on the page. The app binds it for its whole life, so arrivals count with the route window closed. */
export function sharedTaleGuide(): TaleGuide {
  tales ??= createTaleGuide({
    world: () => activeMapWorld().id,
    watchWorld: subscribeMapWorld,
    api: () => sharedWorldMapApi(),
    settings: () => sharedRouteSettings(activeMapWorld().id),
    destination: () => sharedDestination(activeMapWorld().id),
    position: sharedPositionService(),
    show: () => sharedRouteWindow().open(),
  });
  return tales;
}

let gates: GateStore | undefined;
let detector: GateDetector | undefined;

/** The gates, portals and nexuses recorded in this browser. */
export function sharedGateStore(): GateStore {
  gates ??= createGateStore(sharedMineKv());
  return gates;
}

/** The one listener that learns them. The app binds it for its whole life: a cast can be made with no map or route window open. */
export function sharedGateDetector(): GateDetector {
  detector ??= createGateDetector({
    store: sharedGateStore(),
    position: sharedPositionService(),
    scope: () => currentScope(activeMapWorld().id),
    facts: () => loadAreaMeta(sharedWorldMapApi(), new AbortController().signal),
  });
  return detector;
}

let recall: RecallTracker | undefined;

/** Where the character's last recall left them, for finding the task master from the quest bot's walk. The app binds it for its whole life: a recall can be made with no map or route window open. */
export function sharedRecallTracker(): RecallTracker {
  recall ??= createRecallTracker({
    position: sharedPositionService(),
    world: () => activeMapWorld().id,
    saved: createRecallStore(currentCharacterKey),
  });
  return recall;
}

let givers: QuestGiverStore | undefined;
let giverLearner: QuestGiverLearner | undefined;

/** The rooms where quest masters have given quests, per world, in this browser. */
export function sharedQuestGivers(): QuestGiverStore {
  givers ??= createQuestGiverStore(sharedMineKv());
  return givers;
}

/** The one listener that fills the list. The app binds it for its whole life: a quest can be asked for with no map or route window open, and with "guide me" off. */
export function sharedQuestGiverLearner(): QuestGiverLearner {
  giverLearner ??= createQuestGiverLearner({
    store: sharedQuestGivers(),
    position: sharedPositionService(),
    world: () => activeMapWorld().id,
  });
  return giverLearner;
}

/** Test-only: forget the shared clients, sessions and services so one test cannot see another's areas. */
export function __resetWorldMapSessionForTests(): void {
  apis.clear();
  sessions.clear();
  positions = undefined;
  routes.clear();
  walkers.clear();
  questWalks.clear();
  quests = undefined;
  tales = undefined;
  recall = undefined;
  givers = undefined;
  giverLearner = undefined;
  gates = undefined;
  detector = undefined;
}

export interface WorldMapPosition {
  view: WorldMapView;
  /** "I am here": the player says which room of the area they are in. */
  setHere(area: LoadedArea, roomId: string): Promise<SetHereResult>;
}

/** Where the player is, and the way to correct it. A session given (tests) is followed by a service of its own. */
export function useWorldMapPosition(session?: WorldMapSession): WorldMapPosition {
  const service = useMemo(() => (session ? serviceFor(() => session) : sharedPositionService()), [session]);
  useEffect(() => service.bind(), [service]);
  const view = useSyncExternalStore(service.subscribe, service.get, service.get);
  const setHere = useCallback((area: LoadedArea, roomId: string) => service.setHere(area, roomId), [service]);
  return { view, setHere };
}

/** Where the player is. */
export function useWorldMap(session?: WorldMapSession): WorldMapView {
  return useWorldMapPosition(session).view;
}

export interface WorldMapRoute {
  state: RouteState;
  /** Choose where to go. False when the destination is not usable (no room). */
  setDestination(destination: Destination): boolean;
  clearDestination(): void;
  /** What the route must go round and may use, for the world shown. */
  settings: RouteSettings;
  setSettings(patch: Partial<RouteSettings>): void;
  resetSettings(): void;
}

/** The route to the destination chosen for the world shown. The hook binds the service while a component uses it. */
export function useRoute(): WorldMapRoute {
  const world = activeMapWorld();
  const service = sharedRouteService(world);
  useEffect(() => service.bind(), [service]);
  const state = useSyncExternalStore(service.subscribe, service.get, service.get);
  const setDestination = useCallback(
    (destination: Destination) => sharedDestination(world.id).set(destination),
    [world.id],
  );
  const clearDestination = useCallback(() => sharedDestination(world.id).clear(), [world.id]);
  const options = sharedRouteSettings(world.id);
  const settings = useSyncExternalStore(options.subscribe, options.get, options.get);
  const setSettings = useCallback((patch: Partial<RouteSettings>) => options.set(patch), [options]);
  const resetSettings = useCallback(() => options.reset(), [options]);
  return { state, setDestination, clearDestination, settings, setSettings, resetSettings };
}
