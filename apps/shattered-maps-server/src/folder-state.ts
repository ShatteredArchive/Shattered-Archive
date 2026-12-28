import fs from 'node:fs';
import path from 'node:path';

import { MANIFEST_FILE, MAX_MANIFEST_BYTES } from './sources/dsl-folder.js';

/**
 * What a published folder says about itself: its manifest's version id and day, nothing else. Used to tell whether a folder holds a set
 * the editor's copy does not know (a script published since): the editor must never replace newer data with an older copy.
 *
 * The manifest is the host's file but is still read defensively: a plain file only, at most the size the source reader allows, JSON
 * that is an object. Anything else is `unreadable`, never a crash and never a guess.
 */

export type FolderRead =
  /** There is no manifest: nothing was ever published there. */
  | { kind: 'empty' }
  /** There is something, but it cannot be read as a manifest (not a plain file, too large, not JSON). */
  | { kind: 'unreadable' }
  | { kind: 'ok'; versionId: string | null; publishedAt: string | null };

/**
 * How the folder compares with the published set the editor's copy was last aligned with:
 * - `current`: the same set, a publish is safe;
 * - `newer`: another set is there now, a publish would replace newer data (E19);
 * - `unknown`: no alignment is recorded, or the manifest has no version id, so nothing can be said (E20, E29);
 * - `empty`: nothing published there yet, a publish creates it;
 * - `unreadable`: the manifest cannot be read.
 */
export type FolderState = 'current' | 'newer' | 'unknown' | 'empty' | 'unreadable';

const MAX_VERSION_LENGTH = 64;
const cache = new Map<string, { key: string; read: FolderRead }>();

const tidy = (value: unknown, max: number): string | null => (typeof value === 'string' && value !== '' && value.length <= max ? value : null);

/** The file's identity (times and size) and, when it cannot be a manifest at all, the answer already; the parse is the costly part and waits. */
function look(file: string): { key: string; early: FolderRead | null } {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(file);
  } catch (e) {
    return { key: 'missing', early: (e as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'empty' } : { kind: 'unreadable' } };
  }
  const key = `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
  return { key, early: !stat.isFile() || stat.size > MAX_MANIFEST_BYTES ? { kind: 'unreadable' } : null };
}

function parse(file: string): FolderRead {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { kind: 'unreadable' };
    const manifest = raw as { versionId?: unknown; publishedAt?: unknown };
    return { kind: 'ok', versionId: tidy(manifest.versionId, MAX_VERSION_LENGTH), publishedAt: tidy(manifest.publishedAt, 40) };
  } catch {
    return { kind: 'unreadable' };
  }
}

/**
 * Reads the folder's manifest. `cached` serves the worlds list, which asks on every request: the answer is reused until the file's
 * times or size change. A publish never uses the cache: the decision to overwrite is made on what is on disk now.
 */
export function readFolderManifest(dir: string, cached = false): FolderRead {
  const file = path.join(dir, MANIFEST_FILE);
  const { key, early } = look(file);
  if (early) return early;
  if (!cached) return parse(file);
  const hit = cache.get(file);
  if (hit && hit.key === key) return hit.read;
  const read = parse(file);
  cache.set(file, { key, read });
  return read;
}

export function folderStatus(base: string | null, folder: FolderRead): FolderState {
  if (folder.kind === 'empty') return 'empty';
  if (folder.kind === 'unreadable') return 'unreadable';
  if (base === null || folder.versionId === null) return 'unknown';
  return base === folder.versionId ? 'current' : 'newer';
}

/** A publish may go ahead only into a folder that is the set the copy knows, or has nothing in it. */
export const mayPublishInto = (state: FolderState): boolean => state === 'current' || state === 'empty';
