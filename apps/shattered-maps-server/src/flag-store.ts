import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { unavailable } from './errors.js';

/**
 * Flags for review: a trusted account marks a room or a link ("this looks wrong"), a builder or higher reads the queue and closes
 * each flag. One file in the data folder, replaced whole (written beside it, then renamed over it), so a crash leaves the old queue.
 *
 * The file holds account ids and usernames (Personal data); the routes never send an account id out, only the username and a
 * `mine` marker. The queue is bounded three ways: a note is at most 500 characters, one account has at most 100 open flags, and
 * the file keeps at most `MAX_OPEN` open flags and `MAX_CLOSED` closed ones (the oldest closed flags are dropped first).
 */

export const FLAGS_FILE = 'flags.json';
export const NOTE_MAX = 500;
export const MAX_OPEN_PER_ACCOUNT = 100;
export const MAX_OPEN = 2000;
export const MAX_CLOSED = 1000;

export type FlagStatus = 'open' | 'resolved' | 'dismissed';
export type FlagTargetKind = 'room' | 'link';

export interface Person {
  accountId: string;
  username: string;
}

export interface Flag {
  id: string;
  target: { kind: FlagTargetKind; id: string };
  note: string;
  by: Person;
  at: string;
  status: FlagStatus;
  resolution?: { by: Person; at: string; note: string };
}

interface FlagFile {
  version: 1;
  flags: Flag[];
}

const STATUSES: readonly string[] = ['open', 'resolved', 'dismissed'];

function readFile(raw: unknown): Flag[] {
  const o = raw as { version?: unknown; flags?: unknown } | null;
  if (typeof o !== 'object' || o === null || o.version !== 1 || !Array.isArray(o.flags)) throw new Error('not a flags file');
  for (const f of o.flags as Partial<Flag>[]) {
    const ok =
      typeof f === 'object' &&
      f !== null &&
      typeof f.id === 'string' &&
      typeof f.note === 'string' &&
      typeof f.at === 'string' &&
      typeof f.status === 'string' &&
      STATUSES.includes(f.status) &&
      typeof f.by?.accountId === 'string' &&
      typeof f.by.username === 'string' &&
      (f.target?.kind === 'room' || f.target?.kind === 'link') &&
      typeof f.target.id === 'string';
    if (!ok) throw new Error('a flag is malformed');
  }
  return o.flags as Flag[];
}

export class FlagStore {
  private readonly file: string;
  private readonly tmp: string;
  private cache: { flags: Flag[]; stamp: string } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    dataDir: string,
    private readonly maxClosed: number = MAX_CLOSED,
  ) {
    this.file = path.join(dataDir, FLAGS_FILE);
    this.tmp = `${this.file}.tmp`;
    fs.mkdirSync(dataDir, { recursive: true });
    fs.rmSync(this.tmp, { force: true });
  }

  private stamp(): string | null {
    try {
      const s = fs.statSync(this.file);
      return `${s.mtimeMs}:${s.size}`;
    } catch {
      return null;
    }
  }

  /** Every flag, oldest first. Throws a 503 when the file exists and cannot be read; it is then never written over. */
  read(): Flag[] {
    const stamp = this.stamp();
    if (stamp === null) {
      this.cache = null;
      return [];
    }
    if (this.cache && this.cache.stamp === stamp) return this.cache.flags;
    try {
      const flags = readFile(JSON.parse(fs.readFileSync(this.file, 'utf8')));
      this.cache = { flags, stamp };
      return flags;
    } catch (e) {
      this.cache = null;
      console.error(`[maps-server] cannot read ${FLAGS_FILE} (${(e as Error).message}); it is left untouched`);
      throw unavailable('flags-unreadable', 'The flag queue on the server cannot be read. It has not been changed; the host needs to look at it.');
    }
  }

  withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Call inside `withLock`. Keeps the newest closed flags only. */
  private save(flags: Flag[]): void {
    const closed = flags.filter((f) => f.status !== 'open');
    const drop = new Set(closed.slice(0, Math.max(0, closed.length - this.maxClosed)));
    const kept = flags.filter((f) => !drop.has(f));
    const file: FlagFile = { version: 1, flags: kept };
    fs.writeFileSync(this.tmp, JSON.stringify(file), { mode: 0o600 });
    fs.renameSync(this.tmp, this.file);
    this.cache = null; // the next read stats the new file and caches it
  }

  openCount(by?: string): number {
    return this.read().filter((f) => f.status === 'open' && (by === undefined || f.by.accountId === by)).length;
  }

  /** Call inside `withLock`, after checking the caps. */
  add(input: { target: Flag['target']; note: string; by: Person; at: string }): Flag {
    const flag: Flag = { id: `f-${crypto.randomBytes(6).toString('hex')}`, target: input.target, note: input.note, by: input.by, at: input.at, status: 'open' };
    this.save([...this.read(), flag]);
    return flag;
  }

  /**
   * Call inside `withLock`. Closes every OPEN flag `pick` accepts as dismissed, in one write, and returns them. Used when a replaced
   * copy no longer has what the flags point at.
   */
  closeWhere(pick: (flag: Flag) => boolean, by: Person, at: string, note: string): Flag[] {
    const flags = this.read();
    const closed: Flag[] = [];
    const next = flags.map((f) => {
      if (f.status !== 'open' || !pick(f)) return f;
      const done: Flag = { ...f, status: 'dismissed', resolution: { by, at, note } };
      closed.push(done);
      return done;
    });
    if (closed.length > 0) this.save(next);
    return closed;
  }

  /** Call inside `withLock`. Returns `null` when there is no such flag. The caller checks it is still open. */
  close(id: string, status: 'resolved' | 'dismissed', by: Person, at: string, note: string): Flag | null {
    const flags = this.read();
    const index = flags.findIndex((f) => f.id === id);
    if (index === -1) return null;
    const closed: Flag = { ...flags[index], status, resolution: { by, at, note } };
    const next = flags.slice();
    next[index] = closed;
    this.save(next);
    return closed;
  }
}
