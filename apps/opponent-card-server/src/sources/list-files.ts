// Which files are game logs. Only named places are read: the log folder also holds room data, samples and other tools' files.

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

/** `arena` is a server log of arena spectating, where name colours matter. */
export type LogKind = 'text' | 'jsonl' | 'arena';

export interface LogFile {
  path: string;
  kind: LogKind;
  size: number;
  mtimeMs: number;
}

/** Folders of the text log root that hold more text logs. */
export const TEXT_FOLDERS = ['Archived', 'Funny PK', 'Mudlet'];

export interface LogRoots {
  text: string;
  jsonl: string;
  /** Optional: without it no arena logs are read. */
  arena?: string;
}

async function walk(dir: string, extension: string, recurse: boolean, kind: LogKind): Promise<LogFile[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const found: LogFile[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recurse) found.push(...(await walk(full, extension, true, kind)));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(extension)) {
      const info = await stat(full);
      found.push({ path: full, kind, size: info.size, mtimeMs: info.mtimeMs });
    }
  }
  return found;
}

export async function listLogFiles(roots: LogRoots): Promise<LogFile[]> {
  const found = await walk(roots.text, '.txt', false, 'text');
  for (const folder of TEXT_FOLDERS) found.push(...(await walk(path.join(roots.text, folder), '.txt', true, 'text')));
  found.push(...(await walk(roots.jsonl, '.jsonl', true, 'jsonl')));
  if (roots.arena) found.push(...(await walk(roots.arena, '.jsonl', true, 'arena')));
  return found.sort((a, b) => a.path.localeCompare(b.path));
}
