import fs from 'node:fs/promises';
import path from 'node:path';

import { PUBLISH_SLUG, publishedMap, type MapFile } from '@shatteredarchive/shattered-maps-core';

import { gunzipCapped } from './gunzip-capped.js';
import { checkDeadline, checkedMap, SourceError, type SourceMap, type WorldSource } from './source.js';

/**
 * The DSL world's source: the published slice folder the DSL site itself serves (a `manifest.json` and one gzipped slice per area),
 * mounted read-only. Reassembled with the core's `publishedMap`, which refuses a manifest that is not the audited layer.
 *
 * The folder is the host's, not the visitor's, but it is still read as hostile input: the manifest and every slice have a size cap, a
 * slice name must be one of the names the publisher writes (never a path), a slice must be a plain file (never a link out of the
 * folder), the inflated bytes of all slices together stay under the map cap, and one bad file fails the whole load.
 */

export const MANIFEST_FILE = 'manifest.json';
export const MAX_MANIFEST_BYTES = 1024 * 1024;
export const MAX_SLICES = 2000;
const SLICE_SUFFIX = '.json.gz';
const MAX_SLICE_NAME = 100;

/** The names the publisher writes: an area slug and `.json.gz`. Never a path, never a dot name. */
const isSliceName = (name: string): boolean => name.length <= MAX_SLICE_NAME && name.endsWith(SLICE_SUFFIX) && PUBLISH_SLUG.test(name.slice(0, -SLICE_SUFFIX.length));

const unreadable = (what: string): SourceError => new SourceError('source-unreadable', `The DSL folder could not be read (${what}). Nothing was stored.`);
const invalid = (what: string): SourceError => new SourceError('source-invalid', `The DSL folder is not a published map (${what}). Nothing was stored.`);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads a regular file of at most `maxBytes`. A link, a folder or a bigger file is refused without being opened. */
async function readPlainFile(file: string, maxBytes: number, what: string): Promise<Buffer> {
  let stat;
  try {
    stat = await fs.lstat(file);
  } catch {
    throw unreadable(`${what} is missing`);
  }
  if (!stat.isFile()) throw invalid(`${what} is not a plain file`);
  if (stat.size > maxBytes) throw invalid(`${what} is too large`);
  try {
    return await fs.readFile(file);
  } catch {
    throw unreadable(`${what} cannot be read`);
  }
}

/** Only what `publishedMap` needs, each field checked. */
function readManifest(raw: unknown): { status?: string; versionId?: string; areas: { id: string; file: string }[] } {
  if (!isObject(raw) || !Array.isArray(raw.areas)) throw invalid('the manifest has no area list');
  if (raw.areas.length === 0) throw invalid('the manifest lists no areas');
  if (raw.areas.length > MAX_SLICES) throw invalid(`the manifest lists more than ${MAX_SLICES} areas`);
  const areas: { id: string; file: string }[] = [];
  for (const entry of raw.areas) {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.file !== 'string') throw invalid('an area in the manifest is malformed');
    if (!isSliceName(entry.file)) throw invalid('an area in the manifest names a file that is not a slice name');
    areas.push({ id: entry.id, file: entry.file });
  }
  return { status: typeof raw.status === 'string' ? raw.status : undefined, versionId: typeof raw.versionId === 'string' && raw.versionId !== '' ? raw.versionId : undefined, areas };
}

export function dslFolderSource(dir: string, maxMapBytes: number): WorldSource {
  return {
    kind: 'published-folder',
    async read(signal: AbortSignal): Promise<SourceMap> {
      checkDeadline(signal);
      let manifestJson: unknown;
      try {
        manifestJson = JSON.parse((await readPlainFile(path.join(dir, MANIFEST_FILE), MAX_MANIFEST_BYTES, 'the manifest')).toString('utf8'));
      } catch (e) {
        if (e instanceof SourceError) throw e;
        throw invalid('the manifest is not JSON');
      }
      const manifest = readManifest(manifestJson);

      // every slice is read and inflated before anything is merged; the inflated bytes share one budget, the size of the biggest map the server keeps
      const slices = new Map<string, MapFile>();
      let budget = maxMapBytes;
      for (const { file } of manifest.areas) {
        checkDeadline(signal);
        if (slices.has(file)) continue;
        const packed = await readPlainFile(path.join(dir, file), maxMapBytes, `a slice`);
        let text: Buffer;
        try {
          text = await gunzipCapped(packed, budget);
        } catch (e) {
          throw invalid((e as Error).message === 'too-large' ? 'the slices are larger than the server keeps' : 'a slice is not a gzip file');
        }
        budget -= text.length;
        try {
          slices.set(file, JSON.parse(text.toString('utf8')) as MapFile);
        } catch {
          throw invalid('a slice is not JSON');
        }
      }

      checkDeadline(signal);
      let merged: MapFile;
      try {
        merged = publishedMap(manifest, (file) => slices.get(file) as MapFile);
      } catch (e) {
        const reason = e instanceof Error && e.message.startsWith('not an audited layer') ? 'it is not the audited layer' : 'the slices could not be combined';
        throw invalid(reason);
      }
      return { map: checkedMap(merged, maxMapBytes), withheld: [], ...(manifest.versionId !== undefined ? { versionId: manifest.versionId } : {}) };
    },
  };
}
