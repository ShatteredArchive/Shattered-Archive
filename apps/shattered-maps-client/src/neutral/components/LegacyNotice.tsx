import { useState } from 'react';
import { downloadText } from '../fileio';
import { dismissLegacy, legacyDocumentText, legacyFileName, shouldOfferLegacy } from '../legacyNotice';
import styles from '../../styles/LegacyNotice.module.scss';

/**
 * A one-time notice for people who used the retired classic editor: their document is still in this browser, and here is a download of
 * it. The Mapper can open that file as a candidates file. Dismissing hides the notice; nothing is ever deleted.
 */

const today = (): string => new Date().toISOString().slice(0, 10);

export default function LegacyNotice() {
  const [shown, setShown] = useState<boolean>(() => shouldOfferLegacy());
  if (!shown) return null;

  const download = (): void => {
    const text = legacyDocumentText();
    if (text !== null) downloadText(legacyFileName(today()), text);
  };
  const dismiss = (): void => {
    dismissLegacy();
    setShown(false);
  };

  return (
    <div className={styles.legacy} role="status">
      <span className={styles.text}>
        The classic editor has been retired. Your last classic document is still saved in this browser: download it before you clear your browser data, and open it here as a
        candidates file to review its rooms into the audited map.
      </span>
      <span className={styles.actions}>
        <button type="button" onClick={download}>
          Download my old classic document
        </button>
        <button type="button" aria-label="Dismiss" onClick={dismiss}>
          ×
        </button>
      </span>
    </div>
  );
}
