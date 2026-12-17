// apps/game-client/src/components/SessionLogsModal.tsx
// Game > Settings > Session Logs…: choose when the client records the game session, set a size limit, and list,
// download and delete the recorded sessions. Recording itself is features/sessionLog; the data and actions are hooks/useSessionLogs.
//
// The window is mounted only while it is open, so every open starts from the stored settings with no half-finished confirm or notice
// left over, and nothing here needs an effect that resets state.
import React, { useState } from 'react';
import styles from '../styles/SessionLogsModal.module.scss';
import { useWindowLayer } from '../hooks/useWindowLayer';
import { useResizableModal } from '../hooks/useResizableModal';
import { useSessionLogs, type SessionRow } from '../hooks/useSessionLogs';
import { ResizeGrip } from './ResizeGrip';
import { StorageUsage } from './StorageUsage';
import { StoredItemList, type StoredItem } from './StoredItemList';
import { limitToField } from '../features/sessionLog/sessionLogFormat';
import { formatBytes, formatWhen } from '../features/storedFiles/storedFilesFormat';
import { parseLimitInput, type LimitUnit, type SessionLogMode } from '../features/sessionLog/sessionLogSettings';
import type { SessionLogStoreErrorKind, SessionSummary } from '../features/sessionLog/sessionLogStore';

export interface SessionLogsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const UNITS: LimitUnit[] = ['KB', 'MB', 'GB'];

const MODES: Array<{ mode: SessionLogMode; label: string; hint: string }> = [
  { mode: 'off', label: 'Off', hint: 'Nothing is recorded.' },
  { mode: 'session', label: 'This browser session', hint: 'Record every connection until this tab is closed.' },
  { mode: 'always', label: 'Always', hint: 'Record every connection, on every visit, until you turn it off.' },
];

const UNAVAILABLE_TEXT: Record<SessionLogStoreErrorKind, string> = {
  unavailable:
    'This browser does not allow session logs to be stored (private browsing can block it). Nothing is being recorded.',
  blocked: 'Another tab is holding the session log database. Close the other tabs of this game, then reopen this window.',
  quota: 'The browser has no room left for session logs. Delete sessions here or free browser storage.',
  missing: 'Session logs could not be read from browser storage.',
  failed: 'Session logs could not be read from browser storage.',
};

const LIMIT_ERROR_TEXT = {
  'not-a-number': 'Enter a number, for example 50.',
  'not-positive': 'The limit must be more than zero. Leave the field empty for no limit.',
  'too-small': 'The limit must be at least one byte.',
  'too-large': 'That limit is too large to count. Enter a smaller number.',
} as const;

const STATUS_TEXT: Record<SessionRow['status'], string> = {
  recording: 'Recording',
  complete: 'Complete',
  interrupted: 'Interrupted',
};

const STATUS_TONE: Record<SessionRow['status'], 'ok' | 'warn' | 'plain'> = {
  recording: 'ok',
  interrupted: 'warn',
  complete: 'plain',
};

/** One recorded session as a row of the shared list: its start time is the title, so the buttons read "Download log of <when>". */
function toItem(row: SessionRow): StoredItem {
  const where = row.host ? `${row.host}:${row.port}` : 'Unknown server';
  return {
    id: row.id,
    title: formatWhen(row.startedAt),
    meta: `${where} · ${formatBytes(row.bytes)} · ${row.records} ${row.records === 1 ? 'record' : 'records'}${
      row.startedMidConnection ? ' · started mid-connection' : ''
    }`,
    badge: { text: STATUS_TEXT[row.status], tone: STATUS_TONE[row.status] },
  };
}

interface LimitControlsProps {
  limitBytes: number | undefined;
  previewLimit: (limitBytes: number | undefined) => SessionSummary[];
  applyLimit: (limitBytes: number | undefined) => Promise<void>;
}

/**
 * The limit field, its unit and its two buttons. The window keys it by the stored limit, so a limit that changes (this window's
 * confirm, or another tab) remounts it with the field showing the stored value and no confirm left open.
 */
