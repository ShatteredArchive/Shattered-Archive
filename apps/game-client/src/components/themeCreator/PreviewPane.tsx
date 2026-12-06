import React, { useState } from 'react';
import { listThemeChoices, paletteForThemeId } from '../../features/hudLayout/themeGroups';
import type { ThemePalette } from '../../features/hudLayout/themePalettes';
import styles from '../../styles/ThemeCreator.module.scss';
import { PhonePreview } from './PhonePreview';
import { WebPreview } from './WebPreview';

export type PreviewMode = 'web' | 'phone' | 'both';

export interface PreviewPaneProps {
  /** The palette being drawn: the draft of a custom theme, or a built-in theme's palette; null when the theme has none (Default, Slate & Amber). */
  palette: ThemePalette | null;
  /** Name shown under the preview. */
  label: string;
}

const MODES: ReadonlyArray<{ id: PreviewMode; text: string }> = [
  { id: 'web', text: 'Web' },
  { id: 'phone', text: 'Phone' },
  { id: 'both', text: 'Both' },
];

const Column: React.FC<{ palette: ThemePalette; label: string; mode: PreviewMode }> = ({ palette, label, mode }) => (
  <div className={styles.previewColumn} data-preview-of={label}>
    <div className={styles.previewCaption}>
      {label} <span className={styles.previewScheme}>({palette.ui.scheme === 'light' ? 'light' : 'dark'} theme)</span>
    </div>
    {mode !== 'phone' && <WebPreview palette={palette} label={label} />}
    {mode !== 'web' && <PhonePreview palette={palette} label={label} />}
  </div>
);

/**
 * What the draft looks like in the game client and in the phone app, before it is applied. Nothing here applies a theme: the pane only draws the
 * palette it is given. "Compare with" draws a second theme beside it (any theme that has a palette).
 */
export const PreviewPane: React.FC<PreviewPaneProps> = ({ palette, label }) => {
  const [mode, setMode] = useState<PreviewMode>('both');
  const [compareId, setCompareId] = useState('');
  const comparable = listThemeChoices().filter((choice) => paletteForThemeId(choice.id) !== null);
  const compare = compareId ? paletteForThemeId(compareId) : null;
  const compareLabel = comparable.find((c) => c.id === compareId)?.label ?? '';

  return (
    <div className={styles.previewPane} aria-label="Preview">
      <div className={styles.previewControls}>
        <div className={styles.modeSwitch} role="radiogroup" aria-label="Preview of">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} data-selected={mode === m.id} onClick={() => setMode(m.id)}>
              {m.text}
            </button>
          ))}
        </div>
        <label className={styles.compareLabel}>
          Compare with
          <select aria-label="Compare with" value={compareId} onChange={(e) => setCompareId(e.target.value)}>
            <option value="">Nothing</option>
            {comparable.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {palette ? (
        <div className={styles.previewColumns}>
          <Column palette={palette} label={label} mode={mode} />
          {compare && <Column palette={compare} label={compareLabel} mode={mode} />}
        </div>
      ) : (
        <div className={styles.note}>{label} has no palette to draw. Make a copy of a theme with “New from selected” to preview it.</div>
      )}
    </div>
  );
};

export default PreviewPane;
