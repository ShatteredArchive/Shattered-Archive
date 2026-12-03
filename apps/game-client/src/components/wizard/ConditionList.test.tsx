// apps/game-client/src/components/wizard/ConditionList.test.tsx

import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ConditionList } from './ConditionList';
import type { ConditionSource } from '../../features/autoleveling/autoleveling-conditions';
import type { AutoLevelCondition } from '../../features/autoleveling/autoleveling-types';

const HP = { stat: 'hp' as const, op: 'below' as const, pct: 50 };
const MP: AutoLevelCondition = { kind: 'vitals', stat: 'mp', op: 'above', pct: 30 };
const ENEMY = { op: 'below' as const, band: 15 as const };

function mount(row: ConditionSource) {
  const onChange = jest.fn();
  render(<ConditionList row={row} onChange={onChange} contextLabel="buff 1" />);
  return { onChange, patch: () => onChange.mock.calls.at(-1)?.[0] };
}

const add = () => screen.getByRole('button', { name: 'Add condition for buff 1' });
const remove = (n: number) => screen.getByRole('button', { name: `Remove condition ${n} for buff 1` });
const rows = () => document.querySelectorAll('[data-condition]');
const joiners = () => Array.from(rows()).map((r) => r.firstElementChild?.textContent);

describe('showing a chain', () => {
  it('is only the add button for a row without conditions', () => {
    mount({});
    expect(rows()).toHaveLength(0);
    expect(add()).toBeEnabled();
    expect(screen.queryByRole('group', { name: 'Condition match for buff 1' })).toBeNull();
  });

  it('lists every condition with "and" between them, or "or" for any of', () => {
    const all = { vitalsGate: HP, enemyGate: ENEMY, moreConditions: [MP] };
    const first = render(<ConditionList row={all} onChange={jest.fn()} contextLabel="buff 1" />);
    expect(joiners()).toEqual(['only when', 'and', 'and']);
    expect(screen.getByLabelText('Condition 1 subject for buff 1')).toHaveValue('hp');
    expect(screen.getByLabelText('Condition 2 subject for buff 1')).toHaveValue('enemy');
    expect(screen.getByLabelText('Condition 3 percentage for buff 1')).toHaveValue(30);
    expect(screen.getByRole('button', { name: 'all of' })).toHaveAttribute('aria-pressed', 'true');
    first.unmount();

    mount({ ...all, conditionMatch: 'any' });
    expect(joiners()).toEqual(['only when', 'or', 'or']);
    expect(screen.getByRole('button', { name: 'any of' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers no match choice for a single condition', () => {
    mount({ vitalsGate: HP });
    expect(screen.queryByRole('group', { name: 'Condition match for buff 1' })).toBeNull();
  });
});

describe('adding', () => {
  it('fills the vitals slot first, then the list', () => {
    const empty = mount({ enemyGate: ENEMY });
    fireEvent.click(add());
    expect(empty.patch()).toEqual({ vitalsGate: HP, enemyGate: ENEMY, moreConditions: undefined, conditionMatch: undefined });
  });

  it('appends to the list when the vitals slot is taken, keeping "any of"', () => {
    const { patch } = mount({ vitalsGate: HP, moreConditions: [MP], conditionMatch: 'any' });
    fireEvent.click(add());
    expect(patch()).toEqual({
      vitalsGate: HP,
      enemyGate: undefined,
      moreConditions: [MP, { kind: 'vitals', stat: 'hp', op: 'below', pct: 50 }],
      conditionMatch: 'any',
    });
  });

  it('stops at nine, so changing kinds can never push one out of storage', () => {
    mount({ vitalsGate: HP, moreConditions: Array.from({ length: 8 }, () => MP) });
    expect(rows()).toHaveLength(9);
    expect(add()).toBeDisabled();
  });
});

describe('removing (E12)', () => {
  it('moves the next condition of the same kind into the slot', () => {
    const { patch } = mount({ vitalsGate: HP, enemyGate: ENEMY, moreConditions: [MP, { kind: 'enemy', op: 'above', band: 50 }] });
    fireEvent.click(remove(1));
    expect(patch()).toEqual({
      vitalsGate: { stat: 'mp', op: 'above', pct: 30 },
      enemyGate: ENEMY,
      moreConditions: [{ kind: 'enemy', op: 'above', band: 50 }],
      conditionMatch: undefined,
    });
    fireEvent.click(remove(2));
    expect(patch()).toMatchObject({ vitalsGate: HP, enemyGate: { op: 'above', band: 50 }, moreConditions: [MP] });
  });

  it('drops the match mode with the second to last, and every field with the last', () => {
    const two = mount({ vitalsGate: HP, moreConditions: [MP], conditionMatch: 'any' });
    fireEvent.click(remove(2));
    expect(two.patch()).toEqual({ vitalsGate: HP, enemyGate: undefined, moreConditions: undefined, conditionMatch: undefined });
  });

  it('leaves nothing behind for the only condition', () => {
    const { patch } = mount({ enemyGate: ENEMY });
    fireEvent.click(remove(1));
    expect(patch()).toEqual({ vitalsGate: undefined, enemyGate: undefined, moreConditions: undefined, conditionMatch: undefined });
  });
});

describe('the order on screen', () => {
  /** The list wired to a row that really changes, as in the wizard. */
  const Live: React.FC<{ start: ConditionSource; other?: ConditionSource }> = ({ start, other }) => {
    const [row, setRow] = useState(start);
    return (
      <>
        <ConditionList row={row} onChange={(patch) => setRow(patch)} contextLabel="buff 1" />
        {other && <button onClick={() => setRow(other)}>load another row</button>}
      </>
    );
  };
  const subjects = () => Array.from(rows()).map((r) => r.querySelector('select')?.value);

  it('stays as built when a change moves a condition into a storage slot', () => {
    render(<Live start={{}} />);
    fireEvent.click(add());
    fireEvent.click(add());
    fireEvent.click(add());
    fireEvent.change(screen.getByLabelText('Condition 2 subject for buff 1'), { target: { value: 'mp' } });
    fireEvent.change(screen.getByLabelText('Condition 3 subject for buff 1'), { target: { value: 'enemy' } });
    expect(subjects()).toEqual(['hp', 'mp', 'enemy']); // stored as vitals, enemy, more: shown as built
  });

  it('follows the stored order once the row holds other conditions', () => {
    render(<Live start={{ vitalsGate: HP }} other={{ vitalsGate: { stat: 'mv', op: 'above', pct: 5 }, enemyGate: ENEMY }} />);
    fireEvent.click(add());
    fireEvent.click(screen.getByRole('button', { name: 'load another row' }));
    expect(subjects()).toEqual(['mv', 'enemy']);
  });
});

describe('editing one condition', () => {
  it('changes the stat, the direction and the percentage, clamped and never NaN', () => {
    const { patch } = mount({ vitalsGate: HP });
    const pct = screen.getByLabelText('Condition 1 percentage for buff 1');
    fireEvent.change(screen.getByLabelText('Condition 1 subject for buff 1'), { target: { value: 'mv' } });
    expect(patch().vitalsGate).toEqual({ stat: 'mv', op: 'below', pct: 50 });
    const direction = within(screen.getByRole('group', { name: 'Condition 1 direction for buff 1' }));
    fireEvent.click(direction.getByRole('button', { name: 'above' }));
    expect(patch().vitalsGate.op).toBe('above');
    fireEvent.click(direction.getByRole('button', { name: 'below' }));
    expect(patch().vitalsGate.op).toBe('below');
    fireEvent.change(pct, { target: { value: '250' } });
    expect(patch().vitalsGate.pct).toBe(100);
    fireEvent.change(pct, { target: { value: '-5' } });
    expect(patch().vitalsGate.pct).toBe(1);
    fireEvent.change(pct, { target: { value: '' } });
    expect(patch().vitalsGate.pct).toBe(1);
  });

  it('turns an enemy condition into a vitals one and back, keeping the direction', () => {
    const enemy = mount({ enemyGate: { op: 'above', band: 15 } });
    fireEvent.change(screen.getByLabelText('Condition 1 subject for buff 1'), { target: { value: 'mp' } });
    expect(enemy.patch()).toMatchObject({ vitalsGate: { stat: 'mp', op: 'above', pct: 50 }, enemyGate: undefined });
    fireEvent.change(screen.getByLabelText('Condition 1 subject for buff 1'), { target: { value: 'enemy' } });
    expect(enemy.patch()).toMatchObject({ enemyGate: { op: 'above', band: 15 } });
  });

  it('switches between all of and any of', () => {
    const { patch } = mount({ vitalsGate: HP, moreConditions: [MP], conditionMatch: 'any' });
    fireEvent.click(screen.getByRole('button', { name: 'all of' }));
    expect(patch().conditionMatch).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'any of' }));
    expect(patch()).toEqual({ vitalsGate: HP, enemyGate: undefined, moreConditions: [MP], conditionMatch: 'any' });
  });
});
