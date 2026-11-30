// apps/game-client/src/features/autoleveling/autoleveling-conditions.test.ts

import {
  conditionsHold,
  conditionsOf,
  evaluateCondition,
  splitConditions,
  type ConditionReadings,
  type ConditionSource,
} from './autoleveling-conditions';
import type { AutoLevelCondition } from './autoleveling-types';

const readings: ConditionReadings = { vitalsPct: (stat) => ({ hp: 40, mp: 80, mv: 100 })[stat], enemyBand: null };
const seen: ConditionReadings = { ...readings, enemyBand: 30 };

const TRUE: AutoLevelCondition = { kind: 'vitals', stat: 'hp', op: 'below', pct: 50 };
const FALSE: AutoLevelCondition = { kind: 'vitals', stat: 'mp', op: 'below', pct: 50 };
const UNKNOWN: AutoLevelCondition = { kind: 'enemy', op: 'below', band: 50 };

describe('conditionsOf', () => {
  it('lists the vitals gate, then the enemy gate, then the rest in order', () => {
    expect(
      conditionsOf({
        vitalsGate: { stat: 'hp', op: 'below', pct: 50 },
        enemyGate: { op: 'above', band: 15 },
        moreConditions: [FALSE, UNKNOWN],
      }),
    ).toEqual([{ kind: 'vitals', stat: 'hp', op: 'below', pct: 50 }, { kind: 'enemy', op: 'above', band: 15 }, FALSE, UNKNOWN]);
    expect(conditionsOf({})).toEqual([]);
  });
});

describe('splitConditions', () => {
  it('puts the first of each kind in its slot and keeps the order of the rest', () => {
    const above: AutoLevelCondition = { kind: 'enemy', op: 'above', band: 15 };
    expect(splitConditions([FALSE, UNKNOWN, TRUE, above])).toEqual({
      vitalsGate: { stat: 'mp', op: 'below', pct: 50 },
      enemyGate: { op: 'below', band: 50 },
      moreConditions: [TRUE, above],
    });
    expect(splitConditions([])).toEqual({ vitalsGate: undefined, enemyGate: undefined, moreConditions: undefined });
  });

  it('never stores more than eight beyond the slots', () => {
    expect(splitConditions(Array.from({ length: 12 }, () => TRUE)).moreConditions).toHaveLength(8);
  });
});

describe('evaluateCondition', () => {
  it.each([
    [{ kind: 'vitals', stat: 'hp', op: 'below', pct: 41 }, true],
    [{ kind: 'vitals', stat: 'hp', op: 'below', pct: 40 }, false],
    [{ kind: 'vitals', stat: 'mp', op: 'above', pct: 79 }, true],
    [{ kind: 'vitals', stat: 'mp', op: 'above', pct: 80 }, false],
    [{ kind: 'vitals', stat: 'mv', op: 'above', pct: 99 }, true],
    [{ kind: 'enemy', op: 'below', band: 50 }, true],
    [{ kind: 'enemy', op: 'below', band: 30 }, false],
    [{ kind: 'enemy', op: 'above', band: 15 }, true],
    [{ kind: 'enemy', op: 'above', band: 30 }, false],
  ] as const)('%j is %s', (condition, expected) => {
    expect(evaluateCondition(condition, seen)).toBe(expected);
  });

  it('an enemy condition with nothing seen is unknown', () => {
    expect(evaluateCondition(UNKNOWN, readings)).toBeNull();
  });
});

describe('conditionsHold over true, false and unknown (C7, RUNLOOP-10)', () => {
  const chain = (list: AutoLevelCondition[], any: boolean): ConditionSource => ({ moreConditions: list, ...(any ? { conditionMatch: 'any' as const } : {}) });

  it.each([
    // [chain, all of, any of]
    ['nothing', [], true, true],
    ['true', [TRUE], true, true],
    ['false', [FALSE], false, false],
    ['unknown', [UNKNOWN], true, true],
    ['two unknown', [UNKNOWN, UNKNOWN], true, true],
    ['true, true', [TRUE, TRUE], true, true],
    ['true, false', [TRUE, FALSE], false, true],
    ['false, false', [FALSE, FALSE], false, false],
    ['true, unknown', [TRUE, UNKNOWN], true, true],
    ['false, unknown', [FALSE, UNKNOWN], false, false],
    ['true, false, unknown', [TRUE, FALSE, UNKNOWN], false, true],
  ] as const)('%s', (_name, list, all, any) => {
    expect(conditionsHold(chain([...list], false), readings)).toBe(all);
    expect(conditionsHold(chain([...list], true), readings)).toBe(any);
  });

  it('the two single gates take part in the chain like any other condition', () => {
    const source: ConditionSource = { vitalsGate: { stat: 'mp', op: 'below', pct: 50 }, enemyGate: { op: 'below', band: 50 } };
    expect(conditionsHold(source, seen)).toBe(false);
    expect(conditionsHold({ ...source, conditionMatch: 'any' }, seen)).toBe(true);
  });
});
