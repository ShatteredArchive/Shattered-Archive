import { useService } from '../service/serviceState';
import styles from '../../styles/DraftBanner.module.scss';

/**
 * Offered when this browser holds unsaved work from an earlier visit. Fresh (the shared map has not moved since): restore it, download
 * it, or discard it. Stale (someone saved in between): restoring would put old data back over theirs, so it can only be downloaded or
 * discarded. A draft the one-world editor left behind belongs to no world, so it is never restored: it can be downloaded, or the message
 * can be hidden (the draft itself stays in the browser).
 */

export default function DraftBanner() {
  const service = useService();
  const offer = service?.draftOffer ?? null;
  const legacy = service?.legacyDraft ?? null;
  if (!service || (!offer && !legacy)) return null;
  const { restoreDraft, discardDraft, downloadDraft, downloadLegacyDraft, hideLegacyDraft } = service;

  const legacyNote = legacy && (
    <div className={styles.draft} role="status">
      <span className={styles.text}>
        This browser holds unsaved work from the earlier one-map editor, from before there were separate worlds. It cannot be put back into either world. Download it to keep it, or hide this message (it stays in the browser).
      </span>
      <span className={styles.actions}>
        <button type="button" onClick={downloadLegacyDraft}>
          Download it
        </button>
        <button type="button" onClick={hideLegacyDraft}>
          Hide this message
        </button>
      </span>
    </div>
  );
  if (!offer) return legacyNote;

  return (
    <>
    {legacyNote}
    <div className={styles.draft} role="status">
      <span className={styles.text}>
        {offer.stale
          ? 'This browser holds unsaved work from an earlier visit, but the shared map has changed since. Download it to keep it, or discard it.'
          : 'This browser holds unsaved work from an earlier visit. Restore it to carry on, or discard it.'}
      </span>
      <span className={styles.actions}>
        {!offer.stale && (
          <button type="button" onClick={restoreDraft}>
            Restore my unsaved work
          </button>
        )}
        <button type="button" onClick={downloadDraft}>
          Download it
        </button>
        <button type="button" onClick={discardDraft}>
          Discard it
        </button>
      </span>
    </div>
    </>
  );
}
