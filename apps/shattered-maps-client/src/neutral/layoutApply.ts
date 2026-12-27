import {
  applyBuilderLayout,
  cloneJson,
  type ApplyLayoutReport,
  type BuilderLayout,
  type MapFile,
} from '@shatteredarchive/shattered-maps-core';
import type { Meta, ReviewLog } from './review';

/**
 * Putting a Builder layout file onto the audited map, as the Mapper does it: the core's `applyBuilderLayout` moves rooms (only `coords.x` and
 * `coords.y`; no room, link or area is added or removed), and every room that moved gets a line in the review log, so the file says who placed
 * what and when. Pure; the page never calls the Builder (the file is chosen by the curator, as the exports are downloaded).
 */

export type PlaceOutcome =
  | { ok: true; audited: MapFile; log: ReviewLog; report: ApplyLayoutReport }
  | { ok: false; reason: string; report: ApplyLayoutReport };

const noun = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What a layout would do to a map, without doing it (the panel shows this before the curator applies). */
export function previewLayout(audited: MapFile, layout: BuilderLayout): ApplyLayoutReport {
  return applyBuilderLayout(audited, layout).report;
}

/** The sentence about the numbers that were skipped, or an empty text. */
export function skippedText(report: ApplyLayoutReport): string {
  const list = (numbers: number[]): string =>
    `${numbers.slice(0, 8).join(', ')}${numbers.length > 8 ? ` and ${numbers.length - 8} more` : ''}`;
  const parts: string[] = [];
  if (report.unmatched.length > 0)
    parts.push(
      `${noun(report.unmatched.length, 'room number', 'room numbers')} matched no room of the audited map (${list(report.unmatched)})`,
    );
  if (report.ambiguous.length > 0)
    parts.push(
      `${noun(report.ambiguous.length, 'room number', 'room numbers')} matched more than one room and ${report.ambiguous.length === 1 ? 'was' : 'were'} left alone (${list(report.ambiguous)})`,
    );
  return parts.join('; ');
}

export function placeFromLayout(
  audited: MapFile,
  log: ReviewLog,
  layout: BuilderLayout,
  fileName: string,
  meta: Meta,
): PlaceOutcome {
  const { map, report } = applyBuilderLayout(audited, layout);
  if (report.placed === 0) {
    const why =
      report.unchanged > 0
        ? 'every room it names is already on that cell'
        : 'no room number in it matches a room of the audited map';
    return { ok: false, reason: `${fileName} changes nothing: ${why}.`, report };
  }
  const before = new Map<string, string>();
  for (const continent of audited.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) before.set(room.id, JSON.stringify(room.coords ?? null));
  const lead = meta.note ? `${meta.note}: ` : '';
  const decisions = cloneJson(log).decisions;
  for (const continent of map.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones)
        for (const room of subzone.rooms)
          if (before.get(room.id) !== JSON.stringify(room.coords ?? null))
            decisions.push({
              kind: 'room',
              id: room.id,
              status: 'edited',
              at: meta.at,
              note: `${lead}placed from ${fileName}`,
              edits: ['position'],
            });
  return { ok: true, audited: map, log: { version: 1, decisions }, report };
}
