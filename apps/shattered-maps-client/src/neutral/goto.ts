import { buildIndex, type MapFile, type MapIndex } from '@shatteredarchive/shattered-maps-core';
import type { Focus } from './zoom';

/**
 * Where a room is, as a place the viewer can be put: its subzone (the level that draws rooms on a floor) and its floor.
 * Used by the stairs arrows and the exits that leave the picture, which name a room by id and nothing else.
 */
export interface Place {
  /** The subzone that holds the room. */
  focus: Focus;
  /** The floor the room is on; `null` for a room with no position (the picture then opens on its busiest floor). */
  floor: number | null;
  title: string;
}

/** The place of a live room in an index already built; `null` for an id that is not in the map or is an alias (an alias is a name for another room, not a room). */
export function placeIn(index: MapIndex, roomId: string): Place | null {
  const found = index.rooms.get(roomId);
  if (!found || found.room.aliasOf !== undefined) return null;
  const { room, subzoneId } = found;
  return { focus: { level: 'subzone', id: subzoneId }, floor: room.coords === undefined ? null : (room.coords.z ?? 0), title: room.title };
}

/** The place of a live room of `map`, or `null` (see `placeIn`). */
export function placeOf(map: MapFile, roomId: string): Place | null {
  return placeIn(buildIndex(map), roomId);
}
