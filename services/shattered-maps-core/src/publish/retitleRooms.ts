// Gives published rooms the title (and text) the game prints now, and keeps the title they had as an older title (`Room.altTitles`), so the
// old name still places a player. It is for a place the game renamed that the map holds as one room; a person reviews the list, since the logs
// cannot say that two titles are one place (a title repeats across the world).
import { normalizeTitle } from '../identity.js';
import { cloneJson, LIMITS, type MapFile, type Room } from '../schema.js';
import { olderTitles } from './applyAudit.js';

/** One reviewed rename: the room by id, the title the game prints now and, when it changed too, the text. */
export interface RetitleEntry {
  id: string;
  title: string;
  description?: string;
}

export interface RetitleReport {
  renamed: { id: string; from: string; to: string; older: string[]; description: boolean }[];
}

export type RetitleResult = { ok: true; map: MapFile; report: RetitleReport } | { ok: false; reason: string };

/**
 * Applies each entry. Nothing is changed when any entry is wrong: a room that is not on the map or was merged away, a title that is empty or
 * too long, a title the room already answers to as its own, the same room twice, a text over the cap. A title the room had as an older title
 * may become its title again (the game changed back); the one it leaves becomes an older title. Pure: the input map is not changed.
 */
export function retitleRooms(map: MapFile, entries: readonly RetitleEntry[]): RetitleResult {
  const out = cloneJson(map);
  const rooms = new Map<string, Room>();
  for (const continent of out.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones) for (const room of subzone.rooms) rooms.set(room.id, room);
  const done = new Set<string>();
  const renamed: RetitleReport['renamed'] = [];
  for (const [i, entry] of entries.entries()) {
    const at = `entry ${i + 1}`;
    const room = rooms.get(entry.id);
    if (room === undefined || room.aliasOf !== undefined)
      return { ok: false, reason: `${at}: the room "${entry.id}" is not on the map` };
    if (done.has(entry.id)) return { ok: false, reason: `${at}: the room "${entry.id}" is in the list twice` };
    done.add(entry.id);
    const title = entry.title.trim();
    if (title === '' || title.length > LIMITS.shortText)
      return { ok: false, reason: `${at}: a title is 1 to ${LIMITS.shortText} characters` };
    if (normalizeTitle(title) === normalizeTitle(room.title))
      return { ok: false, reason: `${at}: the room "${entry.id}" already has that title` };
    if (
      entry.description !== undefined &&
      (entry.description.trim() === '' || entry.description.length > LIMITS.description)
    )
      return { ok: false, reason: `${at}: a description is 1 to ${LIMITS.description} characters` };
    const from = room.title;
    // never empty: the title it had differs from the new one (checked above), so it is kept
    const older = olderTitles(room, title);
    room.altTitles = older;
    room.title = title;
    const text = entry.description !== undefined && entry.description !== room.description;
    if (text) room.description = entry.description;
    renamed.push({ id: room.id, from, to: title, older, description: text });
  }
  return { ok: true, map: out, report: { renamed } };
}
