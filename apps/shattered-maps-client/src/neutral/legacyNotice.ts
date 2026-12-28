/**
 * What the retired classic editor left in this browser. It autosaved one document under `dslmapper.autosave`; the editor is gone, but
 * the document may be someone's only copy of work, so the app offers it as a download once and NEVER deletes it (edge case RETIRE-01).
 * The downloaded file is the stored text exactly: the Mapper opens it as a candidates file (the adapter reads DslMapper documents).
 */

/** The classic editor's own key. Kept here only so the document can be found and offered; nothing writes it any more. */
export const LEGACY_KEY = 'dslmapper.autosave';

/** Set when the person dismisses the notice, so it is shown once and not on every visit. */
export const LEGACY_DISMISSED_KEY = 'shatteredmaps.legacy.dismissed';

type Reader = Pick<Storage, 'getItem'>;
type Writer = Pick<Storage, 'setItem'>;

/** The classic document's stored text, or `null` when there is none (or the browser refuses storage). */
export function legacyDocumentText(storage: Reader = window.localStorage): string | null {
  try {
    const text = storage.getItem(LEGACY_KEY);
    return text === null || text.trim() === '' ? null : text;
  } catch {
    return null;
  }
}

/** True when there is a classic document and the person has not dismissed the notice. */
export function shouldOfferLegacy(storage: Reader = window.localStorage): boolean {
  try {
    if (storage.getItem(LEGACY_DISMISSED_KEY) !== null) return false;
  } catch {
    return false;
  }
  return legacyDocumentText(storage) !== null;
}

/** Remembers the dismissal. Only the flag is written: the document is left where it is. */
export function dismissLegacy(storage: Writer = window.localStorage): void {
  try {
    storage.setItem(LEGACY_DISMISSED_KEY, '1');
  } catch {
    // storage is full or refused: the notice may come back next time, which is the safe direction
  }
}

export const legacyFileName = (date: string): string => `classic-map-document-${date}.json`;
