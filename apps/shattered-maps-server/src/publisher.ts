import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { publishAudited, publishableRoutes, type NamedRoute, type PublishManifest, type PublishedArea, type MapFile } from '@shatteredarchive/shattered-maps-core';

/**
 * Writes a map as the slices the C# site serves in production: one gzip file per area (`<area id>.json.gz`) and `manifest.json`, into
 * the DSL site's world-map folder. The output is the same, byte for byte, as `services/shattered-maps-core/scripts/publish-audited.mjs`
 * makes for the same map and day: that script is the reference and `publisher.test.ts` runs both and compares the files, so a change to
 * either one has to be made to both.
 *
 * Nothing here touches the clock, the network or a stored map: the caller passes the map (the server's saved copy), the folder and the
 * day. Answers carry fixed reasons and counts only, never a path (the folder is the host's, not the visitor's).
 *
 * Order of writes: every slice, then the manifest, then the stale files. Each file is written beside its name and renamed over it, so a
 * failure part-way leaves the old manifest in place (and no temp file behind).
 *
 * More than one folder (the staging folder the local site serves, then the repository's release folder): every folder is checked
 * before anything is written, so a folder that must not be overwritten stops the whole publish with nothing changed; the slices are
 * built once and written to each in the order given. A write that fails after an earlier folder was written says how many were.
 *
 * The published named routes go beside them as `routes.json` (the site serves it at `/api/world-map/routes`); with none, the file is
 * removed. It is not a slice and the manifest does not list it, so the slices stay identical to the script's.
 */

/** A file name the site will serve; the only names this module writes or removes (the same pattern as the script). */
export const ROUTES_FILE = 'routes.json';
export const ROUTES_FORMAT = 'map-routes/1';

export const SLICE_FILE = /^[a-z0-9]+(-[a-z0-9]+)*\.json\.gz$/;

export type PublishRefusal =
  /** The folder has a `candidates` segment: that is the unaudited layer and it is never published. */
  | 'candidates-folder'
  /** The folder's `manifest.json` is not valid JSON. */
  | 'manifest-unreadable'
  /** The folder's `manifest.json` is not an audited one. */
  | 'not-audited'
  /** The map did not pass the strict reader, or an area id cannot be a file name. */
  | 'invalid-map'
  /** A write or a rename failed (permissions, a full disk, a missing mount). */
  | 'write-failed';

export interface PublishDone {
  ok: true;
  versionId: string;
  publishedAt: string;
  counts: PublishManifest['counts'];
  /** How many area files were written. */
  files: number;
  /** Total gzip bytes of the area files. */
  bytes: number;
  /** Files of areas that were in the previous manifest and are gone now. */
  removed: number;
  /** What the audited layer leaves out: player records in baselines and room histories. */
  leftOut: { playerRecords: number; roomHistories: number };
}

export interface PublishRefused {
  ok: false;
  reason: PublishRefusal;
  /** For `invalid-map`: the first problems, as the reader words them (ids and paths, no free text of a person). */
  errors: string[];
  /** For `write-failed`: how many folders were completely written before the failure (0 when the first failed). */
  written?: number;
  /** For `write-failed` after at least one folder was written: the version id those folders now hold. */
  versionId?: string;
}

export type PublishOutcome = PublishDone | PublishRefused;

export interface PublishOptions {
  /** The day the slices are made, `YYYY-MM-DD`. */
  date: string;
  /** The published named routes; only those whose rooms the map still has are written. */
  routes?: readonly NamedRoute[];
}

/** Identifies a published set: the same map and day give the same id; any change to a slice or the manifest gives another. */
export function versionIdOf(manifest: PublishManifest, areas: readonly PublishedArea[]): string {
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify(manifest));
  for (const area of areas) hash.update(`\n${area.fileName}\n${JSON.stringify(area.map)}`);
  return hash.digest('hex').slice(0, 16);
}

/** The manifest as written: the core's, plus the version id and each file's gzip size, which are added here after the slices are made. */
type WrittenManifest = Omit<PublishManifest, 'areas'> & { versionId?: string; areas: (PublishManifest['areas'][number] & { bytes?: number })[] };

const refuse = (reason: PublishRefusal, errors: string[] = []): PublishRefused => ({ ok: false, reason, errors });

