/** At a glance: whether this player's HP is more than it should be, from the player export. docs/game/opponent-card.md. */
import React from 'react';
import type { Assessment } from '../features/opponentCard/types';
import styles from '../styles/OpponentCardWindow.module.scss';

const status = (position: Assessment['levelPosition']): string => (position ?? 'unknown').toUpperCase();
const FLAGS = { red: 'Red flag', unusual: 'Unusual', none: 'Nothing unusual' } as const;
const FLAG_STYLES = { red: styles.carded, unusual: styles.warn, none: styles.note } as const;

const OpponentAssessment: React.FC<{ assessment: Assessment }> = ({ assessment }) => {
  const { flag, why, theoretical, levelPosition, peerPosition, peers, readings } = assessment;
  return (
    <ul className={styles.assessment} aria-label="Assessment">
      <li className={flag ? FLAG_STYLES[flag] : styles.note}>
        {flag ? FLAGS[flag] : 'Flag unknown'}
        {why && `: ${why}`}
      </li>
      <li>
        <strong>{status(levelPosition)}</strong> hp for their level
      </li>
      <li>
        <strong>{status(peerPosition)}</strong> hp against <strong>{peers}</strong> {peers === 1 ? 'peer' : 'peers'}
      </li>
      <li>
        <strong>{readings}</strong> {readings === 1 ? 'reading' : 'readings'}
      </li>
      {!theoretical && (
        <li>
          <strong>UNKNOWN</strong> theoretical max
        </li>
      )}
    </ul>
  );
};

export default OpponentAssessment;
