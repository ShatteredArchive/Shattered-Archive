import React, { useEffect, useState } from 'react';
import { subscribeCustomThemes } from '../../features/hudLayout/customThemeStore';
import type { ActiveThemeId } from '../../features/hudLayout/hudThemeStore';
import { activeThemeGroup, groupThemeChoices, listThemeChoices, THEME_GROUP_LABELS, type ThemeChoice, type ThemeGroupKey } from '../../features/hudLayout/themeGroups';
import styles from '../../styles/ThemeGroupPicker.module.scss';

export interface ThemeGroupPickerProps {
  /** The theme in use (or, in a "start from" list, the one picked). */
  value: ActiveThemeId;
  onChange: (id: ActiveThemeId) => void;
  /** Accessible name of the whole picker. */
  label?: string;
  /** The choices to show; every built-in and custom theme when absent. Callers that re-render on a store change pass a fresh list. */
  choices?: readonly ThemeChoice[];
  /** The word on the header of the list that holds `value`. */
  markerText?: string;
  /** The theme applied to the page, when that is not the one picked (the creator): its row carries an Applied tag. */
  appliedId?: ActiveThemeId;
}

const GROUP_ORDER: readonly ThemeGroupKey[] = ['light', 'dark'];

/**
 * The theme picker: two lists side by side, Light themes and Dark themes. The list that holds the chosen theme is marked on its header
 * (accent outline and a word), so it is clear which list the current theme comes from; the chosen row inside it carries a check mark.
 */
export const ThemeGroupPicker: React.FC<ThemeGroupPickerProps> = ({ value, onChange, label = 'Theme', choices, markerText = 'Current', appliedId }) => {
  // Without an explicit list the picker follows the custom-theme store, so a theme made or deleted elsewhere shows at once.
  const [, setRevision] = useState(0);
  useEffect(() => (choices ? undefined : subscribeCustomThemes(() => setRevision((n) => n + 1))), [choices]);
  const all = choices ?? listThemeChoices();
  const groups = groupThemeChoices(all);
  const activeGroup = activeThemeGroup(all, value);

  return (
    <div className={styles.picker} role="radiogroup" aria-label={label} data-active-group={activeGroup ?? 'none'}>
      {GROUP_ORDER.map((key) => {
        const isActive = activeGroup === key;
        const items = groups[key];
        return (
          <section key={key} className={styles.group} data-group={key} data-active={isActive} aria-label={THEME_GROUP_LABELS[key]}>
            <header className={styles.groupHeader}>
              <span className={styles.groupTitle}>{THEME_GROUP_LABELS[key]}</span>
              <span className={styles.groupCount}>{items.length}</span>
              {isActive && <span className={styles.marker}>{markerText}</span>}
            </header>
            <div className={styles.list}>
              {items.length === 0 && <div className={styles.empty}>None yet</div>}
              {items.map((choice) => {
                const selected = choice.id === value;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={styles.row}
                    data-selected={selected}
                    data-theme-id={choice.id}
                    onClick={() => onChange(choice.id)}
                  >
                    <span className={styles.rowLabel}>{choice.label}</span>
                    {choice.custom && <span className={styles.customTag}>Custom</span>}
                    {appliedId === choice.id && <span className={styles.appliedTag}>Applied</span>}
                    {selected && (
                      <span className={styles.check} aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};

export default ThemeGroupPicker;
