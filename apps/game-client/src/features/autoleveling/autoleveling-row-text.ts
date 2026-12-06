// apps/game-client/src/features/autoleveling/autoleveling-row-text.ts

/**
 * The options a buff or fight row carries beyond its command, in words for the Review step: combat and riding state, the condition chain,
 * the early recast and the retry switch. The recast mode and the fire limit have their own wording there.
 */

import { conditionsOf, type ConditionSource } from './autoleveling-conditions';
import { bandLabel } from './autoleveling-enemy-condition';
import type { AutoLevelCombatState, AutoLevelCondition, AutoLevelRidingState } from './autoleveling-types';

export const COMBAT_STATE_TEXT: Record<AutoLevelCombatState, string> = {
  in: 'only in combat',
  out: 'only out of combat',
};

export const RIDING_STATE_TEXT: Record<AutoLevelRidingState, string> = {
  riding: 'only riding',
  walking: 'only walking',
};

const STAT_TEXT = { hp: 'HP', mp: 'MP', mv: 'Stamina' } as const;

/** "HP is below 50%" or "the enemy is below "has quite a few wounds (about 50%)"". */
function conditionText(c: AutoLevelCondition): string {
  return c.kind === 'enemy' ? `the enemy is ${c.op} "${bandLabel(c.band)}"` : `${STAT_TEXT[c.stat]} is ${c.op} ${c.pct}%`;
}

/** "only when A and B", or "only when A or B" for an "any of" row; null without conditions. */
export function conditionsText(row: ConditionSource): string | null {
  const list = conditionsOf(row);
  if (list.length === 0) return null;
  return `only when ${list.map(conditionText).join(row.conditionMatch === 'any' ? ' or ' : ' and ')}`;
}

/** The words for a row's options, in a fixed order; empty when it carries none. */
export function describeRowOptions(
  row: ConditionSource & {
    combatState?: AutoLevelCombatState;
    ridingState?: AutoLevelRidingState;
    retryUntilSet?: false;
    affect?: string;
    recastAtTicks?: number;
    lagSec?: number;
  },
): string[] {
  const out: string[] = [];
  if (row.combatState) out.push(COMBAT_STATE_TEXT[row.combatState]);
  if (row.ridingState) out.push(RIDING_STATE_TEXT[row.ridingState]);
  const conditions = conditionsText(row);
  if (conditions) out.push(conditions);
  if (row.affect && row.recastAtTicks != null) out.push(`recast at ${row.recastAtTicks} tick${row.recastAtTicks === 1 ? '' : 's'} left`);
  if (row.retryUntilSet === false) out.push('no retry');
  if (row.lagSec != null) out.push(`delay ${row.lagSec}s`);
  return out;
}
