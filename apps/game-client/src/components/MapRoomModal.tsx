// apps/game-client/src/components/MapRoomModal.tsx
//
// A room's description in a terminal-styled popup, with the colours the game printed it in when play has recorded them. It is drawn on the page,
// not inside the map window (which would clip it), as a sibling of that window so its presses and keys never reach the map.
//
// The text is put in as HTML ON PURPOSE: the converter escapes every character of the text before it adds its own colour spans.

import React from 'react';
import { createPortal } from 'react-dom';
import { ansiToHtml } from '@shatteredarchive/utils-client/ansi-to-html';
import type { ApiError, RoomLook, WorldMapApi } from '../features/worldmap/api';
import { MapHistory } from '../features/mapHistory';
import { displayText } from '../features/worldmap/roomText';
import { useResizableModal } from '../hooks/useResizableModal';
import { useWindowLayer } from '../hooks/useWindowLayer';
import styles from '../styles/MapRoomModal.module.scss';
import { ResizeGrip } from './ResizeGrip';

export interface MapRoomModalProps {
  api: WorldMapApi;
  roomId: string;
  /** The room's name on the map, shown while the text loads. */
  title: string;
  onClose: () => void;
  /** The map is the DSL's: only it has a description history (a local-only build). */
  history?: boolean;
}

type Answer = { state: 'loading' } | { state: 'failed'; error: ApiError } | { state: 'ready'; look: RoomLook };

const SOURCE_NOTES: Partial<Record<RoomLook['source'], string>> = {
  map: 'Plain text from the map: nobody has recorded this room’s colours yet.',
  mine: 'A room you added: this is what this device knows about it.',
};

const Printed: React.FC<{ text: string; seen: boolean; className?: string }> = ({ text, seen, className }) => (
  <div className={className} dangerouslySetInnerHTML={{ __html: ansiToHtml(displayText(text, seen)) }} />
);

const Look: React.FC<{ look: RoomLook }> = ({ look }) => {
  const seen = look.source === 'observed';
  const note = SOURCE_NOTES[look.source];
  return (
    <>
      <div className={styles.terminal}>
        {look.rawTitle !== undefined ? <Printed text={look.rawTitle} seen={seen} /> : <div>{look.title}</div>}
        {look.rawDescription !== undefined ? (
          <Printed text={look.rawDescription} seen={seen} />
        ) : (
          <div className={styles.dim}>No description is known for this room.</div>
        )}
        {look.exitsLine !== undefined && <Printed text={look.exitsLine} seen={seen} />}
      </div>
      {note && <p className={styles.note}>{note}</p>}
    </>
  );
};

const MapRoomModal: React.FC<MapRoomModalProps> = ({ api, roomId, title, onClose, history = false }) => {
  const [answer, setAnswer] = React.useState<Answer>({ state: 'loading' });
  const [earlier, setEarlier] = React.useState(false);
  const [asked, setAsked] = React.useState(roomId);
  if (asked !== roomId) {
    setAsked(roomId);
    setAnswer({ state: 'loading' });
    setEarlier(false);
  }
  // a room the player added is known only here: there is nothing to ask the site about it
  const offered = MapHistory !== null && history && answer.state === 'ready' && answer.look.source !== 'mine';

  React.useEffect(() => {
    const controller = new AbortController();
    void api.getLook(roomId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setAnswer(result.ok ? { state: 'ready', look: result.value } : { state: 'failed', error: result.error });
    });
    return () => controller.abort();
  }, [api, roomId]);

  const layer = useWindowLayer({ open: true, onEscape: onClose });
  const { attach: resizeAttach, style: resizeStyle, gripProps: resizeGrip } = useResizableModal({
    storageKey: 'shatteredarchive:modal-size:MapRoomModal:v1',
    centered: true,
  });

  return createPortal(
    <div className={styles.backdrop} style={{ zIndex: layer.zIndex }}>
      <div ref={resizeAttach} className={styles.modal} role="dialog" aria-modal="true" aria-label="Room description" style={resizeStyle}>
        <header className={styles.header}>
          <div className={styles.title}>{title}</div>
          <button type="button" className={styles.close} aria-label="Close the description" autoFocus onClick={onClose}>
            ✕
          </button>
        </header>
        <div className={styles.body}>
          {answer.state === 'loading' && <p className={styles.note}>Loading the description…</p>}
          {answer.state === 'failed' && (
            <p className={styles.note} role="alert">
              {answer.error.kind === 'offline' ? 'The map is offline.' : 'The description could not be loaded.'}
            </p>
          )}
          {offered && (
            <div className={styles.tabs} role="tablist" aria-label="Room text">
              <button type="button" role="tab" aria-selected={!earlier} onClick={() => setEarlier(false)}>
                Now
              </button>
              <button type="button" role="tab" aria-selected={earlier} onClick={() => setEarlier(true)}>
                History
              </button>
            </div>
          )}
          {offered && earlier && MapHistory ? (
            <React.Suspense fallback={<p className={styles.note}>Loading…</p>}>
              <MapHistory roomId={roomId} />
            </React.Suspense>
          ) : (
            answer.state === 'ready' && <Look look={answer.look} />
          )}
        </div>
        <ResizeGrip {...resizeGrip} />
      </div>
    </div>,
    document.body,
  );
};

export default MapRoomModal;
