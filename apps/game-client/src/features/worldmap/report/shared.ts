// apps/game-client/src/features/worldmap/report/shared.ts
//
// The page's one reporter and the watch that turns "a room the map does not know" into a finding. Reached only through index.ts, in a local build.

import { hasIndexedDb, indexedDbKvStore, memoryKvStore } from '../../autoleveling/autoleveling-idb';
import { siteApiBase } from '../../auth/siteApi';
import type { PositionService } from '../position/positionService';
import { sharedRouteSettings } from '../route/routeSettings';
import { FINDINGS_WORLD, createMapFindings, type MapFindings } from './mapFindings';
import { watchUnknownRooms as watch } from './unknownRooms';

let findings: MapFindings | undefined;

async function postJson(path: string, body: unknown): Promise<number | null> {
  try {
    const response = await fetch(`${siteApiBase()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.status;
  } catch {
    return null;
  }
}

export function sharedMapFindings(): MapFindings {
  findings ??= createMapFindings({
    store: hasIndexedDb() ? indexedDbKvStore('shatteredarchive-findings', 'sent') : memoryKvStore(),
    wants: () => {
      const settings = sharedRouteSettings(FINDINGS_WORLD).get();
      return { exits: settings.shareMapExits, rooms: settings.shareUnknownRooms };
    },
    post: (path, body) => postJson(path, body),
  });
  return findings;
}

export function watchUnknownRooms(position: Pick<PositionService, 'onPlaced'>): () => void {
  return watch(position, sharedMapFindings());
}
