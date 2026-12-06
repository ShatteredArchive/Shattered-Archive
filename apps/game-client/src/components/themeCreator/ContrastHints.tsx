import React from 'react';
import type { ContrastRow } from '../../features/hudLayout/themeContrast';
import styles from '../../styles/ThemeCreator.module.scss';

/** The contrast warnings beside one token: what it is set against, the ratio it reaches and the one it needs. A warning never blocks saving. */
export const ContrastHints: React.FC<{ warnings: readonly ContrastRow[] }> = ({ warnings }) => {
  if (warnings.length === 0) return null;
  return (
    <ul className={styles.hints} aria-label="Contrast warnings">
      {warnings.map((w) => (
        <li key={w.name} className={styles.hint}>
          {w.name}: {w.ratio.toFixed(2)} (needs {w.floor})
        </li>
      ))}
    </ul>
  );
};

/** One line above the editor: how many contrast warnings the theme has. */
export const ContrastSummary: React.FC<{ count: number }> = ({ count }) => (
  <div className={count === 0 ? styles.summaryOk : styles.summaryWarn} role="status">
    {count === 0 ? 'No contrast warnings' : `${count} contrast warning${count === 1 ? '' : 's'} — you can still save`}
  </div>
);
