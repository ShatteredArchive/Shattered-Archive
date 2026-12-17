import React, { useEffect, useRef, useState } from 'react';
import { parseCustomThemeDocument, serializeCustomThemeDocument, type RejectedTheme } from '../../features/hudLayout/customThemeDocument';
import { applyMergePlan, countChanges, planMerge, type MergeAction, type MergeStep } from '../../features/hudLayout/customThemeMerge';
import type { CustomTheme } from '../../features/hudLayout/customThemeTypes';
import styles from '../../styles/ThemeCreator.module.scss';

export const THEME_EXPORT_FILE_NAME = 'shattered-archive-themes.json';

export interface ThemeTransferProps {
  /** Every custom theme on this device. */
  themes: readonly CustomTheme[];
  /** The custom theme selected in the creator, if the selection is one. */
  selected?: CustomTheme;
  /** Saves text as a file. Default: a browser download. A seam for tests. */
  download?: (fileName: string, text: string) => void;
  /** Puts text on the clipboard. Default: the browser clipboard. A seam for tests. */
  copy?: (text: string) => Promise<void>;
}

type Scope = 'selected' | 'all';

interface Message {
  kind: 'ok' | 'err';
  text: string;
}

interface Review {
  steps: MergeStep[];
  rejected: RejectedTheme[];
}

const ACTION_LABEL: Record<MergeAction, string> = {
  add: 'New',
  same: 'Already here, identical',
  replace: 'Newer than yours, replaces it',
  'keep-both': 'Differs from yours and is not newer, kept as a second theme',
  'keep-yours': 'Yours is kept',
  'over-limit': 'No room (limit 30), not imported',
};

/** The reader's reasons start with the palette's id ("theme palette "custom-…": ui.bg is not …"); the person importing needs only the rest. */
function plainReason(reason: string): string {
  return reason.replace(/^theme palette "[^"]*": /, '');
}

function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function copyText(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) return Promise.reject(new Error('no clipboard'));
  return navigator.clipboard.writeText(text);
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file);
  });
}

/**
 * Export, copy and import of custom themes. Import never changes anything by itself: the text is read, the merge is PLANNED and shown (what is
 * new, what is the same, what replaces a copy, what is kept as a second theme, what does not fit, what could not be read and why), and only
 * the Import button writes it (E21).
 */
