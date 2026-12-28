// apps/game-client/src/features/worldmap/report/unknownRooms.ts
//
// Notices the one step off the map: the player stood in a room the map placed SURELY, moved by a direction, and the room they arrived in is on no map.
// Only that step is reported (the rooms beyond it have no sure anchor); the anchor is the sure room, so the owner can see where the map ends.

import type { Direction } from '@shatteredarchive/shattered-maps-core';
import type { PositionService } from '../position/positionService';
import type { MapFindings } from './mapFindings';

export function watchUnknownRooms(position: Pick<PositionService, 'onPlaced'>, findings: Pick<MapFindings, 'room'>): () => void {
  /** The room the last answer placed surely, with the title the game showed there; null after any other answer. */
  let anchor: { roomId: string; title: string } | null = null;
  return position.onPlaced((location, _scope, observed) => {
    if (location.status === 'located') {
      anchor = location.sure && observed !== undefined ? { roomId: location.roomIds[0], title: observed.title } : null;
      return;
    }
    const from = anchor;
    anchor = null;
    if (location.status !== 'unmapped' || from === null || observed === undefined || observed.move === null) return;
    void findings.room({ anchor: from, move: observed.move as Direction, title: observed.title, exits: observed.exits });
  });
}
