// One card from several fights. Both numbers are maxima: a fight seen only in part, or a copy that dies quickly, is small and
// cannot raise either. Healing is what inflates a fight, so a fight far above the rest is set aside unless another agrees.

import { BAND_WEIGHTS } from './bands.js';
import type { Fight } from './extract.js';
import {
  AGREE_WITHIN,
  DECOY_BELOW,
  DECOY_NEEDS_LARGER,
  MIN_FIGHTS_TO_FLAG,
  OUTLIER_FACTOR,
  OUTLIER_HIGH_HP,
  OUTLIER_LOW_HP,
} from './limits.js';

type Defeat = Fight & { lo: number };

export interface FlaggedFight {
  lo: number;
  hi: number | null;
  reason: 'low' | 'high';
}

/** The whole life the condition bands imply: the middle half of the readings and their middle. */
export interface BaseLife {
  low: number;
  likely: number;
  high: number;
  readings: number;
  /** Readings left out as likely images or decoys; absent when none were. */
  decoys?: number;
}

export interface Card {
  name: string;
  /** null: never seen defeated (the card then rests on `base`). */
  low: number | null;
  /** null: no fight says where the life ends. */
  high: number | null;
  fights: number;
  used: number;
  flagged: FlaggedFight[];
  fewFights: boolean;
  /** null: no fight saw a condition band from one end to the other. */
  base: BaseLife | null;
  /** Damage taken, healing included: nine defeats in ten took less than `typical` (null without a defeat); `most` counts every fight. */
  absorbed: { typical: number | null; most: number };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Readings from the bands where less healing happens count for more. */
function baseLife(fights: readonly Fight[]): BaseLife | null {
  const all = fights.flatMap((fight) => fight.bands).sort((a, b) => a[1] - b[1]);
  if (all.length === 0) return null;
  const larger = all.filter(([, life]) => life >= DECOY_BELOW);
  const readings = larger.length >= DECOY_NEEDS_LARGER ? larger : all;
  const decoys = all.length - readings.length;
  const total = readings.reduce((sum, [band]) => sum + BAND_WEIGHTS[band], 0);
  const at = (share: number): number => {
    let seen = 0;
    return readings.find(([band]) => (seen += BAND_WEIGHTS[band]) >= share * total)![1];
  };
  return { low: at(0.25), likely: at(0.5), high: at(0.75), readings: readings.length, ...(decoys > 0 ? { decoys } : {}) };
}

type Bounds = Pick<Card, 'low' | 'high' | 'fights' | 'used' | 'flagged' | 'fewFights'>;

/** The bounds that the defeats give; a fight far above the rest is set aside. */
function boundsFrom(unique: readonly Defeat[]): Bounds {
  if (unique.length === 0) return { low: null, high: null, fights: 0, used: 0, flagged: [], fewFights: true };
  const fewFights = unique.length < MIN_FIGHTS_TO_FLAG;

  const highs = unique.flatMap((fight) => (fight.hi === null ? [] : [fight.hi]));
  const midLow = median(unique.map((fight) => fight.lo));
  const midHigh = highs.length > 0 ? median(highs) : 0;
  const reasonFor = (fight: Defeat): FlaggedFight['reason'] | null => {
    if (fewFights) return null;
    if (fight.lo > OUTLIER_FACTOR * midLow && fight.lo > OUTLIER_LOW_HP) return 'low';
    if (fight.hi !== null && fight.hi > OUTLIER_FACTOR * midHigh && fight.hi > OUTLIER_HIGH_HP) return 'high';
    return null;
  };

  const suspects = unique.filter((fight) => reasonFor(fight) !== null);
  const agreed = (fight: Defeat): boolean =>
    suspects.some((other) => other !== fight && Math.abs(other.lo - fight.lo) <= AGREE_WITHIN * Math.max(other.lo, fight.lo));
  const rejected = new Set(suspects.filter((fight) => !agreed(fight)));
  const accepted = unique.filter((fight) => !rejected.has(fight));
  // at least half the fights are at or below the median, so at least one is always accepted
  const known = accepted.flatMap((fight) => (fight.hi === null ? [] : [fight.hi]));

  const low = Math.max(...accepted.map((fight) => fight.lo));
  // a fight with no upper bound can prove more life than every bounded one: those upper bounds are then too small
  const top = known.length > 0 ? Math.max(...known) : null;

  return {
    low,
    high: top !== null && top >= low ? top : null,
    fights: unique.length,
    used: accepted.length,
    flagged: [...rejected].map((fight) => ({ lo: fight.lo, hi: fight.hi, reason: reasonFor(fight)! })),
    fewFights,
  };
}

/** The fights of one name; the same fight read twice counts once. Null when there is none. */
export function combineFights(fights: readonly Fight[]): Card | null {
  const unique = [...new Map(fights.map((fight) => [fight.fingerprint, fight])).values()];
  if (unique.length === 0) return null;
  const defeats = unique.filter((fight): fight is Defeat => fight.lo !== null);
  return {
    name: unique[0].name,
    ...boundsFrom(defeats),
    base: baseLife(unique),
    absorbed: absorbedBy(defeats, unique),
  };
}

function absorbedBy(defeats: readonly Fight[], all: readonly Fight[]): Card['absorbed'] {
  const sorted = defeats.map((fight) => fight.absorbed).sort((a, b) => a - b);
  return {
    typical: sorted.length > 0 ? sorted[Math.ceil(0.9 * sorted.length) - 1] : null,
    most: Math.max(...all.map((fight) => fight.absorbed)),
  };
}
