// Adds the exits by a typed command (`enter tempest`) a person has reviewed to a map. The walked layer never holds one (a walk only records a compass
// move), so they come from a count of the logs (`audit:typed-exits`, apps/copilot-server) that a person turns into this reviewed list.
import { cloneJson, COMMAND_PATTERN, LIMITS, type Area, type MapFile, type Room, type TypedLink } from '../schema.js';
import { SINGLE_TRAVERSAL_CONFIDENCE } from '../identity.js';

/** A typed exit is added only when seen at least this often on at least this many separate days (E8). The counter's own thresholds, repeated here. */
export const TYPED_LINK_MIN_SIGHTINGS = 3;
export const TYPED_LINK_MIN_DAYS = 2;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** One reviewed typed exit: the rooms by id (a title is often shared by look-alike rooms), the longest command seen and the counts that back it. */
export interface TypedLinkEntry {
  /** The id of the room the command is typed in. */
  from: string;
  /** What is typed, in the full form (see `COMMAND_PATTERN`). */
  command: string;
  /** The id of the room it leads to. */
  to: string;
  /** Times the command was seen to lead there, summed over its spellings. */
  count: number;
  /** Separate days it was seen on. */
  days: number;
  /** The first day it was seen (`YYYY-MM-DD`). */
  firstDay: string;
}

export interface AddTypedLinksReport {
  /** The links written, in the order of the list. */
  added: { id: string; from: string; command: string; to: string; offPage: boolean; traversals: number }[];
}

export type AddTypedLinksResult =
  | { ok: true; map: MapFile; report: AddTypedLinksReport }
  | { ok: false; reason: string };

/**
 * Appends a typed link for each entry. Nothing is added when any entry is wrong: a room that is not on the map (or was merged away), a command that
 * is not a command, counts under the threshold, a date that is not a day, or the same room and command twice. A link carries its counts as its
 * traversals and the first day as its source; its confidence is that of one walk, since a typed exit has never been confirmed both ways.
 */
export function addTypedLinks(map: MapFile, entries: readonly TypedLinkEntry[], idPrefix: string): AddTypedLinksResult {
  const areaOf = new Map<string, Area>();
  const live = new Set<string>();
  for (const continent of map.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones)
        for (const room of subzone.rooms as Room[]) {
          areaOf.set(room.id, area);
          if (room.aliasOf === undefined) live.add(room.id);
        }
  const taken = new Set([...map.links.map((l) => l.id), ...(map.typedLinks ?? []).map((t) => t.id)]);
  const seen = new Set((map.typedLinks ?? []).map((t) => `${t.from}|${t.command}`));
  const made: TypedLink[] = [];
  for (const [i, entry] of entries.entries()) {
    const at = `entry ${i + 1}`;
    if (!live.has(entry.from)) return { ok: false, reason: `${at}: the room "${entry.from}" is not on the map` };
    if (!live.has(entry.to)) return { ok: false, reason: `${at}: the room "${entry.to}" is not on the map` };
    if (entry.command.length > LIMITS.command || !COMMAND_PATTERN.test(entry.command))
      return {
        ok: false,
        reason: `${at}: "${entry.command}" is not a command a player types (lower-case words, at most ${LIMITS.command} characters)`,
      };
    if (
      !Number.isInteger(entry.count) ||
      !Number.isInteger(entry.days) ||
      entry.count < TYPED_LINK_MIN_SIGHTINGS ||
      entry.days < TYPED_LINK_MIN_DAYS
    )
      return {
        ok: false,
        reason: `${at}: "${entry.command}" was seen ${entry.count} time(s) on ${entry.days} day(s); at least ${TYPED_LINK_MIN_SIGHTINGS} on ${TYPED_LINK_MIN_DAYS} are needed`,
      };
    if (!DAY.test(entry.firstDay)) return { ok: false, reason: `${at}: "${entry.firstDay}" is not a day` };
    const key = `${entry.from}|${entry.command}`;
    if (seen.has(key))
      return { ok: false, reason: `${at}: the room "${entry.from}" already has the command "${entry.command}"` };
    seen.add(key);
    let n = made.length + (map.typedLinks?.length ?? 0) + 1;
    while (taken.has(`${idPrefix}-t${n}`)) n += 1;
    const id = `${idPrefix}-t${n}`;
    taken.add(id);
    made.push({
      id,
      from: entry.from,
      command: entry.command,
      to: entry.to,
      state: 'candidate',
      confidence: SINGLE_TRAVERSAL_CONFIDENCE,
      offPage: areaOf.get(entry.from) !== areaOf.get(entry.to),
      traversals: entry.count,
      sources: [{ kind: 'walked', date: entry.firstDay }],
    });
  }
  if ((map.typedLinks?.length ?? 0) + made.length > LIMITS.maxTypedLinks)
    return { ok: false, reason: `the map would have more than ${LIMITS.maxTypedLinks} typed links` };
  const result = cloneJson(map);
  result.typedLinks = [...(result.typedLinks ?? []), ...made];
  return {
    ok: true,
    map: result,
    report: {
      added: made.map((t) => ({
        id: t.id,
        from: t.from,
        command: t.command,
        to: t.to as string,
        offPage: t.offPage,
        traversals: t.traversals,
      })),
    },
  };
}
