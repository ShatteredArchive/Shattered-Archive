// apps/game-client/src/components/wizard/ConditionList.tsx

/**
 * The conditions of one buff or fight row: "add condition" chains any number of them, and with two or more the player picks
 * whether all or any must hold. A row is stored as `vitalsGate`, `enemyGate` and `moreConditions` (see splitConditions).
 */

import React, { useState } from 'react';

import styles from '../../styles/AutoLevelingWizard.module.scss';
import { conditionsOf, splitConditions, type ConditionSource } from '../../features/autoleveling/autoleveling-conditions';
import { bandLabel } from '../../features/autoleveling/autoleveling-enemy-condition';
import {
  MAX_MORE_CONDITIONS,
  type AutoLevelCondition,
  type AutoLevelEnemyBand,
  type AutoLevelVitalsGate,
} from '../../features/autoleveling/autoleveling-types';

type Subject = AutoLevelVitalsGate['stat'] | 'enemy';

const SUBJECTS: readonly { value: Subject; label: string }[] = [
  { value: 'hp', label: 'HP' },
  { value: 'mp', label: 'MP' },
  { value: 'mv', label: 'Stamina' },
  { value: 'enemy', label: 'the enemy' },
];

/** The enemy's condition bands as menu entries: the phrase with its percent after it, best condition first. */
const ENEMY_BANDS: readonly AutoLevelEnemyBand[] = [100, 90, 75, 50, 30, 15, 0];

const DEFAULT_CONDITION: AutoLevelCondition = { kind: 'vitals', stat: 'hp', op: 'below', pct: 50 };

/** The most the editor builds: one slot plus a full list, so nothing can be cut off however the kinds are changed. */
const MAX_CONDITIONS = MAX_MORE_CONDITIONS + 1;

/** The condition after its subject is changed: the direction stays, the value restarts only when its meaning changes. */
function withSubject(c: AutoLevelCondition, subject: Subject): AutoLevelCondition {
  if (subject === 'enemy') return { kind: 'enemy', op: c.op, band: c.kind === 'enemy' ? c.band : 50 };
  return { kind: 'vitals', stat: subject, op: c.op, pct: c.kind === 'vitals' ? c.pct : 50 };
}

const keyOf = (c: AutoLevelCondition) => (c.kind === 'enemy' ? `enemy ${c.op} ${c.band}` : `${c.stat} ${c.op} ${c.pct}`);

/** Whether two chains hold the same conditions, in whatever order. */
const sameChain = (a: readonly AutoLevelCondition[], b: readonly AutoLevelCondition[]) =>
  a.length === b.length && a.map(keyOf).sort().join('|') === b.map(keyOf).sort().join('|');

interface Props {
  row: ConditionSource;
  /** Every condition field of the row; one that should go away is undefined. */
  onChange: (patch: ReturnType<typeof splitConditions> & { conditionMatch: 'any' | undefined }) => void;
  contextLabel: string;
}

const Choice: React.FC<{ on: boolean; label: string; title?: string; onPick: () => void }> = ({ on, label, title, onPick }) => (
  <button type="button" className={`${styles.gateOpt} ${on ? styles.gateOptOn : ''}`} aria-pressed={on} title={title} onClick={onPick}>
    {label}
  </button>
);

export const ConditionList: React.FC<Props> = ({ row, onChange, contextLabel }) => {
  const stored = conditionsOf(row);
  // Storage keeps the first condition of each kind in its own slot, so it cannot hold the player's order. Shown in the order
  // it was built, for as long as the row still holds those conditions; otherwise (another row, a reload) the stored order.
  const [built, setBuilt] = useState<readonly AutoLevelCondition[]>([]);
  const list = sameChain(built, stored) ? [...built] : stored;
  const any = row.conditionMatch === 'any';
  // with fewer than two conditions there is nothing to combine, so no mode is kept.
  // `match` has no default on purpose: undefined means "all of" and has to be passed as such.
  const commit = (next: AutoLevelCondition[], match: 'any' | undefined) => {
    setBuilt(next);
    onChange({ ...splitConditions(next), conditionMatch: next.length >= 2 ? match : undefined });
  };
  const replace = (i: number, c: AutoLevelCondition) => commit(list.map((x, ix) => (ix === i ? c : x)), row.conditionMatch);

  return (
    <div className={styles.conditionList} role="group" aria-label={`Conditions for ${contextLabel}`}>
      {list.map((c, i) => {
        const name = `Condition ${i + 1}`;
        return (
          <div key={i} className={styles.gateBar} data-condition>
            <span className={styles.gateLabel}>{i === 0 ? 'only when' : any ? 'or' : 'and'}</span>
            <select
              className={styles.select}
              value={c.kind === 'enemy' ? 'enemy' : c.stat}
              onChange={(e) => replace(i, withSubject(c, e.target.value as Subject))}
              aria-label={`${name} subject for ${contextLabel}`}
            >
              {SUBJECTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className={styles.gateSeg} role="group" aria-label={`${name} direction for ${contextLabel}`}>
              <Choice on={c.op === 'below'} label="below" onPick={() => replace(i, { ...c, op: 'below' })} />
              <Choice on={c.op === 'above'} label="above" onPick={() => replace(i, { ...c, op: 'above' })} />
            </div>
            {c.kind === 'enemy' ? (
              <select
                className={styles.select}
                value={c.band}
                onChange={(e) => replace(i, { ...c, band: Number(e.target.value) as AutoLevelEnemyBand })}
                aria-label={`${name} enemy condition for ${contextLabel}`}
                title="The game words the enemy's health; the percents are approximate."
              >
                {ENEMY_BANDS.map((b) => (
                  <option key={b} value={b}>
                    {bandLabel(b)}
                  </option>
                ))}
              </select>
            ) : (
              <span className={styles.inlineField}>
                <input
                  className={styles.levelInput}
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={c.pct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    replace(i, { ...c, pct: Number.isFinite(n) ? Math.max(1, Math.min(100, Math.round(n))) : c.pct });
                  }}
                  aria-label={`${name} percentage for ${contextLabel}`}
                />
                %
              </span>
            )}
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => commit(list.filter((_, ix) => ix !== i), row.conditionMatch)}
              aria-label={`Remove condition ${i + 1} for ${contextLabel}`}
            >
              remove
            </button>
          </div>
        );
      })}

      <div className={styles.gateBar}>
        <button
          type="button"
          className={`${styles.linkButton} ${styles.linkAction}`}
          onClick={() => commit([...list, { ...DEFAULT_CONDITION }], row.conditionMatch)}
          disabled={list.length >= MAX_CONDITIONS}
          aria-label={`Add condition for ${contextLabel}`}
          title="Only send it when something is true: your HP, MP or stamina, or how the enemy looks."
        >
          + add condition
        </button>
        {list.length >= 2 && (
          <div className={styles.gateSeg} role="group" aria-label={`Condition match for ${contextLabel}`}>
            <Choice on={!any} label="all of" title="Every condition has to be true." onPick={() => commit(list, undefined)} />
            <Choice on={any} label="any of" title="One true condition is enough." onPick={() => commit(list, 'any')} />
          </div>
        )}
      </div>
    </div>
  );
};

export default ConditionList;
