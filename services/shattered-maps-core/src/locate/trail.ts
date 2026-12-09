/**
 * The last rooms moved through, and what they say about where the player is now. When one arrival is not enough, the trail is matched forward
 * through the map's links: only the rooms that the whole run of moves and views can have led to are left. Pure.
 *
 * Everything is bounded (steps kept, rooms per step, rooms followed, link lookups), and over a bound there is no answer rather than a partial
 * one: dropping rooms to stay under a bound could drop the true one and leave a wrong room looking certain.
 */

import type { Direction } from '../schema.js';
import { viewFingerprint } from './fingerprint.js';

export const TRAIL_MAX = 20;
/** A step with more rooms that fit than this says too little to start from or to filter by. */
export const MAX_STEP_IDS = 64;

export interface TrailStep {
  /** The move that led here; null only on the first step of a trail. */
  move: Direction | null;
  /** The view was the same as the one before, so the player may not have moved. */
  stay: boolean;
  /** The rooms of the title that fit what was shown; null when there are too many to say. */
  ids: readonly string[] | null;
  /** What was shown, for learning once the room is known. */
  exits: readonly Direction[];
  description?: string;
}

export interface TrailRules {
  /** One step that does not fit is allowed in this many (a room that changed, a door). */
  missEvery: number;
  /** What such a step costs. */
  missCost: number;
  /** A previous room that may still be the one after an unchanged view. */
  keepWeight: number;
  maxWork: number;
  maxBeam: number;
}

/** Where one exit leads and how far that is believed. */
export type TrailFollow = (from: string, dir: Direction) => { to: string; trust: number } | undefined;

export interface TrailAnswer {
  /** The rooms the trail can have ended in, with their share of the weight. */
  weights: Map<string, number>;
  /** How many moves it followed. */
  steps: number;
  /** Every room left needed the last step to be one that did not fit. */
  lastMissed: boolean;
}

export interface Reanchored {
  /** Null when the trail says nothing: no start, no room left, or a bound was met. */
  answer: TrailAnswer | null;
  capped: boolean;
  /** Link lookups made. */
  work: number;
}

export function pushStep(trail: readonly TrailStep[], step: TrailStep): TrailStep[] {
  return [...trail.slice(-(TRAIL_MAX - 1)), step];
}

interface Path {
  weight: number;
  /** The step of the latest miss on the way here (the most lenient of the ways). */
  missedAt: number;
}

function add(beam: Map<string, Path>, id: string, weight: number, missedAt: number): void {
  const path = beam.get(id);
  if (!path) beam.set(id, { weight, missedAt });
  else {
    path.weight += weight;
    path.missedAt = Math.min(path.missedAt, missedAt);
  }
}

/** Follows the trail forward from the earliest step within `depth` moves that names its rooms. */
export function reanchor(
  trail: readonly TrailStep[],
  follow: TrailFollow,
  rules: Readonly<TrailRules>,
  depth: number,
): Reanchored {
  const last = trail.length - 1;
  let start = Math.max(0, last - depth);
  while (start < last && trail[start].ids === null) start += 1;
  const none = (capped: boolean, work: number): Reanchored => ({ answer: null, capped, work });
  const first = trail[start]?.ids;
  if (start >= last || !first) return none(false, 0);

  let work = 0;
  let beam = new Map<string, Path>(first.map((id) => [id, { weight: 1, missedAt: -Infinity }]));
  for (let i = start + 1; i <= last; i += 1) {
    const step = trail[i];
    const ids = step.ids === null ? null : new Set(step.ids);
    const next = new Map<string, Path>();
    for (const [room, path] of beam) {
      work += 1;
      if (work > rules.maxWork) return none(true, work);
      const to = follow(room, step.move as Direction);
      if (to && to.trust > 0) {
        if (ids === null || ids.has(to.to)) add(next, to.to, path.weight * to.trust, path.missedAt);
        else if (i - path.missedAt >= rules.missEvery) add(next, to.to, path.weight * to.trust * rules.missCost, i);
      }
      if (step.stay && (ids === null || ids.has(room))) add(next, room, path.weight * rules.keepWeight, path.missedAt);
    }
    if (next.size === 0) return none(false, work);
    if (next.size > rules.maxBeam) return none(true, work);
    beam = next;
  }
  const total = [...beam.values()].reduce((sum, path) => sum + path.weight, 0);
  return {
    answer: {
      weights: new Map([...beam].map(([id, path]) => [id, path.weight / total])),
      steps: last - start,
      lastMissed: [...beam.values()].every((path) => path.missedAt === last),
    },
    capped: false,
    work,
  };
}

export interface PinnedStep {
  room: string;
  step: TrailStep;
}

/**
 * The rooms the earlier steps must have been in, now that the room of the last one is known: back for as long as exactly one room of the step
 * before leads there. Oldest first, the last step included.
 */
export function pinBack(trail: readonly TrailStep[], end: string, follow: TrailFollow): PinnedStep[] {
  if (trail.length === 0) return [];
  const pinned: PinnedStep[] = [{ room: end, step: trail[trail.length - 1] }];
  let room = end;
  for (let i = trail.length - 1; i > 0; i -= 1) {
    const { move, stay } = trail[i];
    const before = trail[i - 1];
    if (before.ids === null || move === null) break;
    const from = before.ids.filter((id) => follow(id, move)?.to === room || (stay && id === room));
    if (from.length !== 1) break;
    room = from[0];
    pinned.unshift({ room, step: before });
  }
  return pinned;
}

/** The share of an area's rooms that look like another of its rooms: same title, same exits, same start of the description. */
export function lookAlikeShare(rooms: readonly { title: string; mask: number; description?: string }[]): number {
  if (rooms.length === 0) return 0;
  const looks = rooms.map((room) => {
    const print = viewFingerprint(room);
    return `${room.title.trim().toLowerCase()}|${print.mask}|${print.start ?? ''}`;
  });
  const count = new Map<string, number>();
  for (const look of looks) count.set(look, (count.get(look) ?? 0) + 1);
  return looks.filter((look) => (count.get(look) as number) > 1).length / looks.length;
}

/** How many moves back are worth following in an area: the more of its rooms look alike, the more. */
export function trailDepth(share: number): number {
  if (share < 0.05) return 4;
  return share < 0.25 ? 8 : 16;
}
