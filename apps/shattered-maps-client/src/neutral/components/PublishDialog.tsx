import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import type { WorldInfo } from '../service/serviceClient';
import { useService } from '../service/serviceState';
import { useNeutral } from '../state';
import styles from '../../styles/PublishDialog.module.scss';

/**
 * Publish, for a builder or higher: says what pressing the button does (the saved map is written as the files the web game client and
 * the mobile client read, and production shows it after the owner's next deploy), and only then asks. The server publishes its SAVED
 * copy at the revision this page shows, so a map that changed since (409) or one that is already out is told as it is and nothing is
 * written. The dialog follows the focus and Escape rules of the Replace dialog.
 */

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

function countOf(map: MapFile): { areas: number; rooms: number } {
  let areas = 0;
  let rooms = 0;
  for (const continent of map.continents) {
    for (const area of continent.areas) {
      areas += 1;
      for (const subzone of area.subzones) rooms += subzone.rooms.length;
    }
  }
  return { areas, rooms };
}

type View = { step: 'ask' } | { step: 'publishing' } | { step: 'failed'; message: string };

export default function PublishDialog({ onClose }: { onClose: () => void }) {
  const { publishNow, revision, world, worlds, publishInfo } = useService()!; // only the account bar opens this, and only in service mode
  const { state } = useNeutral();
  const [view, setView] = useState<View>({ step: 'ask' });
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);

  // focus goes into the dialog and back to what opened it
  useEffect(() => {
    const opener = document.activeElement;
    box.current!.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  const name = (worlds.find((w) => w.id === world) as WorldInfo).name; // the bar offers Publish only for a world the list holds
  const publishing = view.step === 'publishing';
  const counts = countOf(state.audited);

  const confirm = async (): Promise<void> => {
    setView({ step: 'publishing' });
    const out = await publishNow();
    if (out.ok) {
      onClose();
      return;
    }
    setView({ step: 'failed', message: out.code === 'already-published' ? `Revision ${revision} is already published. Save a change first.` : out.message });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      if (!publishing) onClose();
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
        <h3 id={titleId}>Publish {name}</h3>

        {view.step === 'failed' ? (
          <p role="alert" className={styles.problem}>
            {view.message}
          </p>
        ) : (
          <>
            <p>
              Publish the shared map (revision {revision}: {plural(counts.areas, 'area')}, {plural(counts.rooms, 'room')}).
            </p>
            {publishInfo?.release ? (
              <p>This writes the files the web game client and the mobile client read, to your local site and to the DSL repository's release folder. Production shows it after you commit that repository and deploy it.</p>
            ) : (
              <p>This writes the files the web game client and the mobile client read. Production shows it after the owner's next deploy.</p>
            )}
            <p className={styles.dim}>This saved map becomes the published one. Changes made to the private audited file outside this editor are not in it.</p>
          </>
        )}

        <div className={styles.buttons}>
          {view.step !== 'failed' && (
            <button type="button" disabled={publishing} onClick={() => void confirm()}>
              {publishing ? 'Publishing…' : 'Publish'}
            </button>
          )}
          <button type="button" disabled={publishing} onClick={onClose}>
            {view.step === 'failed' ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
