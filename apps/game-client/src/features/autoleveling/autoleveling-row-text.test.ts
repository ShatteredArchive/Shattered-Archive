import { COMBAT_STATE_TEXT, conditionsText, describeRowOptions } from './autoleveling-row-text';

describe('describeRowOptions', () => {
  it('is empty for a row with none of the options', () => {
    expect(describeRowOptions({})).toEqual([]);
  });

  it('words each option, in a fixed order', () => {
    expect(
      describeRowOptions({ retryUntilSet: false, enemyGate: { op: 'above', band: 30 }, combatState: 'out' }),
    ).toEqual([
      'only out of combat',
      'only when the enemy is above "has some big nasty wounds and scratches (about 30%)"',
      'no retry',
    ]);
  });

  it('words a buff delay last, keeps 0 as a real delay, and says nothing when there is none', () => {
    expect(describeRowOptions({ lagSec: 3.1 })).toEqual(['delay 3.1s']);
    expect(describeRowOptions({ lagSec: 0 })).toEqual(['delay 0s']);
    expect(describeRowOptions({})).toEqual([]);
    expect(describeRowOptions({ retryUntilSet: false, combatState: 'in', lagSec: 6 })).toEqual(['only in combat', 'no retry', 'delay 6s']);
  });

  it('words the riding state between the combat state and the conditions', () => {
    expect(describeRowOptions({ ridingState: 'riding' })).toEqual(['only riding']);
    expect(describeRowOptions({ combatState: 'out', ridingState: 'walking', retryUntilSet: false })).toEqual(['only out of combat', 'only walking', 'no retry']);
  });

  it('names both combat states', () => {
    expect(COMBAT_STATE_TEXT).toEqual({ in: 'only in combat', out: 'only out of combat' });
    expect(describeRowOptions({ combatState: 'in' })).toEqual(['only in combat']);
  });

  it('says "about" for every band of the enemy gate', () => {
    for (const band of [0, 15, 30, 50, 75, 90, 100] as const) {
      expect(conditionsText({ enemyGate: { op: 'below', band } })).toMatch(new RegExp(`^only when the enemy is below ".*\\(about ${band}%\\)"$`));
    }
  });

  it('words a chain with "and", or with "or" for an any-of row', () => {
    const row = {
      vitalsGate: { stat: 'hp' as const, op: 'below' as const, pct: 50 },
      moreConditions: [
        { kind: 'vitals' as const, stat: 'mp' as const, op: 'above' as const, pct: 30 },
        { kind: 'vitals' as const, stat: 'mv' as const, op: 'above' as const, pct: 10 },
      ],
    };
    expect(conditionsText(row)).toBe('only when HP is below 50% and MP is above 30% and Stamina is above 10%');
    expect(describeRowOptions({ ...row, conditionMatch: 'any' })).toEqual([
      'only when HP is below 50% or MP is above 30% or Stamina is above 10%',
    ]);
    expect(conditionsText({})).toBeNull();
  });

  it('names an early recast for an affect row only, 0 included', () => {
    expect(describeRowOptions({ affect: 'armor', recastAtTicks: 0 })).toEqual(['recast at 0 ticks left']);
    expect(describeRowOptions({ affect: 'armor', recastAtTicks: 1, retryUntilSet: false })).toEqual(['recast at 1 tick left', 'no retry']);
    expect(describeRowOptions({ recastAtTicks: 2 })).toEqual([]);
  });
});
