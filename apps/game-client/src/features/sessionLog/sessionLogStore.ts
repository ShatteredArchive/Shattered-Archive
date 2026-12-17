// What the session recorder needs from a place that keeps session logs. The recorder depends on this interface only,
// so it is tested against an in-memory double; the IndexedDB implementation (and an in-memory one for the window's
// tests) are added next to it.

/** Where a session is, as the window shows it. Never stored: it is worked out from the summary and the clock. */
export type SessionStatus = 'recording' | 'complete' | 'interrupted';

/** One row per session. Updated by spreading, so a field added later survives an update (SETTINGS-07). */
export interface SessionSummary {
  id: string;
  host: string;
  port: number;
  /** Epoch ms. */
  startedAt: number;
  /** Epoch ms. Set only by an orderly end; a session without it was cut off or is still being written. */
  endedAt?: number;
  endReason?: string;
  /** Epoch ms of the last chunk written; how an unfinished session is told from one still recording. */
  lastWriteAt: number;
  records: number;
  /** UTF-8 bytes of the stored JSONL lines. The size limit is measured in this. */
  bytes: number;
  startedMidConnection: boolean;
}

/** One write: a run of whole JSONL lines. */
export interface SessionChunk {
  /** 0, 1, 2 ... within the session; chunks are read back in this order. */
  seq: number;
  text: string;
  records: number;
  bytes: number;
  lastWriteAt: number;
}

export interface SessionLogStore {
  createSession(summary: SessionSummary): Promise<void>;
  /** Writes the chunk and adds its counters to the summary in ONE transaction. */
  appendChunk(sessionId: string, chunk: SessionChunk): Promise<void>;
  finishSession(sessionId: string, endedAt: number, endReason: string): Promise<void>;
  /** Newest first. */
  listSessions(): Promise<SessionSummary[]>;
  /** The chunk texts of a session in `seq` order, one at a time (a long session is never held whole). */
  readChunks(sessionId: string): AsyncIterable<string>;
  /** Removes the summary and every chunk in ONE transaction. */
  deleteSession(sessionId: string): Promise<void>;
  /** The sum of `bytes` over every session. */
  totalBytes(): Promise<number>;
}

/** A session with no end marker and no write for this long is shown as interrupted (another tab may still be writing). */
export const INTERRUPTED_AFTER_MS = 2 * 60 * 1000;

export function sessionStatus(summary: SessionSummary, nowMs: number): SessionStatus {
  if (summary.endedAt !== undefined) return 'complete';
  return nowMs - summary.lastWriteAt < INTERRUPTED_AFTER_MS ? 'recording' : 'interrupted';
}

/**
 * The sessions the size limit may delete, in the order it deletes them: oldest first, never the one being written and
 * never one another tab is still writing. The recorder and the window's "this would delete N sessions" both use this, so
 * what the player is told is what happens.
 */
export function evictionCandidates(
  sessions: SessionSummary[],
  activeId: string | undefined,
  nowMs: number,
): SessionSummary[] {
  return sessions
    .filter((s) => s.id !== activeId && sessionStatus(s, nowMs) !== 'recording')
    .sort((a, b) => a.startedAt - b.startedAt);
}

// ---- errors -----------------------------------------------------------------------------------------------------

/** Why a store call failed, in terms the window can act on. Messages are fixed text: never game text or a setting. */
export type SessionLogStoreErrorKind = 'unavailable' | 'blocked' | 'quota' | 'missing' | 'failed';

const ERROR_MESSAGES: Record<SessionLogStoreErrorKind, string> = {
  unavailable: 'Browser storage for session logs is not available.',
  blocked: 'Another tab is holding the session log database.',
  quota: 'The browser has no room left for session logs.',
  missing: 'The session no longer exists.',
  failed: 'A session log storage operation failed.',
};

export class SessionLogStoreError extends Error {
  readonly kind: SessionLogStoreErrorKind;

  constructor(kind: SessionLogStoreErrorKind) {
    super(ERROR_MESSAGES[kind]);
    this.name = 'SessionLogStoreError';
    this.kind = kind;
  }
}

export function isStoreErrorKind(error: unknown, kind: SessionLogStoreErrorKind): boolean {
  return error instanceof SessionLogStoreError && error.kind === kind;
}

