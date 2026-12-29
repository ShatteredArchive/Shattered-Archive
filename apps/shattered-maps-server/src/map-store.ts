import fs from 'node:fs';
import path from 'node:path';

import { SUBMISSION_LIMITS, emptyMap, readNamedRoute, type MapFile, type NamedRoute } from '@shatteredarchive/shattered-maps-core';

import { survivingAuthors, type Authors } from './authors.js';
import { unavailable } from './errors.js';
import { emptyLog, emptySnapshot, readArranged, readLog, readMap, type PositionSnapshot, type ReviewLog } from './validators.js';

/**
 * The shared working copy: the audited map, its review log and the seed record, in ONE file so they can never disagree, with a
 * revision that goes up by one on every stored change. The file is replaced whole (written beside it, then renamed over it) and the
 * copy it replaced is kept once as `working-copy.prev.json`, which is the way back from a bad save.
 *
 * Writers go through `withLock`, so two saves in flight are applied one after the other and the second sees the first's revision.
 * The file is re-read when its timestamp changes, so a copy loaded by the host's `import-map` command shows up without a restart.
 * A file that cannot be read is never written over: reads and writes answer 503 until it is fixed on the host.
 */

export interface WorkingCopy {
  revision: number;
  /** `null` until the first save. */
  savedAt: string | null;
  /** The account that made the last save (an id, never shown to readers). `null` until the first save. */
  savedBy: string | null;
  map: MapFile;
  log: ReviewLog;
  arranged: PositionSnapshot;
  /** Who added each entry, by `kind:id` (account ids, never shown to readers). A copy written before this was recorded reads as empty. */
  authors: Authors;
  /** The published named routes; they change when a reviewer accepts one. A copy written before there were any reads as none. */
  routes: NamedRoute[];
}

export const WORKING_COPY_FILE = 'working-copy.json';
export const PREVIOUS_COPY_FILE = 'working-copy.prev.json';

export const initialCopy = (): WorkingCopy => ({ revision: 0, savedAt: null, savedBy: null, map: emptyMap(), log: emptyLog(), arranged: emptySnapshot(), authors: {}, routes: [] });

function readAuthors(raw: unknown): Authors {
  if (raw === undefined) return {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || !Object.values(raw).every((v) => typeof v === 'string')) throw new Error('bad authors');
  return raw as Authors;
}

function readRoutes(raw: unknown): NamedRoute[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error('bad routes');
  return raw.map((entry) => {
    // the same reader as a submitted route, without its cap on rooms: an accepted one was already held to it
    const read = readNamedRoute(entry);
    if (!read.ok) throw new Error(`bad routes (${read.reason}, at most ${SUBMISSION_LIMITS.routeRooms} rooms)`);
    return read.value;
  });
}

function readCopy(raw: unknown): WorkingCopy {
  if (typeof raw !== 'object' || raw === null) throw new Error('not an object');
  const o = raw as Record<string, unknown>;
  if (!Number.isInteger(o.revision) || (o.revision as number) < 0) throw new Error('bad revision');
  if (o.savedAt !== null && typeof o.savedAt !== 'string') throw new Error('bad savedAt');
  if (o.savedBy !== null && typeof o.savedBy !== 'string') throw new Error('bad savedBy');
  return {
    revision: o.revision as number,
    savedAt: o.savedAt as string | null,
    savedBy: o.savedBy as string | null,
    map: readMap(o.map),
    log: readLog(o.log),
    arranged: readArranged(o.arranged, true),
    authors: readAuthors(o.authors),
    routes: readRoutes(o.routes),
  };
}

export class MapStore {
  private readonly file: string;
  private readonly tmp: string;
  private readonly prev: string;
  private cache: { copy: WorkingCopy; stamp: string; body: string | null } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly dataDir: string) {
    this.file = path.join(dataDir, WORKING_COPY_FILE);
    this.tmp = `${this.file}.tmp`;
    this.prev = path.join(dataDir, PREVIOUS_COPY_FILE);
    fs.mkdirSync(dataDir, { recursive: true });
    // a write that died between creating the temp file and renaming it left nothing that is the copy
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

  /** The copy as stored. Throws a 503 when the file exists and cannot be read. */
  read(): WorkingCopy {
    const stamp = this.stamp();
    if (stamp === null) {
      this.cache = null;
      return initialCopy();
    }
    if (this.cache && this.cache.stamp === stamp) return this.cache.copy;
    try {
      const copy = readCopy(JSON.parse(fs.readFileSync(this.file, 'utf8')));
      this.cache = { copy, stamp, body: null };
      return copy;
    } catch (e) {
      this.cache = null;
      console.error(`[maps-server] cannot read ${WORKING_COPY_FILE} (${(e as Error).message}); it is left untouched`);
      throw unavailable('store-unreadable', 'The shared map file on the server cannot be read. It has not been changed; the host needs to look at it.');
    }
  }

  /** What `GET /api/map` sends, built once per revision. Never carries who saved. */
  body(): { revision: number; text: string } {
    const copy = this.read();
    if (this.cache && this.cache.body === null) {
      this.cache.body = JSON.stringify({ revision: copy.revision, savedAt: copy.savedAt, map: copy.map, log: copy.log, arranged: copy.arranged });
    }
    return { revision: copy.revision, text: this.cache?.body ?? JSON.stringify({ revision: 0, savedAt: null, map: copy.map, log: copy.log, arranged: copy.arranged }) };
  }

  /** Runs `fn` after every earlier `withLock` has finished. A failure in one does not stop the next. */
  withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Stores the next copy (revision = current + 1). Call inside `withLock`. Without `authors` or `routes` the current ones are kept; either way only entries the
   * new map has keep an author.
   */
  commit(next: Pick<WorkingCopy, 'map' | 'log' | 'arranged'> & { authors?: Authors; routes?: NamedRoute[] }, savedBy: string, now: Date = new Date()): WorkingCopy {
    const current = this.read();
    const copy: WorkingCopy = { revision: current.revision + 1, savedAt: now.toISOString(), savedBy, map: next.map, log: next.log, arranged: next.arranged, authors: survivingAuthors(next.authors ?? current.authors, next.map), routes: next.routes ?? current.routes };
    const text = JSON.stringify(copy);
    fs.writeFileSync(this.tmp, text, { mode: 0o600 });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.prev);
    fs.renameSync(this.tmp, this.file);
    this.cache = null; // the next read stats the new file and caches it
    return copy;
  }
}
