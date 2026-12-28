// Where a player's estimated base HP sits among others, and whether it is more than their race and class should reach.
//
// The theoretical max is a perfect-roll character in the crafted set their class likely wears, every training session on HP and
// no other gear, from the server's calculator. Other HP
// gear adds up to OTHER_GEAR_HP and not everyone wears it, so over the max is "unusual" and only beyond that gear is "red".
// This is the owner's own threat list: visibility over proof, but good rolls alone must never show.

import { craftedBonus, likelySet } from './names.js';

/** Readings an estimate needs before it counts as a peer. */
export const SOLID_READINGS = 5;
/** Readings an estimate needs before it can be a red flag. */
export const RED_READINGS = 10;
/** Peers a group needs before anyone is compared with it. */
export const MIN_PEERS = 5;
/** A group whose usual distance from the calculator differs this much from everyone's is flagged for review. */
export const REVIEW_GAP = 300;
export const LEVEL = 51;
/** The most that other gear usually adds beyond crafted armor. Many wear far less. */
export const OTHER_GEAR_HP = 400;

export interface Estimate {
  low: number;
  likely: number;
  high: number;
  readings: number;
}

/** The figure a player is judged at against their expected range: halfway from the low end of the likely band to the likely value. */
export const judged = ({ low, likely }: { low: number; likely: number }): number => Math.round((low + likely) / 2);

/** Level-up and training hit points for one race and class at the player's own level: no gear, no spells. */
export interface Calculated {
  min: number;
  max: number;
  average: number;
}

export interface Subject {
  name: string;
  level?: number;
  race?: string;
  cls?: string;
  sex?: 'male' | 'female';
  hp?: Estimate;
  calc?: Calculated;
}

export type Flag = 'red' | 'unusual' | 'none';
export type Why = 'beyond other gear' | 'whole band over' | 'likely over' | 'swings high';

export interface Theoretical {
  hp: number;
  /** The per-piece crafted bonus assumed. */
  set: number;
}

export type Position = 'low' | 'mid' | 'high';
type By = 'combo' | 'class' | 'race' | 'all';

export interface Assessment {
  name: string;
  likely: number;
  readings: number;
  confidence: 'solid' | 'thin';
  /** null: no theoretical max to compare with. */
  flag: Flag | null;
  why: Why | null;
  theoretical: Theoretical | null;
  /** Among all other players of their level. */
  levelPosition: Position | null;
  /** How many others have the same level, race and class (with enough readings), and where this player sits among them. */
  peers: number;
  peerPosition: Position | null;
}

export interface GroupSummary {
  by: 'class' | 'race';
  group: string;
  players: number;
  /** Red-flagged players and far outliers, left out of the figures below. */
  excluded: number;
  lowest: number;
  thirds: [number, number];
  median: number;
  highest: number;
  /** `min` to `max` is the widest expected range among the players; `gap` is the median distance above the level-up average. */
  calculator: { players: number; min: number; max: number; below: number; inside: number; above: number; gap: number } | null;
  review: boolean;
}

export interface Report {
  usualGap: number | null;
  assessments: Assessment[];
  groups: GroupSummary[];
}

type Solid = Subject & { hp: Estimate };

/** The value `share` of the way up a sorted list, between neighbours where it falls between them. */
export function quantile(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  return Math.round(sorted[below] + (sorted[Math.ceil(at)] - sorted[below]) * (at - below));
}

const sorted = (values: number[]): number[] => values.sort((a, b) => a - b);
const likelies = (subjects: readonly Solid[]): number[] => sorted(subjects.map((subject) => subject.hp.likely));
function keyOf(subject: Subject, by: By): string | undefined {
  if (by === 'all') return 'players';
  if (by === 'class') return subject.cls;
  if (by === 'race') return subject.race;
  return subject.race && subject.cls ? `${subject.race} ${subject.cls}` : undefined;
}

/** The others among `players` who are of this level and in this group. */
const groupOf = <T extends Subject>(subject: Subject, players: readonly T[], by: By): T[] =>
  players.filter(
    (other) => other.name !== subject.name && other.level === subject.level && keyOf(other, by) === keyOf(subject, by),
  );

function positionIn(values: readonly number[], own: number): Position {
  const below = values.filter((value) => value < own).length;
  const equal = values.filter((value) => value === own).length;
  const share = (below + equal / 2) / values.length;
  if (share < 1 / 3) return 'low';
  return share > 2 / 3 ? 'high' : 'mid';
}

/** Gear is taken to be the same at every level, which is generous below 51. */
function theoreticalOf({ cls, calc }: Subject): Theoretical | null {
  return cls && calc ? { hp: calc.max + craftedBonus(cls), set: likelySet(cls) } : null;
}

function judge({ low, likely, high, readings }: Estimate, max: number): { flag: Flag; why: Why | null } {
  const red: Why | null = likely > max + OTHER_GEAR_HP ? 'beyond other gear' : low > max ? 'whole band over' : null;
  if (red && readings >= RED_READINGS) return { flag: 'red', why: red };
  const why: Why | null = red ?? (likely > max ? 'likely over' : high > max + OTHER_GEAR_HP ? 'swings high' : null);
  return { flag: why ? 'unusual' : 'none', why };
}

