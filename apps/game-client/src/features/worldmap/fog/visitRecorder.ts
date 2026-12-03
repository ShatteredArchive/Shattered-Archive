// apps/game-client/src/features/worldmap/fog/visitRecorder.ts
//
// Records exploration for fog of war, for the whole life of the page (bound once, like the trail recorder), whether or not the map window is open
// and whether or not fog is switched on (the owner asked to record always, so turning it on later shows what was already explored). It reads the
// position service's answers: a SURE position (one room, confidently) is a sure visit; otherwise every room that would get a dot is recorded
// with how sure it is, and fog draws it fainter. A room not on the map, or an answer without rooms, records nothing. The scope is the one of the
// arrival, not of when the answer came. Nothing leaves the browser.

import type { PositionService } from '../position/positionService';
import type { Location } from '../session';
import { sharedPositionService } from '../useWorldMap';
import { MAX_DOTS, MIN_DOT_CONFIDENCE } from '../viewport';
import { activeMapWorld } from '../world';
import { sharedVisitStore } from '../mine/shared';
import { currentScope, type Scope } from './identity';
import { SURE_VISIT, type VisitEntry, type VisitStore } from './visits';

export interface VisitRecorderDeps {
  store?: VisitStore;
  service?: PositionService;
  /** Called with a room id when a visit was written (tests; nothing else). */
  onRecorded?: (roomId: string) => void;
}

/** The visits an answer stands for. */
function visitsOf(location: Extract<Location, { status: 'located' }>): VisitEntry[] {
  if (location.sure) return [[location.roomIds[0], SURE_VISIT]];
  return location.rooms
    .filter((room) => room.confidence >= MIN_DOT_CONFIDENCE)
    .slice(0, MAX_DOTS)
    // never written as sure, whatever the figure says: only `sure` is
    .map((room) => [room.id, Math.min(room.confidence, 0.99)] as const);
}

/** Starts recording; the returned function stops it. */
export function startVisitRecorder(deps: VisitRecorderDeps = {}): () => void {
  const store = deps.store ?? sharedVisitStore();
  const service = deps.service ?? sharedPositionService();

  const stop = service.onPlaced((location, scope: Scope | undefined) => {
    if (location.status !== 'located') return;
    store
      .recordMany(scope ?? currentScope(activeMapWorld().id), visitsOf(location))
      .then((changed) => {
        for (const roomId of changed) deps.onRecorded?.(roomId);
      })
      .catch(() => undefined); // a store that cannot be written records nothing; the game goes on
  });
  const release = service.bind();
  return () => {
    stop();
    release();
  };
}