function toStoreError(raw: unknown): SessionLogStoreError {
  if (raw instanceof SessionLogStoreError) return raw;
  const name = (raw as { name?: unknown } | null | undefined)?.name;
  return new SessionLogStoreError(name === 'QuotaExceededError' ? 'quota' : 'failed');
}

// ---- in memory ----------------------------------------------------------------------------------------------------

/** The same contract kept in memory: the window's tests use it, and so does the contract suite as the reference. */
export function memorySessionLogStore(): SessionLogStore {
  const sessions = new Map<string, { summary: SessionSummary; chunks: SessionChunk[] }>();

  return {
    async createSession(summary) {
      sessions.set(summary.id, { summary: { ...summary }, chunks: [] });
    },
    async appendChunk(sessionId, chunk) {
      const current = sessions.get(sessionId);
      if (!current) throw new SessionLogStoreError('missing');
      current.summary = {
        ...current.summary,
        records: current.summary.records + chunk.records,
        bytes: current.summary.bytes + chunk.bytes,
        lastWriteAt: chunk.lastWriteAt,
      };
      current.chunks = [...current.chunks.filter((c) => c.seq !== chunk.seq), { ...chunk }];
    },
    async finishSession(sessionId, endedAt, endReason) {
      const current = sessions.get(sessionId);
      if (current) current.summary = { ...current.summary, endedAt, endReason };
    },
    async listSessions() {
      return [...sessions.values()].map((s) => ({ ...s.summary })).sort((a, b) => b.startedAt - a.startedAt);
    },
    async *readChunks(sessionId) {
      const ordered = [...(sessions.get(sessionId)?.chunks ?? [])].sort((a, b) => a.seq - b.seq);
      for (const chunk of ordered) yield chunk.text;
    },
    async deleteSession(sessionId) {
      sessions.delete(sessionId);
    },
    async totalBytes() {
      return [...sessions.values()].reduce((sum, s) => sum + s.summary.bytes, 0);
    },
  };
}

// ---- IndexedDB ----------------------------------------------------------------------------------------------------

export const SESSION_LOG_DB_NAME = 'sa_session_logs_v1';
const DB_VERSION = 1;
const SESSIONS = 'sessions';
const CHUNKS = 'chunks';

/** A chunk is its own row, keyed by [sessionId, seq], so a long session is never one oversized record and a delete is one range. */
interface ChunkRow {
  sessionId: string;
  seq: number;
  text: string;
}

function openDatabase(name: string, onLost: () => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new SessionLogStoreError('unavailable'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(name, DB_VERSION);
    } catch {
      // Some browsers throw (not fail) when storage is refused, for example in private browsing.
      reject(new SessionLogStoreError('unavailable'));
      return;
    }

    let settled = false;
    request.onupgradeneeded = () => {
      // Version 1 creates both stores. A later version adds its changes behind a check of `event.oldVersion`.
      const db = request.result;
      db.createObjectStore(SESSIONS, { keyPath: 'id' });
      db.createObjectStore(CHUNKS, { keyPath: ['sessionId', 'seq'] });
    };
    // A reject after the promise settled does nothing, so the two failure events need no guard of their own.
    request.onblocked = () => {
      settled = true;
      reject(new SessionLogStoreError('blocked'));
    };
    request.onerror = () => {
      settled = true;
      reject(new SessionLogStoreError('unavailable'));
    };
    request.onsuccess = () => {
      const db = request.result;
      // The open that was reported as blocked can still finish later: give that connection back.
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      db.onversionchange = () => {
        db.close();
        onLost();
      };
      db.onclose = onLost;
      resolve(db);
    };
  });
}

type Work<T> = (tx: IDBTransaction, setResult: (value: T) => void, abortWith: (kind: SessionLogStoreErrorKind) => void) => void;

/** One transaction as a promise: it settles when the transaction completes or aborts, never earlier. */
function transact<T>(
  db: IDBDatabase,
  names: string[],
  mode: IDBTransactionMode,
  work: Work<T>,
  onConnectionBroken: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let result: T | undefined;
    let failure: SessionLogStoreError | null = null;
    let tx: IDBTransaction;
    try {
      tx = db.transaction(names, mode);
    } catch (err) {
      // The connection was closed under us: forget it so the next call opens a new one.
      onConnectionBroken();
      reject(toStoreError(err));
      return;
    }
    tx.oncomplete = () => resolve(result as T);
    // The first error wins: aborting makes every other pending request report an AbortError after it.
    tx.onerror = (event) => {
      failure ??= toStoreError((event.target as IDBRequest).error);
    };
    tx.onabort = () => reject(failure ?? toStoreError(tx.error));
    try {
      work(
        tx,
        (value) => {
          result = value;
        },
        (kind) => {
          failure = new SessionLogStoreError(kind);
          tx.abort();
        },
      );
    } catch (err) {
      // A request the browser refused up front (for example a value that cannot be stored): abort, and onabort settles.
      failure = toStoreError(err);
      tx.abort();
    }
  });
}

