/**
 * Brings the published map up to what the logs last showed (src/verify/roomAudit.ts): the newest title and description win, an exit the game
 * showed that the map lacks is added as one whose target is not known, and nothing is ever taken away. A text that holds one of the names
 * given is left as it was and counted: a room's published text must not name a player. A room on the hold list keeps its title and text (a
 * person's call, for a newest text that is only a night, weather or event variant). Returns the changes for a person to read, and the
 * older descriptions of each area, which stay on this machine (never published). Pure: the inputs are not changed.
 */

import { newestDescription, sameText, type RoomAuditState, type SeenDescription } from '../verify/roomAudit.js';
import { normalizeTitle } from '../identity.js';
import { cloneJson, DIRECTIONS, LIMITS, type Link, type MapFile } from '../schema.js';

export interface AuditChange {
  roomId: string;
  areaId: string;
  title?: { from: string; to: string };
  description?: boolean;
  exits?: string[];
}

export interface AuditReport {
  rooms: number;
  titles: number;
  descriptions: number;
  exits: number;
  /** Rooms whose newest text names someone: left as it was. */
  withheld: string[];
  /** Rooms on the hold list that would otherwise have changed title or text. */
  held: string[];
  /** Audited rooms the map no longer has. */
  unknown: number;
  changes: AuditChange[];
}

/**
 * The titles a room keeps answering to once `newTitle` replaces its own: its current one first, then the older ones it had, the newest kept
 * when there are more than a room may hold. A title that only differs in case or spacing from the new one is the new one, not an older one.
 */
export function olderTitles(room: { title: string; altTitles?: readonly string[] }, newTitle: string): string[] {
  const now = normalizeTitle(newTitle);
  const seen = new Set<string>([now]);
  const out: string[] = [];
  for (const title of [room.title.trim(), ...(room.altTitles ?? [])]) {
    const key = normalizeTitle(title);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title.trim());
  }
  return out.slice(0, LIMITS.maxAltTitles);
}

/** Room id to its distinct descriptions, for one area. */
export type AreaHistory = Record<string, SeenDescription[]>;

export function applyAudit(
  map: MapFile,
  audit: RoomAuditState,
  options: { names?: readonly string[]; hold?: readonly string[] } = {},
): { map: MapFile; report: AuditReport; history: Record<string, AreaHistory> } {
  const out = cloneJson(map);
  const names = (options.names ?? []).filter((n) => n.length > 2).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const named = names.length > 0 ? new RegExp(`(?<![A-Za-z])(?:${names.join('|')})(?![A-Za-z])`, 'i') : null;
  const holdsName = (text: string): boolean => named?.test(text) ?? false;
  const hold = new Set(options.hold ?? []);

  const report: AuditReport = { rooms: 0, titles: 0, descriptions: 0, exits: 0, withheld: [], held: [], unknown: 0, changes: [] };
  const history: Record<string, AreaHistory> = {};
  const found = new Set<string>();
  const added: Link[] = [];

  for (const continent of out.continents) {
    for (const area of continent.areas) {
      for (const room of area.subzones.flatMap((s) => s.rooms)) {
        const seen = audit.rooms[room.id];
        if (!seen) continue;
        found.add(room.id);
        report.rooms += 1;
        const newest = newestDescription(seen);
        const change: AuditChange = { roomId: room.id, areaId: area.id };

        // the older texts, for the local history: the published one first when it is not among those seen
        const texts = seen.descriptions.filter((d) => !holdsName(d.text)).map((d) => ({ ...d }));
        const before = room.description;
        if (before && !holdsName(before) && !texts.some((d) => sameText(d.text) === sameText(before))) {
          texts.unshift({ text: before, first: '', last: '' });
        }
        if (texts.length > 1) (history[area.id] ??= {})[room.id] = texts;

        // the game prints some titles with a space after them: that is not a change
        const title = seen.title.trim();
        const newTitle = title !== '' && title !== room.title.trim();
        const newText = sameText(newest.text) !== sameText(room.description ?? '');
        if (holdsName(newest.text) || holdsName(title)) report.withheld.push(room.id);
        else if (hold.has(room.id)) {
          if (newTitle || newText) report.held.push(room.id);
        } else {
          if (newTitle) {
            change.title = { from: room.title, to: title };
            // the game may print the old title again: the room keeps answering to it
            const older = olderTitles(room, title);
            if (older.length > 0) room.altTitles = older;
            else delete room.altTitles;
            room.title = title;
            report.titles += 1;
          }
          if (newText) {
            room.description = newest.text;
            change.description = true;
            report.descriptions += 1;
          }
        }

        const missing = DIRECTIONS.filter((d) => seen.exits.includes(d) && room.exits[d] === undefined);
        for (const dir of missing) {
          const link: Link = {
            id: `log-${room.id}-${dir.toLowerCase()}`,
            from: room.id,
            dir,
            to: null,
            state: 'unknown-target',
            confidence: 0,
            offPage: false,
            traversals: 0,
            reverse: false,
            sources: [{ kind: 'walked', date: seen.day }],
          };
          added.push(link);
          room.exits[dir] = link.id;
          report.exits += 1;
        }
        if (missing.length > 0) change.exits = missing;
        if (change.title || change.description || change.exits) report.changes.push(change);
      }
    }
  }
  out.links.push(...added);
  report.unknown = Object.keys(audit.rooms).filter((id) => !found.has(id)).length;
  return { map: out, report, history };
}
