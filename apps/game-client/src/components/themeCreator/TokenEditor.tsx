import React, { useEffect, useState } from 'react';
import { warningsForKey, type ContrastRow } from '../../features/hudLayout/themeContrast';
import {
  formatRgba,
  getTokenValue,
  isHex,
  rgbaAlpha,
  setTokenValue,
  TOKEN_GROUPS,
  tokenToHex,
  valueFromHex,
  type TokenField,
} from '../../features/hudLayout/themeEditorModel';
import type { ThemePalette } from '../../features/hudLayout/themePalettes';
import styles from '../../styles/ThemeCreator.module.scss';
import { ContrastHints } from './ContrastHints';

export interface TokenEditorProps {
  palette: ThemePalette;
  /** The palette the theme started this editing session with: what Reset token and Reset theme go back to. */
  baseline: ThemePalette;
  warnings: readonly ContrastRow[];
  onChange: (next: ThemePalette) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

interface RowProps {
  field: TokenField;
  value: string;
  baselineValue: string;
  warnings: readonly ContrastRow[];
  onValue: (value: string) => void;
}

/**
 * One token. The row is keyed by the token's key and never moves while a value is typed (SETTINGS-08). The text field keeps what is being
 * typed until it is a valid #rrggbb, and shows the last valid value again when it loses focus with a bad one.
 */
const TokenRow: React.FC<RowProps> = ({ field, value, baselineValue, warnings, onValue }) => {
  const [draft, setDraft] = useState<string | null>(null);
  // a value that changes from outside (undo, redo, reset) replaces whatever half-typed text was in the field
  useEffect(() => setDraft(null), [value]);
  const hex = tokenToHex(field.kind, value);
  const text = draft ?? hex;
  const invalid = draft !== null && !isHex(draft);

  return (
    <div className={styles.tokenRow} data-token={field.key}>
      <div className={styles.tokenName} title={field.hint}>
        {field.label}
      </div>
      {field.kind === 'scheme' ? (
        <div className={styles.schemeToggle} role="radiogroup" aria-label={field.label}>
          {(['dark', 'light'] as const).map((choice) => (
            <button key={choice} type="button" role="radio" aria-checked={value === choice} data-selected={value === choice} onClick={() => onValue(choice)}>
              {choice === 'dark' ? 'Dark' : 'Light'}
            </button>
          ))}
        </div>
      ) : (
        <>
          <input
            type="color"
            className={styles.colorInput}
            aria-label={`${field.label} colour`}
            value={hex || '#000000'}
            onChange={(e) => {
              setDraft(null);
              onValue(valueFromHex(field.kind, e.target.value, value));
            }}
          />
          <input
            type="text"
            className={styles.hexInput}
            aria-label={`${field.label} value`}
            aria-invalid={invalid}
            spellCheck={false}
            maxLength={7}
            value={text}
            onChange={(e) => {
              const typed = e.target.value;
              setDraft(typed);
              if (isHex(typed)) onValue(valueFromHex(field.kind, typed, value));
            }}
            onBlur={() => setDraft(null)}
          />
          {field.kind === 'rgba' && (
            <input
              type="number"
              className={styles.alphaInput}
              aria-label={`${field.label} opacity`}
              min={0}
              max={1}
              step={0.05}
              value={rgbaAlpha(value)}
              onChange={(e) => {
                const alpha = Number(e.target.value);
                if (e.target.value !== '' && Number.isFinite(alpha) && alpha >= 0 && alpha <= 1) onValue(formatRgba(hex || '#000000', alpha));
              }}
            />
          )}
        </>
      )}
      <button
        type="button"
        className={styles.smallButton}
        aria-label={`Reset ${field.label}`}
        disabled={value === baselineValue}
        onClick={() => {
          setDraft(null);
          onValue(baselineValue);
        }}
      >
        Reset
      </button>
      <ContrastHints warnings={warnings} />
    </div>
  );
};

/** Every colour of a theme, in groups, with undo and redo and a reset to where the editing began. */
export const TokenEditor: React.FC<TokenEditorProps> = ({ palette, baseline, warnings, onChange, canUndo, canRedo, onUndo, onRedo }) => {
  const changed = JSON.stringify(palette) !== JSON.stringify(baseline);
  return (
    <div className={styles.editor}>
      <div className={styles.toolbar}>
        <button type="button" className={styles.smallButton} onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
        <button type="button" className={styles.smallButton} onClick={onRedo} disabled={!canRedo}>
          Redo
        </button>
        <button type="button" className={styles.smallButton} onClick={() => onChange(JSON.parse(JSON.stringify(baseline)))} disabled={!changed}>
          Reset theme
        </button>
      </div>
      {TOKEN_GROUPS.map((group) => (
        <fieldset key={group.title} className={styles.tokenGroup}>
          <legend>{group.title}</legend>
          {group.fields.map((field) => (
            <TokenRow
              key={field.key}
              field={field}
              value={getTokenValue(palette, field.key)}
              baselineValue={getTokenValue(baseline, field.key)}
              warnings={warningsForKey(warnings, field.key)}
              onValue={(value) => onChange(setTokenValue(palette, field.key, value))}
            />
          ))}
        </fieldset>
      ))}
    </div>
  );
};

export default TokenEditor;
