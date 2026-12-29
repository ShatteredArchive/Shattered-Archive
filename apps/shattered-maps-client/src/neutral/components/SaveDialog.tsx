import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { WorldInfo } from '../service/serviceClient';
import { useService } from '../service/serviceState';
import styles from '../../styles/PublishDialog.module.scss';

/**
 * Save to server, asked first: nothing is stored until the confirm button is pressed. It says which world and which revision the save
 * would make, counts what changed since the shared map was loaded, and says that everyone sees it once saved and that saving does not
 * publish. Cancel and Escape store nothing. The save itself, its refusals and its notices are the bridge's: the dialog closes when the
 * attempt is over, and the page shows what came of it. It follows the focus and Escape rules of the Publish dialog and shares its styles.
 */

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export default function SaveDialog({ onClose }: { onClose: () => void }) {
  const { save, saveSummary, world, worlds } = useService()!; // only the file bar opens this, and only in service mode
  const summary = useMemo(() => saveSummary(), [saveSummary]); // compares whole maps: once, when the dialog opens
  const [saving, setSaving] = useState(false);
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);

  // focus goes into the dialog (not onto the confirm button: Enter must not save by accident) and back to what opened it
  useEffect(() => {
    const opener = document.activeElement;
    box.current!.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const name = (worlds.find((w) => w.id === world) as WorldInfo).name; // the file bar offers Save only for a world the list holds
  const parts = summary.changed
    ? ([
        [summary.changed.continents, 'continent'],
        [summary.changed.areas, 'area'],
        [summary.changed.subzones, 'subzone'],
        [summary.changed.rooms, 'room'],
        [summary.changed.links, 'link'],
      ] as const)
        .filter(([n]) => n > 0)
        .map(([n, one]) => plural(n, one))
    : [];
  const also = [summary.log ? 'the review decisions' : null, summary.layout ? 'the arranged layout' : null].filter((x): x is string => x !== null);

  const confirm = async (): Promise<void> => {
    setSaving(true);
    await save();
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      if (!saving) onClose();
      return;
    }
    if (event.key !== 'Tab' || !box.current) return;
    const items = Array.from(box.current.querySelectorAll<HTMLElement>('button:not(:disabled)'));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      box.current.focus();
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className={styles.backdrop}>
      <div ref={box} className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3 id={titleId}>Save to the shared map</h3>
        <p>
          Save your changes as revision {summary.nextRevision} of {name}?
        </p>
        <p>
          {summary.changed === null
            ? 'The changes could not be itemised; all of them are saved.'
            : parts.length > 0
              ? `Changed since you loaded it: ${parts.join(', ')}.`
              : 'No room, link or area changed.'}
          {summary.removed > 0 ? ` Deleted: ${plural(summary.removed, 'entry')}.` : ''}
          {also.length > 0 ? ` Also saved: ${also.join(' and ')}.` : ''}
        </p>
        <p className={styles.dim}>Everyone who opens this map sees it once it is saved. Saving does not publish it to the game clients.</p>

        <div className={styles.buttons}>
          <button type="button" disabled={saving} onClick={() => void confirm()}>
            {saving ? 'Saving…' : `Save revision ${summary.nextRevision}`}
          </button>
          <button type="button" disabled={saving} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
