/**
 * Which room is the player in, and how sure is that? The game's room data carries a title and an exit list but no room number, and many
 * rooms print the same text, so one view is rarely enough. This follows the player: it keeps a set of candidate rooms with weights and,
 * on each arrival, follows the exit the player took from each candidate and keeps what still fits what the game showed.
 *
 * Every arrival gives `rooms` (id and confidence 0..1, best first). `sure` means exactly one candidate at a confidence of at least
 * `SURE_CONFIDENCE`. The numbers are choices, not measurements: neither the game nor the map has room numbers to check them against.
 *
 * Following a link does not make the position sure in two cases, chosen from a replay of the owner's play:
 *  - the view did not change: the move may have led to an identical neighbour, or the game may only have repeated the room it was in;
 *  - `MANY_LOOK_ALIKES` or more matching rooms print the same exits (and the same description, when the game printed one): in a run of
 *    look-alikes the imported links are often wrong.
 * The candidates and their weights are the same either way; only how far they are believed differs.
 *
 * Pure. The caller supplies the rooms of the map with the arriving title, and looks up map links and the player's own walked links.
 * Candidates are never merged, and what a room holds (creatures, objects, people) is never used to tell rooms apart.
 */

import { DIRECTIONS, type Direction, type LinkState } from '../schema.js';

/** A map room whose title is the one the game showed. */
export interface LocatorMatch {
  id: string;
  exits: readonly Direction[];
  description?: string;
}

export interface LocatorView {
  exits: readonly Direction[];
  /** The description the game printed, when it was read. */
  description?: string;
  /** The movement command that led here, when one is known (not for follow, flee, recall, a portal, or after darkness). */
  move: Direction | null;
  /** False when the room data is the same as the previous view's (a `look`, a prompt, or an identical neighbour). */
  changed: boolean;
}

export interface LocatorLookups {
  /** The map's link for an exit, when it says where the exit goes. */
  link(from: string, dir: Direction): { to: string; state: LinkState } | undefined;
  /** Where the player's own walking showed the exit to go. */
  learned(from: string, dir: Direction): string | undefined;
}

export interface LocatorCandidate {
  id: string;
  weight: number;
}

export interface LocatorState {
  candidates: readonly LocatorCandidate[];
  /** How far the chain of moves behind the candidates is believed, 0..1. */
  trust: number;
}

export type LocatorKind =
  /** No map room fits: the position is lost. */
  | 'none'
  /** Only one map room fits the view. */
  | 'unique'
  /** The candidates come from following the previous ones. */
  | 'followed'
  /** The candidates come from the view alone. */
  | 'matched'
  /** Nothing moved and nothing changed. */
  | 'unchanged';

export interface LocatedRoom {
  id: string;
  confidence: number;
}

export interface LocatorResult {
  kind: LocatorKind;
  /** Best first; rooms of equal confidence keep the order of the matches given. */
  rooms: LocatedRoom[];
  sure: boolean;
  /** A move was made from known candidates and none of their exits led to a matching room. */
  contradicted: boolean;
}

export const EMPTY_LOCATOR_STATE: LocatorState = { candidates: [], trust: 0 };

export const FIT_EQUAL = 1;
/** One exit set contains the other: a hidden or closed door, or a map that is out of date. */
export const FIT_SUBSET = 0.35;
export const FIT_OTHER = 0.1;
export const LEARNED_LINK_TRUST = 1;
export const LINK_TRUST: Readonly<Record<LinkState, number>> = {
  confirmed: 1,
  candidate: 0.9,
  conflict: 0.5,
  'unknown-target': 0,
};
/** A previous candidate that still matches after a move whose view did not change (a refresh, or an identical neighbour). */
export const KEEP_WEIGHT = 0.2;
export const TRUST_STEP = 0.2;
export const CONFLICT_TRUST_FACTOR = 0.7;
export const NO_MOVE_TRUST_CAP = 0.8;
/** Below what "sure" needs: the view did not change, or too many rooms look the same for a link to settle which one it is. */
export const UNSETTLED_TRUST_CAP = 0.8;
/** This many matching rooms with the exits shown count as too many look-alikes. */
export const MANY_LOOK_ALIKES = 6;
export const CONTRADICTION_TRUST = 0.6;
export const INEXACT_UNIQUE_TRUST = 0.6;
export const INEXACT_CONFIDENCE = 0.6;
export const SURE_CONFIDENCE = 0.95;
/** Descriptions are compared whole, and failing that by this many characters from the start. */
export const DESCRIPTION_PREFIX = 100;

export function exitFit(seen: readonly Direction[], known: readonly Direction[]): number {
  const a = new Set(seen);
  const b = new Set(known);
  const aInB = [...a].every((d) => b.has(d));
  const bInA = [...b].every((d) => a.has(d));
  if (aInB && bInA) return FIT_EQUAL;
  return aInB || bInA ? FIT_SUBSET : FIT_OTHER;
}

