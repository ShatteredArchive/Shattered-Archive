/**
 * Which room is the player in, and how sure is that? The game's room data carries a title and an exit list but no room number, and many
 * rooms print the same text, so one view is rarely enough. This follows the player: it keeps a set of candidate rooms with weights and,
 * on each arrival, follows the exit the player took from each candidate and keeps what still fits what the game showed.
 *
 * Every arrival gives `rooms` (id and confidence 0..1, best first). `sure` means the likeliest room has a confidence of at least
 * `SURE_CONFIDENCE`; a few unlikely rooms may be listed behind it. The numbers (`LocatorRules`) are choices, not measurements: neither the game nor the map has room numbers to check them against.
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
import { exitMask, hashText, normalizeDescription } from './fingerprint.js';
import { MAX_STEP_IDS, pushStep, reanchor, type TrailFollow, type TrailStep } from './trail.js';

/** A map room whose title is the one the game showed. */
export interface LocatorMatch {
  id: string;
  exits: readonly Direction[];
  description?: string;
  /** Other exit lists this room has shown, and how much each is believed. */
  variants?: readonly { mask: number; weight: number }[];
  /** Other descriptions this room has printed (a season, a rebuilt room), as `hashText`, and how much each is believed. */
  texts?: readonly { hash: number; weight: number }[];
}

export interface LocatorView {
  exits: readonly Direction[];
  /** The description the game printed, when it was read. */
  description?: string;
  /** The movement command that led here, when one is known (not for follow, flee, recall, a portal, or after darkness). */
  move: Direction | null;
  /** False when the room data is the same as the previous view's (a `look`, a prompt, or an identical neighbour). */
  changed: boolean;
  /** Another arrival is already waiting: the trail is kept but not followed for this one. */
  hurried?: boolean;
}

export interface LocatorLookups {
  /** The map's link for an exit, when it says where the exit goes. */
  link(from: string, dir: Direction): { to: string; state: LinkState } | undefined;
  /** Where the player's own walking showed the exit to go. */
  learned(from: string, dir: Direction): string | undefined;
  /** How many moves back to follow among these rooms. Without it no trail is kept. */
  depthFor?(roomIds: readonly string[]): number;
  /** The kind of the part of the area a room is in: links are not followed through one that shuffles. */
  kindOf?(roomId: string): string | undefined;
}

export interface LocatorCandidate {
  id: string;
  weight: number;
}

export interface LocatorState {
  candidates: readonly LocatorCandidate[];
  /** How far the chain of moves behind the candidates is believed, 0..1. */
  trust: number;
  /** The last arrivals, oldest first; only with `depthFor`. */
  trail?: readonly TrailStep[];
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
  /** The trail gave this answer. */
  refined?: boolean;
  /** The trail met one of its bounds, so the answer is the quick one. */
  capped?: boolean;
}

export const EMPTY_LOCATOR_STATE: LocatorState = { candidates: [], trust: 0 };

/** The numbers that decide where the player is, in one object so a replay can try others. Change one only with a replay table. */
export interface LocatorRules {
  fitEqual: number;
  /** One exit set contains the other: a hidden or closed door, or a map that is out of date. */
  fitSubset: number;
  fitOther: number;
  learnedLinkTrust: number;
  linkTrust: Readonly<Record<LinkState, number>>;
  /** A previous candidate that still matches after a move whose view did not change (a refresh, or an identical neighbour). */
  keepWeight: number;
  trustStep: number;
  conflictTrustFactor: number;
  noMoveTrustCap: number;
  /** Below what "sure" needs: the view did not change, or too many rooms look the same for a link to settle which one it is. */
  unsettledTrustCap: number;
  /** This many matching rooms with the exits shown count as too many look-alikes. */
  manyLookAlikes: number;
  contradictionTrust: number;
  inexactUniqueTrust: number;
  inexactConfidence: number;
  sureConfidence: number;
  /** Descriptions are compared whole, and failing that by this many characters from the start. */
  descriptionPrefix: number;
  /** How heavy an exit list seen before must be to count as the room's own. */
  variantTrust: number;
  /** A room followed to with less than this share of the weight is dropped (the likeliest never is). */
  pruneWeight: number;
  /** One step of the trail that does not fit is allowed in this many, at the cost below. */
  missEvery: number;
  missCost: number;
  /** Moves the trail must have followed before its answer is believed. */
  trailConfirm: number;
  /** Bounds of one re-anchor: link lookups, and rooms followed at once. */
  maxWork: number;
  maxBeam: number;
}

