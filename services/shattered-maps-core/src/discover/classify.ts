// services/shattered-maps-core/src/discover/classify.ts
//
// Is the room the player stands in a room the map knows? Pure: a view of the room, the room just left and the exit taken, and a map index in
// (the world's own map, published and personal laid together by the caller); a finding out. It never writes and never names a world: the
// caller hands it one world's map, so a DSL room can never be matched to a Simulacrum view or the other way round.
//
// Findings (the owner's first case is `new-exit`; `edge` and `unknown` are the "new area" signs):
//   known      the room is one the map holds (matched by the link taken, else by a unique title nested with its exits)
//   new-exit   a known room whose view shows exits the map does not have
//   mismatch   the map says the exit taken leads to another room than the one shown (a changed or wrong link)
//   edge       arrived by an exit the map has no target for (a stub or an undeclared exit) onto a title no room of the map has
//   unknown    a title no room of the map has, with no known room to anchor it (a first view, a recall, a portal)
//   ambiguous  several rooms fit (the title repeats): never guessed as new
//   dark       no title was read: no finding

import { DIRECTIONS, type Direction, type Link, type Room } from '../schema.js';
import { type MapIndex, type RoomLocation, resolveAlias } from '../hierarchy.js';
import { normalizeTitle, roomTitleKeys } from '../identity.js';

export interface DiscoverView {
  /** The room's title as the player reads it; empty when it could not be read (dark, brief mode collapsed). */
  title: string;
  /** The exits the view showed. */
  exits: readonly Direction[];
  sector?: string;
}

export interface DiscoverInput {
  index: MapIndex;
  view: DiscoverView;
  /** The room the player was in (a room id of `index`) and the exit taken to get here, when the walker came by one and was sure where it was. */
  arrivedBy?: { from: string; dir: Direction } | null;
}

export const CONFIDENCE = {
  /** Matched by the link taken, and the title agrees. */
  link: 0.9,
  /** A single room of the whole map has the title and its exits nest with the view. */
  uniqueTitle: 0.6,
  /** Arrived from a known room by an exit the map cannot resolve, onto a title nothing in the map has. */
  edge: 0.85,
  /** No anchor: a title nothing has, but we do not know where we came from. */
  unknown: 0.4,
} as const;

export type Finding =
  | { kind: 'known'; roomId: string; areaId: string; confidence: number; reason: 'link' | 'title' }
  | { kind: 'new-exit'; roomId: string; areaId: string; dirs: Direction[]; confidence: number; reason: 'link' | 'title' }
  | { kind: 'mismatch'; roomId: string; shownTitle: string; expectedTitle: string; confidence: number }
  | { kind: 'edge'; from: string; dir: Direction; areaId: string; confidence: number }
  | { kind: 'unknown'; confidence: number }
  | { kind: 'ambiguous'; candidates: string[]; confidence: 0 }
  | { kind: 'dark'; confidence: 0 };

function knownExits(room: Room): Direction[] {
  return DIRECTIONS.filter((d) => room.exits[d] !== undefined);
}

function nested(known: readonly Direction[], seen: readonly Direction[]): boolean {
  const a = new Set(known);
  const b = new Set(seen);
  return [...a].every((d) => b.has(d)) || [...b].every((d) => a.has(d));
}

/** Every live room of the map by normalised title. */
export function titleIndex(index: MapIndex): Map<string, RoomLocation[]> {
  const out = new Map<string, RoomLocation[]>();
  for (const loc of index.rooms.values()) {
    if (loc.room.aliasOf !== undefined) continue;
    for (const key of roomTitleKeys(loc.room)) {
      const list = out.get(key);
      if (list) list.push(loc);
      else out.set(key, [loc]);
    }
  }
  return out;
}

function linkTaken(index: MapIndex, arrivedBy: { from: string; dir: Direction }): Link | undefined {
  const from = index.rooms.get(arrivedBy.from);
  const id = from?.room.exits[arrivedBy.dir];
  return id === undefined ? undefined : index.links.get(id);
}

function newExitsOf(room: Room, seen: readonly Direction[]): Direction[] {
  const have = new Set(knownExits(room));
  return seen.filter((d) => !have.has(d));
}

function known(index: MapIndex, loc: RoomLocation, view: DiscoverView, reason: 'link' | 'title'): Finding {
  const confidence = reason === 'link' ? CONFIDENCE.link : CONFIDENCE.uniqueTitle;
  const dirs = newExitsOf(loc.room, view.exits);
  return dirs.length > 0
    ? { kind: 'new-exit', roomId: loc.room.id, areaId: loc.areaId, dirs, confidence, reason }
    : { kind: 'known', roomId: loc.room.id, areaId: loc.areaId, confidence, reason };
}

/** `titles` is `titleIndex(index)`; pass it when classifying many views against one map. */
export function classifyView(input: DiscoverInput, titles: Map<string, RoomLocation[]> = titleIndex(input.index)): Finding {
  const { index, view, arrivedBy } = input;
  const title = normalizeTitle(view.title);
  if (title === '') return { kind: 'dark', confidence: 0 };

  const taken = arrivedBy ? linkTaken(index, arrivedBy) : undefined;
  const target = taken && taken.to !== null && taken.state !== 'conflict' ? resolveAlias(index, taken.to) : null;
  const targetLoc = target === null ? undefined : index.rooms.get(target);

  if (targetLoc) {
    if (roomTitleKeys(targetLoc.room).includes(title)) return known(index, targetLoc, view, 'link');
    // The map says the exit leads to a room with another title. If the shown title is a room the map has elsewhere, it is a changed link; if nothing has
    // it, it is a new place beyond a wrong link. Either way the link is not trusted.
    return { kind: 'mismatch', roomId: targetLoc.room.id, shownTitle: view.title.trim(), expectedTitle: targetLoc.room.title, confidence: CONFIDENCE.link };
  }

  const candidates = titles.get(title) ?? [];
  const fits = candidates.filter((c) => nested(knownExits(c.room), view.exits));
  if (fits.length === 1) return known(index, fits[0], view, 'title');
  if (fits.length > 1) return { kind: 'ambiguous', candidates: fits.map((c) => c.room.id).sort(), confidence: 0 };
  // A title the map has, but with exits that do not nest, is the same place showing something else (a door, a hidden exit): not a new area.
  if (candidates.length > 0) return { kind: 'ambiguous', candidates: candidates.map((c) => c.room.id).sort(), confidence: 0 };

  // Nothing in the map has this title.
  if (arrivedBy) {
    const from = index.rooms.get(arrivedBy.from);
    if (from) return { kind: 'edge', from: arrivedBy.from, dir: arrivedBy.dir, areaId: from.areaId, confidence: CONFIDENCE.edge };
  }
  return { kind: 'unknown', confidence: CONFIDENCE.unknown };
}

/**
 * The exits of a known room the map cannot resolve: a link with no target, or an exit in the view that has no slot at all. These are the places the
 * mapped world ends; an explorer starts from them.
 */
export function frontierExits(index: MapIndex, roomId: string, seen: readonly Direction[]): Direction[] {
  const loc = index.rooms.get(roomId);
  if (!loc) return [];
  return DIRECTIONS.filter((d) => {
    if (!seen.includes(d)) return false;
    const id = loc.room.exits[d];
    if (id === undefined) return true;
    const link = index.links.get(id);
    return link === undefined || link.to === null || link.state === 'unknown-target';
  });
}
