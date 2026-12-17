import {
  SohGate,
  buildConnectRecord,
  buildInputRecord,
  buildRawRecord,
  buildSessionEndRecord,
  buildSessionStartRecord,
  recordBytes,
  toIsoTimestamp,
  toJsonlLine,
  type SessionLogRecord,
} from '@shatteredarchive/utils-global';

import {
  evictionCandidates,
  isStoreErrorKind,
  type SessionChunk,
  type SessionLogStore,
  type SessionSummary,
} from './sessionLogStore';

/** The event type of text from the MUD: the only one whose SOH marks open and close a hidden-input span. */
const RAW_EVENT = 'game:remote-server:raw';
const INPUT_EVENT = 'game:client:input';

/** Why the recorder stopped by itself. The runtime turns a notice into one local line for the player; no game text. */
export type RecorderNotice = { kind: 'write-failed' } | { kind: 'limit-reached'; limitBytes: number };

export interface RecorderTimers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface SessionLogRecorderDeps {
  store: SessionLogStore;
  now: () => number;
  newId: () => string;
  timers: RecorderTimers;
  notify: (notice: RecorderNotice) => void;
  /** A batch is written once it holds this many records (default 500). */
  maxPendingRecords?: number;
  /** ... or this many bytes (default 256 KiB). A single record larger than this is written alone. */
  maxPendingBytes?: number;
  /** A batch that has not reached either cap is written after this long (default 1000 ms). */
  flushIntervalMs?: number;
}

interface Connection {
  host: string;
  port: number;
  /**
   * One gate per connection, fed by every raw event whether or not logging is on: a password prompt that began before
   * the player turned logging on must still hide what follows it (CLOGREC-01).
   */
  gate: SohGate;
}

interface ActiveSession {
  id: string;
  /** The next chunk number. */
  seq: number;
  pending: string[];
  pendingBytes: number;
  timer: unknown;
  /** Chunks a blocked database refused once (another tab holds an old version); written first on the next flush (E11). */
  retry: SessionChunk[];
  /** True once endSession ran: the session took its last record and is only waiting for its queued writes. */
  ended: boolean;
  /** True once a write failed or the size limit stopped the session: nothing more is written for it. */
  stopped: boolean;
}

/**
 * Turns the game's events into JSONL records in the server's shape and keeps them, in batches, in a SessionLogStore.
 *
 * Pure of the browser: the store, the clock, the timers, the id source and the notice sink are injected, so every path
 * is tested with doubles. One recorder instance per page (the runtime guarantees it). Store calls go through one
 * promise queue, so a session's create, chunks and finish are applied in the order they were issued.
 *
 * What is recorded: output from the MUD, and the lines that were sent. What is never recorded: anything inside a hidden
 * span (a password, bracketed by two SOH marks) and the marks themselves. Typed text cannot open or close a span, as on
 * the server where the client's message reaches the gate JSON-escaped.
 */
export class SessionLogRecorder {
  private readonly deps: SessionLogRecorderDeps;
  private readonly maxPendingRecords: number;
  private readonly maxPendingBytes: number;
  private readonly flushIntervalMs: number;

  private enabled = false;
  private limitBytes: number | undefined;
  private connection: Connection | null = null;
  private session: ActiveSession | null = null;
  private disposed = false;
  private queue: Promise<void> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  constructor(deps: SessionLogRecorderDeps) {
    this.deps = deps;
    this.maxPendingRecords = deps.maxPendingRecords ?? 500;
    this.maxPendingBytes = deps.maxPendingBytes ?? 256 * 1024;
    this.flushIntervalMs = deps.flushIntervalMs ?? 1000;
  }

  // ---- events from the game --------------------------------------------------------------------------------------

  /** A connection opened. The target is read now, never later from state that may have changed (CONNLIFE-03). */
  onOpen(host: string, port: number): void {
    if (this.disposed) return;
    // An open with no close before it (a missed event): the old connection is over.
    if (this.connection || this.session) this.finishConnection('replaced by a new connection');
    this.connection = { host, port, gate: this.newGate() };
    if (this.enabled) this.startSession(this.connection, false);
  }

  /** Text from the MUD. `atMs` is the event's own receive time (E13). */
  onRaw(data: string, atMs: number): void {
    if (this.disposed) return;
    const connection = this.ensureConnection();
    if (connection.gate.shouldDrop(RAW_EVENT, data)) return;
    const session = this.session;
    if (!session) return;
    this.push(session, buildRawRecord(data, toIsoTimestamp(this.timeOr(atMs))));
  }

