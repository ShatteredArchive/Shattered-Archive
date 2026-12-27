import { buildIndex, type MapFile } from '@shatteredarchive/shattered-maps-core';
import type { FlagTarget } from './serviceClient';

/** What a flag points at, in the map's own words; the map is the audited one (the shared copy), not a candidates file. */

export interface TargetInfo {
  /** "The Gate" for a room, "The Gate, exit E" for a link. */
  label: string;
  /** The room to look at: the room itself, or the room the exit starts in. */
  roomId: string;
}

/** Where `target` is in `map`, or `null` when it is not there (a flag outlives a room a builder later changes). */
export function describeTarget(map: MapFile, target: FlagTarget): TargetInfo | null {
  const index = buildIndex(map);
  if (target.kind === 'room') {
    const found = index.rooms.get(target.id);
    return found ? { label: found.room.title, roomId: target.id } : null;
  }
  const link = index.links.get(target.id);
  const from = link ? index.rooms.get(link.from) : undefined;
  return link && from ? { label: `${from.room.title}, exit ${link.dir}`, roomId: link.from } : null;
}
