// apps/game-client/src/components/gamePanels/NegativeAffectsPanel.tsx
//
// What is working against the character, what it takes away and how long it has left.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { getAffects, subscribeAffects } from '../../features/affects/affectsStore';
import { harmfulAffects } from '../../features/affects/harmfulAffects';
import type { BadModifier } from '../../features/affects/harmfulAffects';
import { ticksLeft } from './affectTime';

const change = ({ location, amount }: BadModifier): string => `${location} ${amount > 0 ? '+' : ''}${amount}`;

export const NegativeAffectsPanel: React.FC = () => {
  const affects = React.useSyncExternalStore(subscribeAffects, getAffects);
  const harmful = harmfulAffects(affects);

  if (!harmful.length) return <p className={styles.hint}>Nothing harmful.</p>;

  return (
    <ul className={styles.items}>
      {harmful.map(({ name, ticks, modifiers }) => (
        <li key={name} className={styles.item} aria-label={name}>
          <span className={styles.itemName}>{name}</span>
          <span className={styles.itemMeta}>{ticksLeft(ticks)}</span>
          {modifiers.length > 0 && <span className={styles.itemDetail}>{modifiers.map(change).join(', ')}</span>}
        </li>
      ))}
    </ul>
  );
};

export default NegativeAffectsPanel;