const LimitControls: React.FC<LimitControlsProps> = ({ limitBytes, previewLimit, applyLimit }) => {
  const initial = limitToField(limitBytes);
  const [text, setText] = useState(initial.text);
  const [unit, setUnit] = useState<LimitUnit>(initial.unit);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ bytes: number; victims: SessionSummary[] } | null>(null);

  const setLimit = () => {
    const parsed = parseLimitInput(text, unit);
    if (!parsed.ok) {
      setError(LIMIT_ERROR_TEXT[parsed.reason]);
      return;
    }
    setError(null);
    const victims = previewLimit(parsed.bytes);
    if (parsed.bytes !== undefined && victims.length > 0) {
      setPending({ bytes: parsed.bytes, victims });
      return;
    }
    setPending(null);
    void applyLimit(parsed.bytes);
  };

  const clearLimit = () => {
    setText('');
    setError(null);
    setPending(null);
    void applyLimit(undefined);
  };

  const pendingBytes = pending ? pending.victims.reduce((sum, s) => sum + s.bytes, 0) : 0;

  return (
    <div className={styles.group}>
      <div className={styles.legend}>Size limit</div>
      <div className={styles.limitRow}>
        <input
          className={styles.limitInput}
          type="text"
          inputMode="decimal"
          aria-label="Size limit"
          placeholder="No limit"
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
        <select
          className={styles.unitSelect}
          aria-label="Size limit unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value as LimitUnit)}
        >
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <button type="button" className={styles.button} onClick={setLimit}>
          Set limit
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={clearLimit}
          disabled={limitBytes === undefined && text === ''}
        >
          No limit
        </button>
      </div>
      <div className={styles.hint}>
        {limitBytes === undefined
          ? 'No limit: sessions are kept until you delete them.'
          : `Limit: ${formatBytes(limitBytes)}. When it is reached the oldest finished sessions are deleted first.`}
      </div>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {pending && (
        <div className={styles.confirm} role="alert">
          <div>
            This limit would delete {pending.victims.length} finished{' '}
            {pending.victims.length === 1 ? 'session' : 'sessions'} ({formatBytes(pendingBytes)}), oldest first.
          </div>
          <div className={styles.confirmButtons}>
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => {
                setPending(null);
                void applyLimit(pending.bytes);
              }}
            >
              Delete {pending.victims.length} and set limit
            </button>
            <button type="button" className={styles.button} onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const SessionLogsWindow: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const logs = useSessionLogs();
  const { settings } = logs;
  const [notice, setNotice] = useState<string | null>(null);

  const layer = useWindowLayer({ open: true, onEscape: () => onClose() });
  const { attach: resizeAttach, style: resizeStyle, gripProps: resizeGrip } = useResizableModal({
    storageKey: 'shatteredarchive:modal-size:SessionLogsModal:v1',
    centered: true,
  });

  const unavailable = logs.state.kind === 'unavailable' ? logs.state.reason : null;
  const ready = logs.state.kind === 'ready' ? logs.state : null;

  const statusOf = new Map(ready?.sessions.map((row) => [row.id, row.status]) ?? []);

  const onDelete = async (id: string) => {
    const result = await logs.remove(id);
    if (!result.ok) {
      setNotice(
        result.reason === 'recording'
          ? 'That session is still being recorded. Turn recording off first, then delete it.'
          : 'The session could not be deleted.',
      );
    }
  };

  const onDownload = async (id: string) => {
    const result = await logs.download(id);
    if (!result.ok) setNotice('The file could not be built.');
  };

  return (
    <div className={styles.backdrop} style={{ zIndex: layer.zIndex }}>
      <div
        ref={resizeAttach}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label="Session Logs"
        style={resizeStyle}
      >
        <div className={styles.header}>
          <div className={styles.title}>Session Logs</div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {unavailable && (
            <div className={styles.error} role="alert">
              {UNAVAILABLE_TEXT[unavailable]}
            </div>
          )}

          <fieldset className={styles.group} disabled={unavailable === 'unavailable'}>
            <legend className={styles.legend}>Record my game sessions</legend>
            {MODES.map((m) => (
              <label key={m.mode} className={styles.radioRow}>
                <input
                  type="radio"
                  name="session-log-mode"
                  checked={settings.mode === m.mode}
                  onChange={() => logs.setMode(m.mode)}
                />
                <span>
                  <span className={styles.radioLabel}>{m.label}</span>
                  <span className={styles.hint}> — {m.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <LimitControls
            key={settings.limitBytes ?? 'none'}
            limitBytes={settings.limitBytes}
            previewLimit={logs.previewLimit}
            applyLimit={logs.applyLimit}
          />

          <div className={styles.help}>
            <ul className={styles.bullets}>
              <li>
                A session holds what the game sends you and the commands you send, one JSON line each, like the server's own
                logs.
              </li>
              <li>Text you type while the game asks for a password is not recorded.</li>
              <li>Sessions stay in this browser on this device. Nothing is uploaded.</li>
              <li>
                A log can contain your character name and what happened in the game. Share one only with someone you trust.
              </li>
            </ul>
          </div>

          {ready && (
            <StorageUsage
              totalBytes={ready.totalBytes}
              count={ready.sessions.length}
              noun={['session', 'sessions']}
              estimate={logs.estimate}
            />
          )}

          {notice && (
            <div className={styles.error} role="alert">
              {notice}
            </div>
          )}

          <div className={styles.legend}>Recorded sessions</div>
          {logs.state.kind === 'loading' && <div className={styles.hint}>Loading…</div>}
          {ready && ready.sessions.length === 0 && (
            <div className={styles.hint}>No sessions yet. Choose a recording mode above, then connect to a game.</div>
          )}
          {ready && ready.sessions.length > 0 && (
            <StoredItemList
              listLabel="Recorded sessions"
              items={ready.sessions.map(toItem)}
              labels={{
                download: (item) => `Download log of ${item.title}`,
                delete: (item) => `Delete log of ${item.title}`,
                confirmDelete: (item) => `Confirm delete of ${item.title}`,
              }}
              onActivity={() => setNotice(null)}
              // A session being written is refused straight away, with the reason; anything else asks first.
              needsConfirm={(item) => statusOf.get(item.id) !== 'recording'}
              onDownload={(item) => void onDownload(item.id)}
              onDelete={(item) => void onDelete(item.id)}
            />
          )}
        </div>

        <div className={styles.footer}>
          <button type="button" className={styles.button} onClick={onClose}>
            Done
          </button>
        </div>
        <ResizeGrip {...resizeGrip} />
      </div>
    </div>
  );
};

export const SessionLogsModal: React.FC<SessionLogsModalProps> = ({ isOpen, onClose }) =>
  isOpen ? <SessionLogsWindow onClose={onClose} /> : null;

export default SessionLogsModal;