export const DEFAULT_RULES: Readonly<LocatorRules> = {
  fitEqual: 1,
  fitSubset: 0.35,
  fitOther: 0.1,
  learnedLinkTrust: 1,
  linkTrust: { confirmed: 1, candidate: 0.9, conflict: 0.5, 'unknown-target': 0 },
  keepWeight: 0.2,
  trustStep: 0.2,
  conflictTrustFactor: 0.7,
  noMoveTrustCap: 0.8,
  unsettledTrustCap: 0.8,
  manyLookAlikes: 6,
  contradictionTrust: 0.6,
  inexactUniqueTrust: 0.6,
  inexactConfidence: 0.6,
  sureConfidence: 0.95,
  descriptionPrefix: 100,
  variantTrust: 2,
  pruneWeight: 0.02,
  missEvery: 6,
  missCost: 0.01,
  trailConfirm: 3,
  maxWork: 4000,
  maxBeam: 64,
};

export const FIT_EQUAL = DEFAULT_RULES.fitEqual;
export const FIT_SUBSET = DEFAULT_RULES.fitSubset;
export const FIT_OTHER = DEFAULT_RULES.fitOther;
export const LEARNED_LINK_TRUST = DEFAULT_RULES.learnedLinkTrust;
export const LINK_TRUST = DEFAULT_RULES.linkTrust;
export const KEEP_WEIGHT = DEFAULT_RULES.keepWeight;
export const TRUST_STEP = DEFAULT_RULES.trustStep;
export const CONFLICT_TRUST_FACTOR = DEFAULT_RULES.conflictTrustFactor;
export const NO_MOVE_TRUST_CAP = DEFAULT_RULES.noMoveTrustCap;
export const UNSETTLED_TRUST_CAP = DEFAULT_RULES.unsettledTrustCap;
export const MANY_LOOK_ALIKES = DEFAULT_RULES.manyLookAlikes;
export const CONTRADICTION_TRUST = DEFAULT_RULES.contradictionTrust;
export const INEXACT_UNIQUE_TRUST = DEFAULT_RULES.inexactUniqueTrust;
export const INEXACT_CONFIDENCE = DEFAULT_RULES.inexactConfidence;
export const SURE_CONFIDENCE = DEFAULT_RULES.sureConfidence;
export const DESCRIPTION_PREFIX = DEFAULT_RULES.descriptionPrefix;

/** How well the exits shown fit a room: its own, or a list it showed often enough that holds them or is held by them. */
export function exitFit(
  seen: readonly Direction[],
  known: readonly Direction[],
  rules: Readonly<LocatorRules> = DEFAULT_RULES,
  variants?: LocatorMatch['variants'],
): number {
  const a = new Set(seen);
  const b = new Set(known);
  const aInB = [...a].every((d) => b.has(d));
  const bInA = [...b].every((d) => a.has(d));
  if (aInB && bInA) return rules.fitEqual;
  if (!aInB && !bInA) return rules.fitOther;
  const mask = variants === undefined ? 0 : exitMask(seen);
  const trusted = variants?.some((v) => v.mask === mask && v.weight >= rules.variantTrust) === true;
  return trusted ? rules.fitEqual : rules.fitSubset;
}

/** The matches carrying the printed description; all of them when none does. */
function byDescription(
  matches: readonly LocatorMatch[],
  description: string | undefined,
  rules: Readonly<LocatorRules>,
): readonly LocatorMatch[] {
  const wanted = normalizeDescription(description);
  if (wanted === '') return matches;
  const hash = hashText(wanted);
  const whole = matches.filter(
    (m) =>
      normalizeDescription(m.description) === wanted ||
      m.texts?.some((t) => t.hash === hash && t.weight >= rules.variantTrust) === true,
  );
  if (whole.length > 0) return whole;
  const start = wanted.slice(0, rules.descriptionPrefix);
  const prefix = matches.filter((m) => normalizeDescription(m.description).slice(0, rules.descriptionPrefix) === start);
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
  rules: Readonly<LocatorRules>,
): { to: string; trust: number; conflict: boolean } | undefined {
  const learned = lookups.learned(from, dir);
  if (learned !== undefined) return { to: learned, trust: rules.learnedLinkTrust, conflict: false };
  const link = lookups.link(from, dir);
  return link === undefined
    ? undefined
    : { to: link.to, trust: rules.linkTrust[link.state], conflict: link.state === 'conflict' };
}

