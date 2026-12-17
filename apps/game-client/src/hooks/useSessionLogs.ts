// apps/game-client/src/hooks/useSessionLogs.ts
// What the Session Logs window needs: the stored sessions with their status, the player's settings, and the actions
// (download, delete, set the size limit). Storage and recording live in features/sessionLog; this only reads and calls them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildSessionBlob, sessionFileName } from '../features/sessionLog/sessionLogFile';
import { downloadBlob } from '../features/storedFiles/downloadBlob';
import { readStorageEstimate, type StorageEstimateInfo } from '../features/storedFiles/storageEstimate';
import { getSessionLogRuntime } from '../features/sessionLog/sessionLogRuntime';
import {
  getSessionLogSettings,
  setSessionLogSettings,
  subscribeSessionLogSettings,
  type SessionLogMode,
  type SessionLogSettings,
} from '../features/sessionLog/sessionLogSettings';
import {
  evictionCandidates,
  sessionStatus,
  SessionLogStoreError,
  type SessionLogStoreErrorKind,
  type SessionStatus,
  type SessionSummary,
} from '../features/sessionLog/sessionLogStore';

export interface SessionRow extends SessionSummary {
  status: SessionStatus;
}

export type SessionLogsState =
  | { kind: 'loading' }
  | { kind: 'unavailable'; reason: SessionLogStoreErrorKind }
  | { kind: 'ready'; sessions: SessionRow[]; totalBytes: number };

/** What a delete or a download did. A refusal carries the reason the window shows. */
export type SessionActionResult = { ok: true } | { ok: false; reason: 'recording' | 'missing' | 'failed' };

/** The finished sessions a new limit would delete (oldest first), the same ones the recorder deletes. */
export function sessionsThatLimitWouldDelete(
  sessions: SessionSummary[],
  totalBytes: number,
  limitBytes: number,
  activeId: string | undefined,
  nowMs: number,
): SessionSummary[] {
  const victims: SessionSummary[] = [];
  let total = totalBytes;
  for (const candidate of evictionCandidates(sessions, activeId, nowMs)) {
    if (total <= limitBytes) break;
    victims.push(candidate);
    total -= candidate.bytes;
  }
  return victims;
}

function reasonOf(error: unknown): SessionLogStoreErrorKind {
  return error instanceof SessionLogStoreError ? error.kind : 'failed';
}

export function useSessionLogs() {
  const [state, setState] = useState<SessionLogsState>(() =>
    getSessionLogRuntime() ? { kind: 'loading' } : { kind: 'unavailable', reason: 'unavailable' },
  );
  const [settings, setSettings] = useState<SessionLogSettings>(() => getSessionLogSettings());
  const [estimate, setEstimate] = useState<StorageEstimateInfo | undefined>(undefined);
  const alive = useRef(false);

  const refresh = useCallback(async () => {
    const runtime = getSessionLogRuntime();
    // With no logger running the initial state already says so (nothing to read, nothing to change).
    if (!runtime) return;
    try {
      const [summaries, totalBytes] = await Promise.all([runtime.store.listSessions(), runtime.store.totalBytes()]);
      const now = Date.now();
      const sessions = summaries.map((s) => ({ ...s, status: sessionStatus(s, now) }));
      if (alive.current) setState({ kind: 'ready', sessions, totalBytes });
    } catch (error) {
      if (alive.current) setState({ kind: 'unavailable', reason: reasonOf(error) });
    }
    const next = await readStorageEstimate();
    if (alive.current) setEstimate(next);
  }, []);

  // The hook lives as long as the open window (the window is mounted only while open), so this is its whole lifetime.
  useEffect(() => {
    alive.current = true;
    // The first read is a call-back of its own, not part of the effect body: it only ever sets state after storage answers.
    void Promise.resolve().then(refresh);
    const offSettings = subscribeSessionLogSettings(setSettings);
    const offRecorder = getSessionLogRuntime()?.recorder.subscribe(() => void refresh());
    return () => {
      alive.current = false;
      offSettings();
      offRecorder?.();
    };
  }, [refresh]);

  const setMode = useCallback((mode: SessionLogMode) => {
    setSessionLogSettings({ ...getSessionLogSettings(), mode });
  }, []);

  /** How many finished sessions (and bytes) a limit would delete, for the confirm that comes before it (E7). */
  const previewLimit = useCallback(
    (limitBytes: number | undefined): SessionSummary[] => {
      const runtime = getSessionLogRuntime();
      if (limitBytes === undefined || state.kind !== 'ready' || !runtime) return [];
      return sessionsThatLimitWouldDelete(
        state.sessions,
        state.totalBytes,
        limitBytes,
        runtime.recorder.activeSessionId(),
        Date.now(),
      );
    },
    [state],
  );

  /** Store the limit; the runtime's subscription hands it to the recorder, and enforcing it deletes what no longer fits. */
  const applyLimit = useCallback(
    async (limitBytes: number | undefined) => {
      setSessionLogSettings({ ...getSessionLogSettings(), limitBytes });
      await getSessionLogRuntime()?.recorder.enforceLimit();
      await refresh();
    },
    [refresh],
  );

  const download = useCallback(
    async (id: string): Promise<SessionActionResult> => {
      const runtime = getSessionLogRuntime();
      if (!runtime || state.kind !== 'ready') return { ok: false, reason: 'failed' };
      const summary = state.sessions.find((s) => s.id === id);
      if (!summary) return { ok: false, reason: 'missing' };
      try {
        // Pending text of the session being written is stored first, so the file holds everything up to now.
        await runtime.recorder.flush();
        const blob = await buildSessionBlob(runtime.store, id);
        downloadBlob(blob, sessionFileName(summary));
        return { ok: true };
      } catch {
        return { ok: false, reason: 'failed' };
      }
    },
    [state],
  );

  const remove = useCallback(
    async (id: string): Promise<SessionActionResult> => {
      const runtime = getSessionLogRuntime();
      if (!runtime || state.kind !== 'ready') return { ok: false, reason: 'failed' };
      const row = state.sessions.find((s) => s.id === id);
      if (!row) return { ok: false, reason: 'missing' };
      // The session being written, or one another tab is still writing, is not deleted from under its writer (E8).
      if (row.id === runtime.recorder.activeSessionId() || sessionStatus(row, Date.now()) === 'recording') {
        return { ok: false, reason: 'recording' };
      }
      try {
        await runtime.store.deleteSession(id);
      } catch {
        return { ok: false, reason: 'failed' };
      }
      await refresh();
      return { ok: true };
    },
    [state, refresh],
  );

  return { state, settings, estimate, setMode, previewLimit, applyLimit, download, remove, refresh };
}
