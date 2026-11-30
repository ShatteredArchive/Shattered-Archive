// apps/game-client/src/features/autoleveling/autoleveling-conditions.ts

/**
 * A row's chain of conditions and how it is judged: pure, no engine state. The combat-state and once-per-X limits are not part
 * of the chain; they always apply on their own.
 */

import { MAX_MORE_CONDITIONS, type AutoLevelCondition, type AutoLevelEnemyGate, type AutoLevelVitalsGate } from './autoleveling-types';

/** The fields of a row or an action that make up its chain. */
export interface ConditionSource {
  vitalsGate?: AutoLevelVitalsGate;
  enemyGate?: AutoLevelEnemyGate;
  moreConditions?: readonly AutoLevelCondition[];
  conditionMatch?: 'any';
}

/** What the conditions are read against. */
export interface ConditionReadings {
  /** 0-100; the caller answers 100 while it has no maximum yet. */
  vitalsPct: (stat: AutoLevelVitalsGate['stat']) => number;
  /** The enemy's band floor, or null while no condition line has been seen this fight. */
  enemyBand: number | null;
}

/** The chain in order: `vitalsGate`, `enemyGate`, then `moreConditions`. */
export function conditionsOf(source: ConditionSource): AutoLevelCondition[] {
  return [
    ...(source.vitalsGate ? [{ kind: 'vitals' as const, ...source.vitalsGate }] : []),
    ...(source.enemyGate ? [{ kind: 'enemy' as const, ...source.enemyGate }] : []),
    ...(source.moreConditions ?? []),
  ];
}

/**
 * An edited chain back into the three stored fields: the first condition of each kind goes into its own slot (where a build
 * that does not know `moreConditions` still finds it), the rest keep their order in `moreConditions`. An empty field is
 * undefined, so the caller drops its key.
 */
export function splitConditions(list: readonly AutoLevelCondition[]): Omit<ConditionSource, 'conditionMatch' | 'moreConditions'> & {
  moreConditions?: AutoLevelCondition[];
} {
  // by position, not by identity: two equal conditions may be the same object
  const first = (kind: AutoLevelCondition['kind']) => list.findIndex((c) => c.kind === kind);
  const vitalsAt = first('vitals');
  const enemyAt = first('enemy');
  const vitals = list[vitalsAt] as Extract<AutoLevelCondition, { kind: 'vitals' }> | undefined;
  const enemy = list[enemyAt] as Extract<AutoLevelCondition, { kind: 'enemy' }> | undefined;
  const rest = list.filter((_, i) => i !== vitalsAt && i !== enemyAt).slice(0, MAX_MORE_CONDITIONS);
  return {
    vitalsGate: vitals ? { stat: vitals.stat, op: vitals.op, pct: vitals.pct } : undefined,
    enemyGate: enemy ? { op: enemy.op, band: enemy.band } : undefined,
    moreConditions: rest.length > 0 ? rest : undefined,
  };
}

/** True or false, or null for "unknown": an enemy condition while nothing about the enemy is known. */
export function evaluateCondition(c: AutoLevelCondition, readings: ConditionReadings): boolean | null {
  if (c.kind === 'enemy') {
    if (readings.enemyBand === null) return null;
    return c.op === 'below' ? readings.enemyBand < c.band : readings.enemyBand > c.band;
  }
  const pct = readings.vitalsPct(c.stat);
  return c.op === 'below' ? pct < c.pct : pct > c.pct;
}

/**
 * Whether the chain lets the action go. All of (the default): blocked by any false one. Any of: allowed by one true one.
 * Unknown is neutral in both, so a chain with nothing known, or no chain at all, allows the action.
 */
export function conditionsHold(source: ConditionSource, readings: ConditionReadings): boolean {
  const known = conditionsOf(source)
    .map((c) => evaluateCondition(c, readings))
    .filter((v): v is boolean => v !== null);
  if (known.length === 0) return true;
  return source.conditionMatch === 'any' ? known.includes(true) : !known.includes(false);
}