/** The names the previous manifest listed, or a refusal when there is a manifest that must not be overwritten. */
function previousSlices(manifestPath: string): string[] | PublishRefused {
  if (!fs.existsSync(manifestPath)) return [];
  let old: { status?: unknown; areas?: unknown };
  try {
    old = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as typeof old;
  } catch {
    return refuse('manifest-unreadable');
  }
  if (old === null || typeof old !== 'object' || old.status !== 'audited') return refuse('not-audited');
  return Array.isArray(old.areas) ? (old.areas as { file?: unknown }[]).map((a) => a?.file).filter((f): f is string => typeof f === 'string') : [];
}

interface Target {
  out: string;
  manifestPath: string;
  /** Slice names the folder's previous manifest listed. */
  previous: string[];
}

/** A folder a publish may write: not a `candidates` folder, and its manifest (when there is one) an audited one that is readable. */
function checkFolder(dir: string): Target | PublishRefused {
  const out = path.resolve(dir);
  if (out.split(/[\\/]/).some((segment) => segment.toLowerCase() === 'candidates')) return refuse('candidates-folder');
  const manifestPath = path.join(out, 'manifest.json');
  const previous = previousSlices(manifestPath);
  return Array.isArray(previous) ? { out, manifestPath, previous } : previous;
}

/** Writes `data` beside `target` and renames it over `target`; the temp name is removed when either step fails. */
function replaceFile(target: string, data: Buffer | string): void {
  const tmp = `${target}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, target);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

/** One folder: every slice, then the manifest, then the stale slices the previous manifest listed. Answers how many stale files were removed. */
function writeFolder(target: Target, slices: readonly { fileName: string; data: Buffer }[], manifestText: string, routesText: string | null): number {
  const written = new Set<string>(['manifest.json']);
  let removed = 0;
  fs.mkdirSync(target.out, { recursive: true });
  for (const slice of slices) {
    replaceFile(path.join(target.out, slice.fileName), slice.data);
    written.add(slice.fileName);
  }
  const routesPath = path.join(target.out, ROUTES_FILE);
  if (routesText === null) fs.rmSync(routesPath, { force: true });
  else replaceFile(routesPath, routesText);
  replaceFile(target.manifestPath, manifestText);
  for (const name of target.previous) {
    if (!written.has(name) && SLICE_FILE.test(name) && fs.existsSync(path.join(target.out, name))) {
      fs.rmSync(path.join(target.out, name));
      removed += 1;
    }
  }
  return removed;
}

/** One folder: `publishToFolders` with a single entry. */
export function publishToFolder(map: MapFile, dir: string, options: PublishOptions): PublishOutcome {
  return publishToFolders(map, [dir], options);
}

/** The same map written to each folder in order (the first is the primary: `removed` is its count). Nothing is written when any folder is refused. */
export function publishToFolders(map: MapFile, dirs: readonly string[], options: PublishOptions): PublishOutcome {
  const targets: Target[] = [];
  for (const dir of dirs) {
    const checked = checkFolder(dir);
    if ('reason' in checked) return checked;
    if (!targets.some((known) => known.out === checked.out)) targets.push(checked);
  }

  const result = publishAudited(map, { publishedAt: options.date });
  if (!result.ok || result.manifest === null) return refuse('invalid-map', result.errors.slice(0, 10));

  const manifest: WrittenManifest = result.manifest;
  const gz = result.areas.map((area) => ({ ...area, data: gzipSync(Buffer.from(JSON.stringify(area.map), 'utf8'), { level: 9 }) }));
  const versionId = versionIdOf(manifest, result.areas);
  manifest.versionId = versionId;
  const sizes = new Map(gz.map((slice) => [slice.areaId, slice.data.length]));
  for (const entry of manifest.areas) entry.bytes = sizes.get(entry.id);
  const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;

  const routes = publishableRoutes(map, options.routes ?? []).map(({ publishedId: _replaced, ...route }) => route);
  const routesText = routes.length === 0 ? null : `${JSON.stringify({ format: ROUTES_FORMAT, routes })}\n`;

  let removed = 0;
  for (const [index, target] of targets.entries()) {
    try {
      const count = writeFolder(target, gz, manifestText, routesText);
      if (index === 0) removed = count;
    } catch {
      return { ...refuse('write-failed'), written: index, ...(index > 0 ? { versionId } : {}) };
    }
  }

  return {
    ok: true,
    versionId,
    publishedAt: manifest.publishedAt,
    counts: manifest.counts,
    files: gz.length,
    bytes: gz.reduce((n, slice) => n + slice.data.length, 0),
    removed,
    leftOut: { playerRecords: result.report.playerRecordsDropped, roomHistories: result.report.roomHistoriesDropped },
  };
}
