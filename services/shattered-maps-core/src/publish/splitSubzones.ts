// Moves rooms a person has reviewed into subzones with names of their own (a factory inside a hill), so a reader can choose that part of an area.
// Nothing about a room changes, only which subzone holds it: ids, positions and links stay, so the area's picture is the same.
import { cloneJson, ID_PATTERN, type Area, type MapFile, type Room, type Subzone, type SubzoneKind } from '../schema.js';
import { validateMapFile } from '../validate.js';
import { MAIN_SUBZONE } from './audited.js';

/** One named part of an area: the rooms by id, since titles are often shared by several rooms. */
export interface SubzoneSplit {
  areaId: string;
  /** The subzone's id, unique in the whole map. */
  id: string;
  name: string;
  roomIds: readonly string[];
}

export interface SplitSubzonesReport {
  /** In the order of the list. `rooms` is what the subzone holds now, `moved` what this run put there. */
  subzones: { areaId: string; id: string; name: string; rooms: number; moved: number; created: boolean }[];
}

export type SplitSubzonesResult = { ok: true; map: MapFile; report: SplitSubzonesReport } | { ok: false; reason: string };

function isSplit(entry: unknown): entry is SubzoneSplit {
  const e = entry as Partial<SubzoneSplit> | null;
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof e.areaId === 'string' &&
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    Array.isArray(e.roomIds) &&
    e.roomIds.every((id) => typeof id === 'string')
  );
}

/**
 * Applies the whole list or nothing. A room may leave only the rest of its area (`Main`), never another named subzone, and the rooms of one subzone
 * must be of one kind (the route avoids mazes by kind). Applying the same list again changes nothing, so it can be re-applied after a rebuild.
 */
export function splitSubzones(map: MapFile, entries: readonly SubzoneSplit[]): SplitSubzonesResult {
  const result = cloneJson(map);
  const areas = new Map<string, Area>();
  const taken = new Set<string>();
  for (const continent of result.continents)
    for (const area of continent.areas) {
      areas.set(area.id, area);
      for (const subzone of area.subzones) taken.add(subzone.id);
    }

  const listedRooms = new Set<string>();
  const listedIds = new Set<string>();
  const report: SplitSubzonesReport = { subzones: [] };

  for (const [i, entry] of entries.entries()) {
    const fail = (reason: string): SplitSubzonesResult => ({ ok: false, reason: `entry ${i + 1}: ${reason}` });
    if (!isSplit(entry)) return fail('needs areaId, id, name and a list of roomIds');
    const { areaId, id, name, roomIds } = entry;
    const area = areas.get(areaId);
    if (area === undefined) return fail(`the area "${areaId}" is not on the map`);
    if (!ID_PATTERN.test(id)) return fail(`"${id}" is not an id`);
    if (name.trim() === '' || name.toLowerCase() === MAIN_SUBZONE.toLowerCase()) return fail(`the subzone "${id}" needs a name of its own`);
    if (listedIds.has(id)) return fail(`the subzone "${id}" is listed twice`);
    listedIds.add(id);
    const target = area.subzones.find((s) => s.id === id);
    if (target === undefined ? taken.has(id) : target.name !== name) return fail(`the id "${id}" is already used by another subzone`);
    if (area.subzones.some((s) => s.id !== id && s.name === name)) return fail(`the area already has a subzone named "${name}"`);
    if (roomIds.length === 0) return fail(`the subzone "${id}" names no room`);

    let kind: SubzoneKind | undefined = target?.kind;
    const moving: Room[] = [];
    const sources = new Set<Subzone>();
    for (const roomId of roomIds) {
      if (listedRooms.has(roomId)) return fail(`the room "${roomId}" is listed twice`);
      listedRooms.add(roomId);
      const from = area.subzones.find((s) => s.rooms.some((r) => r.id === roomId));
      const room = from?.rooms.find((r) => r.id === roomId);
      if (from === undefined || room === undefined) return fail(`the room "${roomId}" is not in the area "${areaId}"`);
      if (room.aliasOf !== undefined) return fail(`the room "${roomId}" was merged away`);
      if (from !== target && from.name !== MAIN_SUBZONE) return fail(`the room "${roomId}" is already in the subzone "${from.name}"`);
      kind ??= from.kind;
      if (from.kind !== kind) return fail(`rooms of different kinds (${kind} and ${from.kind}) cannot share a subzone`);
      if (from !== target) {
        moving.push(room);
        sources.add(from);
      }
    }

    const into: Subzone = target ?? { id, name, kind: kind as SubzoneKind, rooms: [] };
    if (target === undefined) {
      area.subzones.push(into);
      taken.add(id);
    }
    const gone = new Set(moving.map((r) => r.id));
    for (const from of sources) from.rooms = from.rooms.filter((r) => !gone.has(r.id));
    into.rooms.push(...moving);
    area.subzones = area.subzones.filter((s) => s.rooms.length > 0 || !sources.has(s));
    report.subzones.push({
      areaId,
      id,
      name,
      rooms: into.rooms.filter((r) => r.aliasOf === undefined).length,
      moved: moving.length,
      created: target === undefined,
    });
  }

  const checked = validateMapFile(result);
  if (!checked.ok) return { ok: false, reason: `the result is not a valid map: ${checked.errors[0]}` };
  return { ok: true, map: result, report };
}
