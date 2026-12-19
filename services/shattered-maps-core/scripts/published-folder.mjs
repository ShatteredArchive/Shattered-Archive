/**
 * Reads a folder written by publish-audited.mjs (manifest.json and one gzipped slice per area) as one whole map. The merge itself is
 * `publishedMap` in the built package; this file only reads and gunzips (the package may not touch the file system).
 */
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

export function readPublishedFolder(core, folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  try {
    return core.publishedMap(manifest, (file) => JSON.parse(gunzipSync(fs.readFileSync(path.join(folder, file))).toString('utf8')));
  } catch (error) {
    throw new Error(`${folder}: ${error instanceof Error ? error.message : error}`);
  }
}
