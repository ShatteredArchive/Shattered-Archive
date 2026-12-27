// apps/game-client/src/features/questing/recallKingdomBinding.ts
//
// The recall-kingdom lookup wired to the running map: the recall tracker the map keeps, the map's room-to-area answer and the site's
// kingdom flags. A transport failure throws so recallKingdom.ts retries later; a 404 (the map has no such room, or this world has no
// kingdom facts) is a plain "no".

import type { ApiResult } from '../worldmap/api';
import { loadAreaMeta } from '../worldmap/route/areaMeta';
import { sharedRecallTracker, sharedWorldMapApi } from '../worldmap/useWorldMap';
import { createRecallKingdom, type RecallKingdom } from './recallKingdom';

function valueOrNull<T>(result: ApiResult<T>): T | null {
  if (result.ok) return result.value;
  if (result.error.kind === 'http' && result.error.status === 404) return null;
  throw new Error(`map: ${result.error.kind}`);
}

export function createMapRecallKingdom(): RecallKingdom {
  return createRecallKingdom({
    recallRoomId: () => sharedRecallTracker().recallRoomId(),
    areaOfRoom: async (roomId) => {
      const area = valueOrNull(await sharedWorldMapApi().getRoomArea(roomId, new AbortController().signal));
      return area ? area.areaId : null;
    },
    kingdomName: async (mapAreaId) => {
      const state = await loadAreaMeta(sharedWorldMapApi(), new AbortController().signal);
      if (state.status === 'error') throw new Error(`map: ${state.error.kind}`);
      if (state.status !== 'ready') return null;
      return state.meta.kingdoms.find((k) => k.mapAreaId === mapAreaId)?.name ?? null;
    },
  });
}
