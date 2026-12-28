// apps/game-client/src/components/gamePanels/CriticalAffectsPanel.tsx
//
// The buffs the player chose to watch: each one is up, with its time left, or missing.
import React from 'react';
import styles from '../../styles/GamePanels.module.scss';
import { getAffects, subscribeAffects } from '../../features/affects/affectsStore';
import type { PanelBodyProps } from '../../features/gamePanels/panelTypes';
import { ticksLeft } from './affectTime';

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export const CriticalAffectsPanel: React.FC<PanelBodyProps> = ({ settings, onSettings }) => {
  const affects = React.useSyncExternalStore(subscribeAffects, getAffects);
  const [typed, setTyped] = React.useState('');

  const names = Array.isArray(settings.names) ? settings.names.filter((name) => typeof name === 'string') : [];
  const watched = (name: string): boolean => names.some((other) => sameName(other, name));
  const offered = [...new Set(affects.map((affect) => affect.n))].filter((name) => !watched(name)).sort();

  const watch = (name: string): void => {
    const wanted = name.trim();
    if (wanted && !watched(wanted)) onSettings({ names: [...names, wanted] });
  };

  return (
    <>
      {names.length === 0 && <p className={styles.hint}>Choose the buffs to watch.</p>}

      <ul className={styles.items}>
        {names.map((name) => {
          // an effect with several modifiers has several entries: the longest is how long it lasts
          const active = affects.filter((affect) => sameName(affect.n, name)).map((affect) => affect.d);
          const ticks = active.some((d) => d < 0) ? -1 : Math.max(...active);
          return (
            <li key={name} className={styles.item} aria-label={name}>
              <span className={styles.itemName}>{name}</span>
              {active.length ? (
                <span className={styles.itemMeta}>{ticksLeft(ticks)}</span>
              ) : (
                <span className={styles.missing}>missing</span>
              )}
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Stop watching ${name}`}
                title="Stop watching"
                onClick={() => onSettings({ names: names.filter((other) => other !== name) })}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>

      {offered.length > 0 && (
        <div className={styles.addRow}>
          <select
            className={styles.field}
            aria-label="Watch an active effect"
            value=""
            onChange={(event) => watch(event.target.value)}
          >
            <option value="">Watch an active effect…</option>
            {offered.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
      )}

      <form
        className={styles.addRow}
        onSubmit={(event) => {
          event.preventDefault();
          watch(typed);
          setTyped('');
        }}
      >
        <input
          className={styles.field}
          aria-label="Effect name"
          placeholder="Or type a name"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button type="submit" className={styles.button}>
          Watch
        </button>
      </form>
    </>
  );
};

export default CriticalAffectsPanel;