  /** A line that was physically sent, by the player, a script or Autopilot (E12). */
  onCommand(text: string): void {
    if (this.disposed) return;
    const connection = this.connection;
    if (!connection) return;
    if (connection.gate.shouldDrop(INPUT_EVENT, text)) return;
    const session = this.session;
    if (!session) return;
    this.push(session, buildInputRecord(text, toIsoTimestamp(this.deps.now())));
  }

  /** The connection closed. Safe to call twice: the second call finds nothing to end (CONNLIFE-01). */
  onClose(): void {
    if (this.disposed) return;
    if (!this.connection && !this.session) return;
    this.finishConnection('connection closed');
  }

  /** The page is going away or hidden: write what is pending now (CLOGREC-03). */
  onPageHide(): void {
    const session = this.session;
    if (session) this.flushSession(session);
  }

  // ---- settings ---------------------------------------------------------------------------------------------------

  /** Logging on or off. Turning it on while a connection is open starts a session at once (E2); off ends it (E3). */
  setEnabled(on: boolean): void {
    if (this.disposed || on === this.enabled) return;
    this.enabled = on;
    if (on) {
      if (this.connection && !this.session) this.startSession(this.connection, true);
    } else if (this.session) {
      this.endSession(this.session, 'logging turned off');
    }
  }

  /** The cap on everything stored, in bytes; anything that is not a positive finite number means no limit. */
  setLimit(limitBytes: number | undefined): void {
    this.limitBytes =
      typeof limitBytes === 'number' && Number.isFinite(limitBytes) && limitBytes > 0 ? limitBytes : undefined;
  }

  /** Delete finished sessions, oldest first, until the stored total fits the limit (the window asks before calling). */
  enforceLimit(): Promise<void> {
    const active = this.session;
    return this.run(null, async () => {
      await this.evictForLimit(active);
    });
  }

  // ---- reads for the window ---------------------------------------------------------------------------------------

  /** The id of the session being written, so the window can refuse to delete it (E8). */
  activeSessionId(): string | undefined {
    return this.session?.id;
  }

  /** Called after the stored sessions changed. Returns the unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Write what is pending and resolve when every queued store call has finished. */
  flush(): Promise<void> {
    const session = this.session;
    if (session) this.flushSession(session);
    return this.queue;
  }

  /** End the session in an orderly way and ignore every later event; the runtime's stop function calls this. */
  dispose(): Promise<void> {
    if (this.disposed) return this.queue;
    if (this.session) this.endSession(this.session, 'recorder stopped');
    this.disposed = true;
    this.connection = null;
    this.listeners.clear();
    return this.queue;
  }

  // ---- sessions ---------------------------------------------------------------------------------------------------

  private newGate(): SohGate {
    return new SohGate({ enabled: true, sohToggleEventTypes: [RAW_EVENT], now: this.deps.now });
  }

  private ensureConnection(): Connection {
    // Raw text before any open event (the recorder started mid-connection): the target is unknown, the gate still works.
    this.connection ??= { host: '', port: 0, gate: this.newGate() };
    return this.connection;
  }

  private timeOr(atMs: number): number {
    return Number.isFinite(atMs) ? atMs : this.deps.now();
  }

  private finishConnection(reason: string): void {
    if (this.session) this.endSession(this.session, reason);
    this.connection = null;
  }

  private startSession(connection: Connection, startedMidConnection: boolean): void {
    const startedAt = this.deps.now();
    const id = this.deps.newId();
    const session: ActiveSession = {
      id,
      seq: 0,
      pending: [],
      pendingBytes: 0,
      timer: null,
      retry: [],
      ended: false,
      stopped: false,
    };
    this.session = session;

    const summary: SessionSummary = {
      id,
      host: connection.host,
      port: connection.port,
      startedAt,
      lastWriteAt: startedAt,
      records: 0,
      bytes: 0,
      startedMidConnection,
    };
    // Tell listeners only once the row exists: a window that refreshes on this notice must be able to read it.
    this.run(session, async () => {
      await this.deps.store.createSession(summary);
      this.emitChange();
    });

    const at = toIsoTimestamp(startedAt);
    this.push(
      session,
      buildSessionStartRecord({ host: connection.host, port: connection.port, startedMidConnection }, at),
    );
    if (connection.host) this.push(session, buildConnectRecord(connection.host, connection.port, at));
  }

  private endSession(session: ActiveSession, reason: string): void {
    this.session = null;
    session.ended = true;
    const endedAt = this.deps.now();

    const line = toJsonlLine(buildSessionEndRecord(reason, toIsoTimestamp(endedAt)));
    session.pending.push(line);
    session.pendingBytes += recordBytes(line);
    this.flushSession(session);
    this.run(session, async () => {
      await this.deps.store.finishSession(session.id, endedAt, reason);
      this.emitChange();
    });
  }

  // ---- batching ---------------------------------------------------------------------------------------------------

