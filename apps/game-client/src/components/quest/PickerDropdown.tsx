// apps/game-client/src/components/quest/PickerDropdown.tsx
//
// A pull-down for a long checklist: only the button shows until it is opened, then the list drops below it. A press outside it, or the
// button again, closes it. Used by the area list and the ability list of the Quest window so neither takes room while the player is not
// picking.

import React from 'react';
import styles from '../../styles/QuestWindow.module.scss';

export interface PickerDropdownProps {
  /** The button's text, for example "Pick areas (3 picked)". */
  summary: string;
  /** Accessible name of the pulled-down panel. */
  label: string;
  children: React.ReactNode;
}

export const PickerDropdown: React.FC<PickerDropdownProps> = ({ summary, label, children }) => {
  const [open, setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return undefined;
    const away = (event: PointerEvent): void => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  return (
    <div className={styles.dropdown} ref={root}>
      <button
        type="button"
        className={styles.dropdownButton}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
      >
        <span>{summary}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div className={styles.dropdownPanel} role="region" aria-label={`${label} picker`}>
          {children}
        </div>
      ) : null}
    </div>
  );
};

export default PickerDropdown;