/**
 * Sessions and chunks in IndexedDB. One shared connection, opened on first use and reopened after it is closed or
 * another tab asks for an upgrade; a failed open is not cached, so the next call tries again (E1, E11).
 */
export function indexedDbSessionLogStore(dbName: string = SESSION_LOG_DB_NAME): SessionLogStore {
  let connection: Promise<IDBDatabase> | null = null;

  function connect(): Promise<IDBDatabase> {
    if (connection) return connection;
    const attempt = openDatabase(dbName, () => {
      connection = null;
    });
    connection = attempt;
    attempt.catch(() => {
      connection = null;
    });
    return attempt;
  }

  async function run<T>(names: string[], mode: IDBTransactionMode, work: Work<T>): Promise<T> {
    try {
      return await transact<T>(await connect(), names, mode, work, () => {
        connection = null;
      });
    } catch (err) {
      throw toStoreError(err); // whatever the browser threw, the caller sees a SessionLogStoreError
    }
  }

  async function readAllSessions(): Promise<SessionSummary[]> {
    return run<SessionSummary[]>([SESSIONS], 'readonly', (tx, setResult) => {
      const request = tx.objectStore(SESSIONS).getAll();
      request.onsuccess = () => setResult(request.result as SessionSummary[]);
    });
  }

  return {
    async createSession(summary) {
      await run<void>([SESSIONS], 'readwrite', (tx) => {
        tx.objectStore(SESSIONS).put(summary);
      });
    },

    async appendChunk(sessionId, chunk) {
      await run<void>([SESSIONS, CHUNKS], 'readwrite', (tx, _setResult, abortWith) => {
        const sessions = tx.objectStore(SESSIONS);
        const read = sessions.get(sessionId);
        read.onsuccess = () => {
          const current = read.result as SessionSummary | undefined;
          if (!current) {
            abortWith('missing');
            return;
          }
          const row: ChunkRow = { sessionId, seq: chunk.seq, text: chunk.text };
          tx.objectStore(CHUNKS).put(row);
          sessions.put({
            ...current,
            records: current.records + chunk.records,
            bytes: current.bytes + chunk.bytes,
            lastWriteAt: chunk.lastWriteAt,
          });
        };
      });
    },

    async finishSession(sessionId, endedAt, endReason) {
      await run<void>([SESSIONS], 'readwrite', (tx) => {
        const sessions = tx.objectStore(SESSIONS);
        const read = sessions.get(sessionId);
        read.onsuccess = () => {
          const current = read.result as SessionSummary | undefined;
          if (current) sessions.put({ ...current, endedAt, endReason });
        };
      });
    },

    async listSessions() {
      return (await readAllSessions()).sort((a, b) => b.startedAt - a.startedAt);
    },

    async *readChunks(sessionId) {
      let next = 0;
      for (;;) {
        // One chunk per transaction: nothing holds a transaction open while the consumer works.
        const rows = await run<ChunkRow[]>([CHUNKS], 'readonly', (tx, setResult) => {
          const request = tx.objectStore(CHUNKS).getAll(IDBKeyRange.bound([sessionId, next], [sessionId, Infinity]), 1);
          request.onsuccess = () => setResult(request.result as ChunkRow[]);
        });
        if (rows.length === 0) return;
        yield rows[0].text;
        next = rows[0].seq + 1;
      }
    },

    async deleteSession(sessionId) {
      await run<void>([SESSIONS, CHUNKS], 'readwrite', (tx) => {
        tx.objectStore(SESSIONS).delete(sessionId);
        tx.objectStore(CHUNKS).delete(IDBKeyRange.bound([sessionId, 0], [sessionId, Infinity]));
      });
    },

    async totalBytes() {
      return (await readAllSessions()).reduce((sum, s) => sum + s.bytes, 0);
    },
  };
}
