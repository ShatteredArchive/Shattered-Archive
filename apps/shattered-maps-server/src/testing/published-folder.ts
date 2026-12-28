import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { publishAudited, publishFileName, type MapFile } from '@shatteredarchive/shattered-maps-core';

/** Test support: a folder the way the DSL publisher writes it (`manifest.json`, with its version id, and one gzipped slice per area), made from an invented map. */
export function makePublishedFolder(map: MapFile, publishedAt = '2026-12-25', versionId = 'f0f0f0f0f0f0f0f0'): { dir: string; versionId: string; manifest: { areas: { id: string; file: string }[]; status: string } & Record<string, unknown>; stop: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'published-'));
  const result = publishAudited(map, { publishedAt });
  if (!result.ok || !result.manifest) throw new Error(`the test map did not publish: ${result.errors.join(' ')}`);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...result.manifest, versionId }));
  for (const area of result.areas) fs.writeFileSync(path.join(dir, publishFileName(area.areaId)), gzipSync(JSON.stringify(area.map)));
  return { dir, versionId, manifest: result.manifest as never, stop: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