export const ThemeTransfer: React.FC<ThemeTransferProps> = ({ themes, selected, download = downloadText, copy = copyText }) => {
  const [scope, setScope] = useState<Scope>('all');
  const [message, setMessage] = useState<Message | null>(null);
  const [pasted, setPasted] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  // the panel sits at the foot of a scrolling list: bring the review (with its Import button) or the message into view when it appears
  useEffect(() => {
    if (review || message) feedbackRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [review, message]);

  // choosing a built-in after "Selected theme" falls back to all themes, and the control says so
  const effectiveScope: Scope = scope === 'selected' && selected ? 'selected' : 'all';
  const exportThemes = effectiveScope === 'selected' && selected ? [selected] : themes;
  const nothingToExport = exportThemes.length === 0;

  const doDownload = () => {
    download(THEME_EXPORT_FILE_NAME, serializeCustomThemeDocument(exportThemes));
    setMessage({ kind: 'ok', text: `Saved ${exportThemes.length} theme(s) to ${THEME_EXPORT_FILE_NAME}.` });
  };

  const doCopy = async () => {
    try {
      await copy(serializeCustomThemeDocument(exportThemes));
      setMessage({ kind: 'ok', text: `Copied ${exportThemes.length} theme(s) as text.` });
    } catch {
      setMessage({ kind: 'err', text: 'The browser would not copy to the clipboard. Use Download file instead.' });
    }
  };

  const readText = (text: string) => {
    const parsed = parseCustomThemeDocument(text);
    if (parsed.error) {
      setReview(null);
      setMessage({ kind: 'err', text: parsed.error });
      return;
    }
    setMessage(null);
    setReview({ steps: planMerge(themes, parsed.themes, 'import'), rejected: parsed.rejected });
  };

  const readPasted = () => {
    if (!pasted.trim()) {
      setMessage({ kind: 'err', text: 'Paste the theme text first.' });
      return;
    }
    readText(pasted);
  };

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      readText(await readFile(file));
    } catch {
      setMessage({ kind: 'err', text: 'That file could not be read.' });
    }
    // the same file can be chosen again
    input.value = '';
  };

  const doImport = (current: Review) => {
    const outcome = applyMergePlan(current.steps);
    const parts = [
      outcome.added > 0 ? `${outcome.added} new` : '',
      outcome.replaced > 0 ? `${outcome.replaced} replaced` : '',
      outcome.keptBoth > 0 ? `${outcome.keptBoth} kept as a second theme` : '',
    ].filter(Boolean);
    const saved = outcome.added + outcome.replaced + outcome.keptBoth;
    const failed = outcome.failed.length > 0 ? ` ${outcome.failed.length} could not be saved (${outcome.failed[0].reason}).` : '';
    setMessage({ kind: outcome.failed.length > 0 ? 'err' : 'ok', text: `Imported ${saved} theme(s)${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.${failed}` });
    setReview(null);
    setPasted('');
  };

  const cancelReview = () => {
    setReview(null);
    setMessage(null);
  };

  return (
    <fieldset className={styles.transfer} aria-label="Share themes">
      <legend>Share themes</legend>
      <div className={styles.transferRow}>
        <label className={styles.compareLabel}>
          Export
          <select aria-label="Export" value={effectiveScope} onChange={(e) => setScope(e.target.value as Scope)}>
            <option value="all">All my themes</option>
            <option value="selected" disabled={!selected}>
              Selected theme
            </option>
          </select>
        </label>
        <button type="button" className={styles.smallButton} onClick={doDownload} disabled={nothingToExport}>
          Download file
        </button>
        <button type="button" className={styles.smallButton} onClick={() => void doCopy()} disabled={nothingToExport}>
          Copy text
        </button>
      </div>

      <div className={styles.transferRow}>
        <label className={styles.compareLabel}>
          Import from file
          <input type="file" accept=".json,application/json" aria-label="Import from file" onChange={(e) => void onFile(e)} />
        </label>
      </div>
      <label className={styles.nameLabel}>
        Or paste theme text
        <textarea className={styles.transferText} aria-label="Theme text to import" rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </label>
      <div className={styles.transferRow}>
        <button type="button" className={styles.smallButton} onClick={readPasted}>
          Read pasted text
        </button>
      </div>

      <div ref={feedbackRef} className={styles.transferFeedback}>
      {message && (
        <div className={message.kind === 'ok' ? styles.summaryOk : styles.notice} role={message.kind === 'ok' ? 'status' : 'alert'}>
          {message.text}
        </div>
      )}

      {review && (
        <div className={styles.review} role="group" aria-label="Import review">
          <div className={styles.reviewTitle}>Nothing is imported yet. This is what Import will do:</div>
          <ul className={styles.reviewList}>
            {review.steps.map((step, i) => (
              <li key={`${step.incoming.id}-${i}`} data-action={step.action}>
                {ACTION_LABEL[step.action]}: {step.store?.name ?? step.incoming.name}
              </li>
            ))}
          </ul>
          {review.rejected.length > 0 && (
            <ul className={styles.rejectedList} aria-label="Themes that cannot be imported">
              {review.rejected.map((r) => (
                <li key={r.index}>
                  Theme {r.index + 1} is skipped: {plainReason(r.reason)}
                </li>
              ))}
            </ul>
          )}
          <div className={styles.transferRow}>
            <button type="button" className={styles.primaryButton} onClick={() => doImport(review)} disabled={countChanges(review.steps) === 0}>
              Import
            </button>
            <button type="button" className={styles.secondaryButton} onClick={cancelReview}>
              Cancel
            </button>
          </div>
        </div>
      )}
      </div>
    </fieldset>
  );
};

export default ThemeTransfer;
