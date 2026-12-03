// A room's earlier descriptions, from the log audit (the local site only). Reached only through ./index.ts behind __MAP_HISTORY_LOCAL__.
import React from 'react';
import { ansiToHtml } from '@shatteredarchive/utils-client/ansi-to-html';
import styles from '../../styles/MapRoomModal.module.scss';
import { siteApiBase } from '../auth/siteApi';
import { displayText } from '../worldmap/roomText';
import { MAP_HISTORY_BUNDLE_MARKER } from './marker';

interface Entry {
  text: string;
  first: string;
  last: string;
}

type Answer = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; entries: Entry[] };

const label = (e: Entry): string =>
  !e.first && !e.last ? 'From the map before the logs' : e.first === e.last ? `Seen ${e.first}` : `Seen ${e.first} to ${e.last}`;

const MapHistory: React.FC<{ roomId: string; fetchFn?: typeof fetch }> = ({ roomId, fetchFn }) => {
  const [answer, setAnswer] = React.useState<Answer>({ state: 'loading' });

  React.useEffect(() => {
    const controller = new AbortController();
    const get = fetchFn ?? fetch;
    void (async () => {
      try {
        const response = await get(`${siteApiBase().replace(/\/+$/, '')}/api/world-map/history/${encodeURIComponent(roomId)}`, { signal: controller.signal });
        const body = response.ok ? ((await response.json()) as { entries?: Entry[] }) : null;
        if (controller.signal.aborted) return;
        setAnswer(body && Array.isArray(body.entries) ? { state: 'ready', entries: body.entries } : { state: 'failed' });
      } catch {
        if (!controller.signal.aborted) setAnswer({ state: 'failed' });
      }
    })();
    return () => controller.abort();
  }, [roomId, fetchFn]);

  return (
    <div className={styles.terminal} data-marker={MAP_HISTORY_BUNDLE_MARKER}>
      {answer.state === 'loading' && <div className={styles.dim}>Loading the history…</div>}
      {answer.state === 'failed' && <div className={styles.dim}>The history could not be loaded.</div>}
      {answer.state === 'ready' && answer.entries.length === 0 && <div className={styles.dim}>Nothing earlier is recorded.</div>}
      {answer.state === 'ready' &&
        answer.entries.map((entry, i) => (
          <React.Fragment key={i}>
            <div className={styles.dim}>{label(entry)}</div>
            {/* the converter escapes every character of the text */}
            <div dangerouslySetInnerHTML={{ __html: ansiToHtml(displayText(entry.text, false)) }} />
          </React.Fragment>
        ))}
    </div>
  );
};

export default MapHistory;
