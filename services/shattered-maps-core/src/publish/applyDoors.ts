/**
 * Marks the doors and locked doors the community database records on a published map. The published links keep the database's exit ids
 * (`azl<ExitId>`), so the two are matched by id alone; nothing is guessed from rooms or directions. Pure: the input is not changed.
 */

import { doorOfExitKind } from '../import/azah.js';
import { cloneJson, type Door, type MapFile } from '../schema.js';

/** Link id to door, from the database's `ExitTbl` rows (`ExitId`, `ExitKindID`). */
export function doorsOfExits(rows: readonly unknown[]): Map<string, Door> {
  const doors = new Map<string, Door>();
  for (const row of rows) {
    const { ExitId, ExitKindID } = row as { ExitId?: unknown; ExitKindID?: unknown };
    const door = doorOfExitKind(typeof ExitKindID === 'number' ? ExitKindID : undefined);
    if (door !== undefined && typeof ExitId === 'number' && Number.isInteger(ExitId)) doors.set(`azl${ExitId}`, door);
  }
  return doors;
}

export interface DoorsReport {
  doors: number;
  locked: number;
  /** Door exits of the database that no link of the map carries. */
  unmatched: string[];
}

export function applyDoors(map: MapFile, doors: ReadonlyMap<string, Door>): { map: MapFile; report: DoorsReport } {
  const out = cloneJson(map);
  const report: DoorsReport = { doors: 0, locked: 0, unmatched: [] };
  const seen = new Set<string>();
  for (const link of out.links) {
    const door = doors.get(link.id);
    if (door === undefined) continue;
    seen.add(link.id);
    link.door = door;
    if (door === 'locked') report.locked += 1;
    else report.doors += 1;
  }
  report.unmatched = [...doors.keys()].filter((id) => !seen.has(id));
  return { map: out, report };
}