/** From the lowest a character in their likely set should have to the theoretical max with all the other gear. */
function expectedOf(subject: Subject): { min: number; max: number } | null {
  const theoretical = theoreticalOf(subject);
  if (!theoretical) return null;
  return { min: subject.calc!.min + craftedBonus(subject.cls!), max: theoretical.hp + OTHER_GEAR_HP };
}

function assessOne(subject: Solid, solid: readonly Solid[]): Assessment {
  const known = subject.level !== undefined;
  const level = known ? likelies(groupOf(subject, solid, 'all')) : [];
  const peers = known && keyOf(subject, 'combo') !== undefined ? likelies(groupOf(subject, solid, 'combo')) : [];
  const theoretical = known ? theoreticalOf(subject) : null;
  return {
    name: subject.name,
    likely: subject.hp.likely,
    readings: subject.hp.readings,
    confidence: subject.hp.readings >= SOLID_READINGS ? 'solid' : 'thin',
    ...(theoretical ? judge(subject.hp, theoretical.hp) : { flag: null, why: null }),
    theoretical,
    levelPosition: level.length >= MIN_PEERS ? positionIn(level, subject.hp.likely) : null,
    peers: peers.length,
    peerPosition: peers.length > 0 ? positionIn(peers, subject.hp.likely) : null,
  };
}

function summarise(
  by: 'class' | 'race',
  group: string,
  members: readonly Solid[],
  isRed: (name: string) => boolean,
  usualGap: number | null,
): GroupSummary | null {
  const all = likelies(members);
  const q1 = quantile(all, 0.25);
  const q3 = quantile(all, 0.75);
  const reach = 1.5 * (q3 - q1);
  const kept = members.filter(
    (member) => !isRed(member.name) && member.hp.likely >= q1 - reach && member.hp.likely <= q3 + reach,
  );
  if (kept.length === 0) return null;
  const values = likelies(kept);
  const known = kept.filter((member): member is Solid & { calc: Calculated } => member.calc !== undefined);
  let calculator: GroupSummary['calculator'] = null;
  const ranges = known.flatMap((member) => {
    const range = expectedOf(member);
    return range ? [{ at: judged(member.hp), range }] : [];
  });
  if (known.length > 0) {
    calculator = {
      players: known.length,
      min: Math.min(...ranges.map(({ range }) => range.min)),
      max: Math.max(...ranges.map(({ range }) => range.max)),
      below: ranges.filter(({ at, range }) => at < range.min).length,
      inside: ranges.filter(({ at, range }) => at >= range.min && at <= range.max).length,
      above: ranges.filter(({ at, range }) => at > range.max).length,
      gap: quantile(sorted(known.map((member) => member.hp.likely - member.calc.average)), 0.5),
    };
  }
  // many players off in the same direction points at the recorded figures, not at one player
  let review = false;
  if (calculator && usualGap !== null && calculator.players >= MIN_PEERS) {
    const off = calculator.gap - usualGap;
    const sameSide = known.filter((member) => Math.sign(member.hp.likely - member.calc.average - usualGap) === Math.sign(off));
    review = Math.abs(off) >= REVIEW_GAP && sameSide.length >= (2 / 3) * known.length;
  }
  return {
    by,
    group,
    players: kept.length,
    excluded: members.length - kept.length,
    lowest: values[0],
    thirds: [quantile(values, 1 / 3), quantile(values, 2 / 3)],
    median: quantile(values, 0.5),
    highest: values[values.length - 1],
    calculator,
    review,
  };
}

/** Every player with an estimate, assessed, and each race and class among the solid level 51 ones. */
export function assessAll(subjects: readonly Subject[]): Report {
  const estimated = subjects.filter((subject): subject is Solid => subject.hp !== undefined);
  const solid = estimated.filter((subject) => subject.hp.readings >= SOLID_READINGS);
  const top = solid.filter((subject) => subject.level === LEVEL);
  const gaps = sorted(top.flatMap((subject) => (subject.calc ? [subject.hp.likely - subject.calc.average] : [])));
  const usualGap = gaps.length >= MIN_PEERS ? quantile(gaps, 0.5) : null;
  const assessments = estimated.map((subject) => assessOne(subject, solid));
  const redNames = new Set(assessments.filter((entry) => entry.flag === 'red').map((entry) => entry.name));
  const groups = (['class', 'race'] as const).flatMap((by) => {
    const names = [...new Set(top.flatMap((subject) => keyOf(subject, by) ?? []))].sort();
    return names.flatMap((group) => {
      const members = top.filter((subject) => keyOf(subject, by) === group);
      return summarise(by, group, members, (name) => redNames.has(name), usualGap) ?? [];
    });
  });
  return { usualGap, assessments, groups };
}