function normalizeDescription(text: string | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** The matches carrying the printed description; all of them when none does. */
function byDescription(matches: readonly LocatorMatch[], description: string | undefined): readonly LocatorMatch[] {
  const wanted = normalizeDescription(description);
  if (wanted === '') return matches;
  const whole = matches.filter((m) => normalizeDescription(m.description) === wanted);
  if (whole.length > 0) return whole;
  const start = wanted.slice(0, DESCRIPTION_PREFIX);
  const prefix = matches.filter((m) => normalizeDescription(m.description).slice(0, DESCRIPTION_PREFIX) === start);
  return prefix.length > 0 ? prefix : matches;
}

interface Gain {
  gain: number;
  /** The largest single contribution, and whether it came through a link in conflict. */
  best: number;
  viaConflict: boolean;
}

function add(gains: Map<string, Gain>, id: string, amount: number, viaConflict: boolean): void {
  const entry = gains.get(id) ?? { gain: 0, best: 0, viaConflict: false };
  entry.gain += amount;
  if (amount > entry.best) {
    entry.best = amount;
    entry.viaConflict = viaConflict;
  }
  gains.set(id, entry);
}

/** Where one exit of a room leads: the player's own walk wins over the map. */
function follow(
  lookups: LocatorLookups,
  from: string,
  dir: Direction,
): { to: string; trust: number; conflict: boolean } | undefined {
  const learned = lookups.learned(from, dir);
  if (learned !== undefined) return { to: learned, trust: LEARNED_LINK_TRUST, conflict: false };
  const link = lookups.link(from, dir);
  return link === undefined
    ? undefined
    : { to: link.to, trust: LINK_TRUST[link.state], conflict: link.state === 'conflict' };
}

/** What the previous candidates say about the matching rooms, when they say anything. */
function followed(
  state: LocatorState,
  view: LocatorView,
  matching: ReadonlySet<string>,
  lookups: LocatorLookups,
): Map<string, Gain> {
  const gains = new Map<string, Gain>();
  for (const previous of state.candidates) {
    if (view.move !== null) {
      const step = follow(lookups, previous.id, view.move);
      if (step && matching.has(step.to) && step.trust > 0)
        add(gains, step.to, previous.weight * step.trust, step.conflict);
      if (!view.changed && matching.has(previous.id)) add(gains, previous.id, previous.weight * KEEP_WEIGHT, false);
    } else if (view.changed) {
      // moved without a typed direction: any linked room that fits could be the one
      const linked = new Set<string>();
      for (const dir of DIRECTIONS) {
        const step = follow(lookups, previous.id, dir);
        if (step && matching.has(step.to)) linked.add(step.to);
      }
      for (const id of linked) add(gains, id, previous.weight / linked.size, false);
    }
  }
  return gains;
}

function result(
  kind: LocatorKind,
  candidates: LocatorCandidate[],
  trust: number,
  fits: ReadonlyMap<string, number>,
  contradicted = false,
): { state: LocatorState; result: LocatorResult } {
  const rooms = candidates
    .map(({ id, weight }) => ({
      id,
      confidence: weight * trust * (fits.get(id) === FIT_EQUAL ? 1 : INEXACT_CONFIDENCE),
    }))
    .sort((a, b) => b.confidence - a.confidence);
  return {
    state: { candidates, trust },
    result: { kind, rooms, sure: rooms.length === 1 && rooms[0].confidence >= SURE_CONFIDENCE, contradicted },
  };
}

function normalized(entries: { id: string; weight: number }[]): LocatorCandidate[] {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  return entries.map((e) => ({ id: e.id, weight: e.weight / total }));
}

/**
 * One arrival. `matches` are the map rooms with the title the game showed (never rooms of another title). The state returned is the
 * input of the next arrival; the one given is not changed.
 */
export function locate(
  state: LocatorState,
  view: LocatorView,
  matches: readonly LocatorMatch[],
  lookups: LocatorLookups,
): { state: LocatorState; result: LocatorResult } {
  const pool = byDescription(matches, view.description);
  const fits = new Map(pool.map((m) => [m.id, exitFit(view.exits, m.exits)] as const));

  if (pool.length === 0) {
    return { state: EMPTY_LOCATOR_STATE, result: { kind: 'none', rooms: [], sure: false, contradicted: false } };
  }
  if (pool.length === 1) {
    const only = pool[0].id;
    return result('unique', [{ id: only, weight: 1 }], fits.get(only) === FIT_EQUAL ? 1 : INEXACT_UNIQUE_TRUST, fits);
  }

  if (view.move === null && !view.changed) {
    const still = state.candidates.filter((c) => fits.has(c.id));
    if (still.length > 0) return result('unchanged', normalized([...still]), state.trust, fits);
  }

  const gains = followed(state, view, new Set(fits.keys()), lookups);
  if (gains.size > 0) {
    const entries = pool
      .filter((m) => gains.has(m.id))
      .map((m) => ({ id: m.id, weight: (gains.get(m.id) as Gain).gain * (fits.get(m.id) as number) }));
    const candidates = normalized(entries);
    const top = candidates.reduce((best, c) => (c.weight > best.weight ? c : best));
    let trust = Math.min(1, state.trust + TRUST_STEP);
    const alike = pool.filter((m) => fits.get(m.id) === FIT_EQUAL).length;
    if (!view.changed || alike >= MANY_LOOK_ALIKES) trust = Math.min(trust, UNSETTLED_TRUST_CAP);
    if ((gains.get(top.id) as Gain).viaConflict) trust *= CONFLICT_TRUST_FACTOR;
    if (view.move === null) trust = Math.min(trust, NO_MOVE_TRUST_CAP);
    return result('followed', candidates, trust, fits);
  }

  const bestFit = Math.max(...fits.values());
  const best = pool.filter((m) => fits.get(m.id) === bestFit);
  const contradicted = view.move !== null && state.candidates.length > 0;
  return result(
    'matched',
    normalized(best.map((m) => ({ id: m.id, weight: 1 }))),
    contradicted ? CONTRADICTION_TRUST : 1,
    fits,
    contradicted,
  );
}