  private push(session: ActiveSession, record: SessionLogRecord): void {
    const line = toJsonlLine(record);
    const bytes = recordBytes(line);
    // Keep a batch within the byte cap: write what is waiting first, then start a new batch with this record.
    if (session.pending.length > 0 && session.pendingBytes + bytes > this.maxPendingBytes) this.flushSession(session);
    session.pending.push(line);
    session.pendingBytes += bytes;
    if (session.pending.length >= this.maxPendingRecords || session.pendingBytes >= this.maxPendingBytes) {
      this.flushSession(session);
    } else {
      this.armTimer(session);
    }
  }

  private armTimer(session: ActiveSession): void {
    if (session.timer !== null) return;
    session.timer = this.deps.timers.set(() => {
      session.timer = null;
      this.flushSession(session);
    }, this.flushIntervalMs);
  }

  private flushSession(session: ActiveSession): void {
    if (session.timer !== null) {
      this.deps.timers.clear(session.timer);
      session.timer = null;
    }
    // A chunk a blocked database refused goes first, so chunks stay in order; it is tried only once more.
    for (const refused of session.retry.splice(0)) this.queueAppend(session, refused, true);
    if (session.pending.length === 0) return;
    const chunk: SessionChunk = {
      seq: session.seq,
      text: session.pending.join(''),
      records: session.pending.length,
      bytes: session.pendingBytes,
      lastWriteAt: this.deps.now(),
    };
    session.seq += 1;
    session.pending = [];
    session.pendingBytes = 0;
    this.queueAppend(session, chunk, false);
  }

  private queueAppend(session: ActiveSession, chunk: SessionChunk, isRetry: boolean): void {
    this.run(session, async () => {
      try {
        await this.deps.store.appendChunk(session.id, chunk);
      } catch (err) {
        if (!isRetry && isStoreErrorKind(err, 'blocked')) {
          session.retry.push(chunk);
          this.armTimer(session);
          return;
        }
        throw err;
      }
      await this.evictForLimit(session);
      this.emitChange();
    });
  }

  // ---- the store queue, the limit and failures ----------------------------------------------------------------------

  /**
   * Run a store call after every earlier one. A failure stops that session (C32) and never breaks the queue; a task
   * for a session that already stopped is skipped.
   */
  private run(session: ActiveSession | null, task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(async () => {
      if (session?.stopped) return;
      try {
        await task();
      } catch {
        if (session) await this.stopAfterFailure(session);
      }
    });
    return this.queue;
  }

  private async stopAfterFailure(session: ActiveSession): Promise<void> {
    this.halt(session);
    this.tell({ kind: 'write-failed' });
    // Best effort: mark the session finished so the window does not show it as recording. Earlier chunks stay stored.
    try {
      await this.deps.store.finishSession(session.id, this.deps.now(), 'write failed');
    } catch {
      // The store is what failed; the session shows as interrupted after a while.
    }
    this.emitChange();
  }

  private halt(session: ActiveSession): void {
    session.stopped = true;
    session.pending = [];
    session.pendingBytes = 0;
    session.retry = [];
    if (session.timer !== null) {
      this.deps.timers.clear(session.timer);
      session.timer = null;
    }
    if (this.session === session) this.session = null;
  }

  /**
   * Keep the stored total within the limit: delete finished sessions, oldest first, never the active one and never one
   * another tab is still writing. If the active session alone is still over, stop it with a notice and keep what it wrote.
   */
  private async evictForLimit(active: ActiveSession | null): Promise<void> {
    const limit = this.limitBytes;
    if (limit === undefined) return;
    let total = await this.deps.store.totalBytes();
    if (total <= limit) return;

    const now = this.deps.now();
    const sessions = await this.deps.store.listSessions();
    for (const victim of evictionCandidates(sessions, active?.id, now)) {
      await this.deps.store.deleteSession(victim.id);
      total -= victim.bytes;
      if (total <= limit) return;
    }

    // A session that already ended in an orderly way is not "stopped" by the limit: it is simply the newest and stays,
    // and the next session's first write deletes it if it is still over.
    if (active && !active.stopped && !active.ended) {
      this.halt(active);
      this.tell({ kind: 'limit-reached', limitBytes: limit });
      try {
        await this.deps.store.finishSession(active.id, this.deps.now(), 'size limit reached');
      } catch {
        // The earlier chunks are stored; the session shows as interrupted after a while.
      }
    }
  }

  private tell(notice: RecorderNotice): void {
    try {
      this.deps.notify(notice);
    } catch {
      // The notice sink must never break the store queue.
    }
  }

  private emitChange(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch {
        // A faulty listener must not stop the recorder.
      }
    }
  }
}
