/**
 * The published slices of an audited folder, as one whole map. Pure: the caller reads the files (this package is shared with browser
 * bundles, so it never touches the file system) and hands each slice back through `readSlice`.
 */

import type { MapFile } from '../schema.js';
import { mergeSlices } from '../verify/slices.js';

/** The part of `manifest.json` this needs. */
export interface PublishedManifest {
  status?: string;
  areas: readonly { id: string; file: string }[];
}

/**
 * Reads every area slice the manifest names and merges them. The day the first slice carries is kept, so republishing an unchanged map
 * changes nothing. Refuses a manifest that is not the audited layer (a candidate layer must never be taken for the published map).
 */
export function publishedMap(manifest: PublishedManifest, readSlice: (file: string) => MapFile): MapFile {
  if (manifest.status !== 'audited')
    throw new Error(`not an audited layer (status ${JSON.stringify(manifest.status ?? null)})`);
  const slices = manifest.areas.map((area) => readSlice(area.file));
  return mergeSlices(slices, slices[0]?.generatedAt);
}
