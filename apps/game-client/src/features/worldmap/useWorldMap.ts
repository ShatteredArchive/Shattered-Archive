// apps/game-client/src/features/worldmap/useWorldMap.ts
//
// The page's shared map pieces (one api client and one session per world, one position service) and the hook the window reads the player's
// position with. The service does the following (position/positionService.ts); the hook only subscribes. Production feature, not flag-gated.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { siteApiBase } from '../auth/siteApi';
import { createWorldMapApi, type LoadedArea, type WorldMapApi } from './api';
import { currentScope } from './fog/identity';
import { withLayer } from './mine/layeredApi';
import { sharedLayerStore, sharedMineKv } from './mine/shared';
import { createLearnedLinks } from './position/learnedLinks';
import {
  createPositionService,
  type PositionService,
  type SetHereResult,
  type WorldMapView,
} from './position/positionService';
import { createWorldMapSession, type WorldMapSession } from './session';
import { activeMapWorld, subscribeMapWorld, type MapWorld } from './world';

export type { WorldMapView } from './position/positionService';

// one client and one session per world: a world's areas never reach another world's window (a production build has only the DSL's)
const apis = new Map<string, WorldMapApi>();
const sessions = new Map<string, WorldMapSession>();
let positions: PositionService | undefined;

/** One client for the whole page per world: the areas it has read stay in memory while the map window is closed and opened. */
export function sharedWorldMapApi(world: MapWorld = activeMapWorld()): WorldMapApi {
  let api = apis.get(world.id);
  if (api === undefined) {
    // the player's own rooms are laid over the published map, so a room they added is found like any other
    api = withLayer(
      createWorldMapApi({ baseUrl: siteApiBase(), mapPrefix: world.mapPrefix }),
      sharedLayerStore(),
      world.id,
    );
    apis.set(world.id, api);
  }
  return api;
}

/** One session for the whole page per world, over that world's client and that world's learned links. */
export function sharedWorldMapSession(world: MapWorld = activeMapWorld()): WorldMapSession {
  let session = sessions.get(world.id);
  if (session === undefined) {
    session = createWorldMapSession(sharedWorldMapApi(world), createLearnedLinks(sharedMineKv(), world.id));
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
  positions ??= serviceFor(() => sharedWorldMapSession());
  return positions;
}

/** Test-only: forget the shared clients, sessions and service so one test cannot see another's areas. */
export function __resetWorldMapSessionForTests(): void {
  apis.clear();
  sessions.clear();
  positions = undefined;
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
