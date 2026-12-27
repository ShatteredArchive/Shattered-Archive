import type { PositionService } from '../position/positionService';
import type { ExitKind } from './mapFindings';

/**
 * The only entry to the map findings reporter, a LOCAL-ONLY feature for now. `__COPILOT_LOCAL__` is a build-time constant (vite `define`, from the
 * PROCESS environment only): with it false every import below is removed, so a production bundle holds none of the reporter and
 * scripts/check-local-only.mjs finds no trace of it. Even in a local build nothing is sent unless the player switched a setting on.
 */
export interface FindingSink {
  exit(kind: ExitKind, roomId: string, dir: string, title: string): void;
}

/** The sink the route service reports exits to, or null in a build that is not local. */
export function exitFindingSink(): FindingSink | null {
  if (!__COPILOT_LOCAL__) return null;
  return {
    exit(kind, roomId, dir, title) {
      void import('./shared').then((m) => m.sharedMapFindings().exit(kind, roomId, dir, title)).catch(() => undefined);
    },
  };
}

/** Starts reporting the rooms the map does not know (when the player allows it). A no-op in a build that is not local. */
export function bindUnknownRoomFindings(position: Pick<PositionService, 'onPlaced'>): void {
  if (!__COPILOT_LOCAL__) return;
  void import('./shared').then((m) => m.watchUnknownRooms(position)).catch(() => undefined);
}
