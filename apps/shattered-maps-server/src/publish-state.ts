import fs from 'node:fs';
import path from 'node:path';

import type { WorldId } from './worlds.js';

/**
 * What was last published from this server, one small file per world in the data folder (`published-<world>.json`): the revision of
 * the saved copy that was published, the version id the slices carry, and when. It holds no account or name: who published is in the
 * audit log. The editor shows "Published r<N>" from it and compares it with the saved revision.
 *
 * A file that is missing, unreadable or not in this shape reads as "never published", never as an error: the marker is a convenience
 * and the folder is the truth. It is written only after a publish succeeded, and a failed write is reported (not thrown) because the
 * files are already out by then.
 *
 * A second file per world, `source-<world>.json`, records which published set the editor's copy was last ALIGNED with: the version id of
 * the folder's manifest when the copy was seeded, loaded or replaced from it, or the version the editor itself published. When the
 * folder's manifest says another version, someone else (a script, another tool) published since, and a publish from the editor would
 * replace newer data with an older copy: the server refuses it. A missing or damaged file reads as "no alignment recorded", which is
 * refused the same way, so the check never fails open.
 */

export const PUBLISHED_FILE_PREFIX = 'published-';
export const SOURCE_FILE_PREFIX = 'source-';
/** A version id as a manifest carries it: the publisher's 16 hex digits, or any short plain token another tool may write. */
const BASE_VERSION = /^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/;
const VERSION_ID = /^[0-9a-f]{16}$/;

export interface PublishedMarker {
  revision: number;
  versionId: string;
  /** ISO time of the publish. */
  publishedAt: string;
}

const fileFor = (dataDir: string, world: WorldId): string => path.join(dataDir, `${PUBLISHED_FILE_PREFIX}${world}.json`);
const baseFileFor = (dataDir: string, world: WorldId): string => path.join(dataDir, `${SOURCE_FILE_PREFIX}${world}.json`);

function isMarker(value: unknown): value is PublishedMarker {
  const m = value as Partial<PublishedMarker> | null;
  return (
    typeof m === 'object' &&
    m !== null &&
    typeof m.revision === 'number' &&
    Number.isInteger(m.revision) &&
    m.revision >= 1 &&
    typeof m.versionId === 'string' &&
    VERSION_ID.test(m.versionId) &&
    typeof m.publishedAt === 'string' &&
    !Number.isNaN(Date.parse(m.publishedAt))
  );
}

export class PublishState {
  constructor(private readonly dataDir: string) {}

  /** The last published marker of a world, or null when none was written or the file is not one (E16). */
  read(world: WorldId): PublishedMarker | null {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(fileFor(this.dataDir, world), 'utf8'));
      return isMarker(parsed) ? { revision: parsed.revision, versionId: parsed.versionId, publishedAt: parsed.publishedAt } : null;
    } catch {
      return null;
    }
  }

  /** Writes the marker (beside the file, then renamed over it). False when it could not be written. */
  write(world: WorldId, marker: PublishedMarker): boolean {
    return this.put(fileFor(this.dataDir, world), { revision: marker.revision, versionId: marker.versionId, publishedAt: marker.publishedAt });
  }

  /** The version id of the published set this world's copy was last aligned with, or null when none is recorded or the file is damaged (E20). */
  readBase(world: WorldId): string | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(baseFileFor(this.dataDir, world), 'utf8')) as { versionId?: unknown } | null;
      return typeof parsed?.versionId === 'string' && BASE_VERSION.test(parsed.versionId) ? parsed.versionId : null;
    } catch {
      return null;
    }
  }

  /** Records the alignment (E21). False when it could not be written: the next publish is then refused until a Replace records it. */
  writeBase(world: WorldId, versionId: string, at: Date): boolean {
    return BASE_VERSION.test(versionId) && this.put(baseFileFor(this.dataDir, world), { versionId, at: at.toISOString() });
  }

  private put(file: string, body: object): boolean {
    const tmp = `${file}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify(body), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return true;
    } catch {
      fs.rmSync(tmp, { force: true });
      return false;
    }
  }
}