/** What the previous candidates say about the matching rooms, when they say anything. */
function followed(
  state: LocatorState,
  view: LocatorView,
  matching: ReadonlySet<string>,
  lookups: LocatorLookups,
  rules: Readonly<LocatorRules>,
): Map<string, Gain> {
  const gains = new Map<string, Gain>();
  for (const previous of state.candidates) {
    if (view.move !== null) {
      const step = follow(lookups, previous.id, view.move, rules);
      if (step && matching.has(step.to) && step.trust > 0)
        add(gains, step.to, previous.weight * step.trust, step.conflict);
      if (!view.changed && matching.has(previous.id))
        add(gains, previous.id, previous.weight * rules.keepWeight, false);
    } else if (view.changed) {
      // moved without a typed direction: any linked room that fits could be the one
      const linked = new Set<string>();
      for (const dir of DIRECTIONS) {
        const step = follow(lookups, previous.id, dir, rules);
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
  rules: Readonly<LocatorRules>,
  contradicted = false,
): { state: LocatorState; result: LocatorResult } {
  const rooms = candidates
    .map(({ id, weight }) => ({
      id,
      confidence: weight * trust * (fits.get(id) === rules.fitEqual ? 1 : rules.inexactConfidence),
    }))
    .sort((a, b) => b.confidence - a.confidence);
  return {
    state: { candidates, trust },
    result: { kind, rooms, sure: rooms[0].confidence >= rules.sureConfidence, contradicted },
  };
}

/** Without the rooms that carry next to nothing of the weight, so a long tail of unlikely rooms does not live on. */
function pruned(entries: LocatorCandidate[], share: number): LocatorCandidate[] {
  const least = share * entries.reduce((sum, e) => sum + e.weight, 0);
  const heaviest = Math.max(...entries.map((e) => e.weight));
  return entries.filter((e) => e.weight >= least || e.weight === heaviest);
}

function normalized(entries: { id: string; weight: number }[]): LocatorCandidate[] {
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  return entries.map((e) => ({ id: e.id, weight: e.weight / total }));
}

/** The only room the title (and the description, when printed) leaves. Only here do a room's variants count. */
function unique(
  view: LocatorView,
  only: LocatorMatch,
  rules: Readonly<LocatorRules>,
): { state: LocatorState; result: LocatorResult } {
  const fit = exitFit(view.exits, only.exits, rules, only.variants);
  const candidate = [{ id: only.id, weight: 1 }];
  const exact = new Map([[only.id, rules.fitEqual]]);
  if (fit === rules.fitEqual) return result('unique', candidate, 1, exact, rules);
  return result('unique', candidate, rules.inexactUniqueTrust, new Map([[only.id, fit]]), rules);
}

/** Parts of an area whose links change: nothing is followed through them. */
const SHUFFLES: ReadonlySet<string> = new Set(['maze', 'teleport', 'loop']);

/** What the trail records of an arrival: the rooms of the title that fit what was shown best. */
function stepOf(view: LocatorView, matches: readonly LocatorMatch[], rules: Readonly<LocatorRules>): TrailStep {
  const pool = byDescription(matches, view.description, rules);
  const fits = pool.map((m) => exitFit(view.exits, m.exits, rules, m.variants));
  const best = Math.max(...fits);
  const ids = pool.filter((_, i) => fits[i] === best).map((m) => m.id);
  return {
    move: view.move,
    stay: !view.changed,
    ids: ids.length > MAX_STEP_IDS ? null : ids,
    exits: view.exits,
    ...(view.description === undefined ? {} : { description: view.description }),
  };
}

/** The trail after this arrival. A move with no direction starts it again, and so does a part of an area that shuffles. */
function trailAfter(
  trail: readonly TrailStep[],
  view: LocatorView,
  matches: readonly LocatorMatch[],
  lookups: LocatorLookups,
  rules: Readonly<LocatorRules>,
): readonly TrailStep[] {
  if (matches.length === 0) return [];
  if (view.move === null && !view.changed) return trail; // nothing moved: the trail has this room already
  if (matches.every((m) => SHUFFLES.has(lookups.kindOf?.(m.id) ?? ''))) return [];
  const step = stepOf(view, matches, rules);
  return view.move === null ? [step] : pushStep(trail, step);
}

/**
 * The quick answer, improved by the trail when it is not sure. A sure arrival only adds its step.
 */
function withTrail(
  quick: { state: LocatorState; result: LocatorResult },
  trail: readonly TrailStep[],
  view: LocatorView,
  matches: readonly LocatorMatch[],
  lookups: LocatorLookups,
  rules: Readonly<LocatorRules>,
): { state: LocatorState; result: LocatorResult } {
  const kept = { state: { ...quick.state, trail }, result: quick.result };
  if ((quick.result.sure && !quick.result.contradicted) || view.hurried === true || trail.length < 2) return kept;

  const follows: TrailFollow = (from, dir) =>
    SHUFFLES.has(lookups.kindOf?.(from) ?? '') ? undefined : follow(lookups, from, dir, rules);
  const depth = (lookups.depthFor as NonNullable<LocatorLookups['depthFor']>)(matches.map((m) => m.id));
  const { answer, capped } = reanchor(trail, follows, rules, depth);
  if (capped) return { state: kept.state, result: { ...quick.result, capped: true } };
  if (!answer) return kept;

  // the room now is one of those with the title shown, whatever the earlier steps allowed
  const entries = matches
    .filter((m) => answer.weights.has(m.id))
    .map((m) => ({ id: m.id, weight: answer.weights.get(m.id) as number }));
  if (entries.length === 0) return kept;
  // an unchanged view on the way may have been an identical neighbour or no move at all: replays showed those trails to be wrong
  // far more often, so they narrow the rooms but never make one sure
  const stayed = trail.slice(-answer.steps).some((step) => step.stay);
  const believed = answer.steps >= rules.trailConfirm && !answer.lastMissed && !stayed;
  const exact = new Map(entries.map((e) => [e.id, rules.fitEqual]));
  const refined = result(
    quick.result.kind,
    normalized(pruned(entries, rules.pruneWeight)),
    believed ? 1 : rules.unsettledTrustCap,
    exact,
    rules,
    quick.result.contradicted,
  );
  // a short trail knows less than the walk behind the quick answer: it only replaces it when it is more certain
  if (quick.result.rooms.length > 0 && refined.result.rooms[0].confidence <= quick.result.rooms[0].confidence)
    return kept;
  return { state: { ...refined.state, trail }, result: { ...refined.result, refined: true } };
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
  rules: Readonly<LocatorRules> = DEFAULT_RULES,
): { state: LocatorState; result: LocatorResult } {
  const quick = quickly(state, view, matches, lookups, rules);
  if (lookups.depthFor === undefined) return quick;
  const trail = trailAfter(state.trail ?? [], view, matches, lookups, rules);
  return withTrail(quick, trail, view, matches, lookups, rules);
}

/** What this arrival and the candidates before it say. */
function quickly(
  state: LocatorState,
  view: LocatorView,
  matches: readonly LocatorMatch[],
  lookups: LocatorLookups,
  rules: Readonly<LocatorRules>,
): { state: LocatorState; result: LocatorResult } {
  const pool = byDescription(matches, view.description, rules);
  const fits = new Map(pool.map((m) => [m.id, exitFit(view.exits, m.exits, rules)] as const));

  if (pool.length === 0) {
    return { state: EMPTY_LOCATOR_STATE, result: { kind: 'none', rooms: [], sure: false, contradicted: false } };
  }
  if (pool.length === 1) return unique(view, pool[0], rules);

  if (view.move === null && !view.changed) {
    const still = state.candidates.filter((c) => fits.has(c.id));
    if (still.length > 0) return result('unchanged', normalized([...still]), state.trust, fits, rules);
  }

  const gains = followed(state, view, new Set(fits.keys()), lookups, rules);
  if (gains.size > 0) {
    const entries = pool
      .filter((m) => gains.has(m.id))
      .map((m) => ({ id: m.id, weight: (gains.get(m.id) as Gain).gain * (fits.get(m.id) as number) }));
    const candidates = normalized(pruned(entries, rules.pruneWeight));
    const top = candidates.reduce((best, c) => (c.weight > best.weight ? c : best));
    let trust = Math.min(1, state.trust + rules.trustStep);
    const alike = pool.filter((m) => fits.get(m.id) === rules.fitEqual).length;
    if (!view.changed || alike >= rules.manyLookAlikes) trust = Math.min(trust, rules.unsettledTrustCap);
    if ((gains.get(top.id) as Gain).viaConflict) trust *= rules.conflictTrustFactor;
    if (view.move === null) trust = Math.min(trust, rules.noMoveTrustCap);
    return result('followed', candidates, trust, fits, rules);
  }

  const bestFit = Math.max(...fits.values());
  const best = pool.filter((m) => fits.get(m.id) === bestFit);
  const contradicted = view.move !== null && state.candidates.length > 0;
  return result(
    'matched',
    normalized(best.map((m) => ({ id: m.id, weight: 1 }))),
    contradicted ? rules.contradictionTrust : 1,
    fits,
    rules,
    contradicted,
  );
}
