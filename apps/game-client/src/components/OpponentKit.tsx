/** What to expect from this player: dragonskin seen on them, how they hit and what their weapons do. docs/game/opponent-card.md. */
import React from 'react';
import type { Kit } from '../features/opponentCard/types';
import styles from '../styles/OpponentCardWindow.module.scss';

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const OpponentKit: React.FC<{ kit: Kit }> = ({ kit }) => (
  <section className={styles.kit} aria-label="Gear and damage">
    <h4 className={styles.subhead}>Gear and damage</h4>
    <ul>
      {kit.skins.map(({ color, slots }) => (
        <li key={color}>
          Seen with {capital(color)} dragon skin ({slots.join(', ')})
        </li>
      ))}
      {kit.types.length > 0 && <li>Damage types: {kit.types.flatMap(({ words }) => words).join(', ')}</li>}
      {kit.others.length > 0 && <li>Other attacks: {kit.others.join(', ')}</li>}
      {kit.risks.length > 0 && <li className={styles.warn}>Weapon effects: {kit.risks.join(', ')}</li>}
    </ul>
    {kit.weapons.length > 0 && (
      <>
        <h4 className={styles.subhead}>Weapons</h4>
        <ul>
          {kit.weapons.map(({ name, damage, risks }) => (
            <li key={name}>
              <strong>{name}</strong>: {[damage.join(', ') || 'damage type unknown', ...risks].join('; ')}
            </li>
          ))}
        </ul>
      </>
    )}
  </section>
);

export default OpponentKit;
