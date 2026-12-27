// What the export wrote about one player's gear and damage. Optional: no folder, no file or a damaged file all mean "none".

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Kit } from './kit.js';

/** `name` is a looked-up or stored name (letters and apostrophes), so it is safe as a folder name, in whatever case. */
export async function loadKit(playerDir: string | undefined, name: string): Promise<{ name: string; kit: Kit } | null> {
  if (!playerDir) return null;
  try {
    const folder = (await readdir(playerDir)).find((entry) => entry.toLowerCase() === name.toLowerCase());
    if (!folder) return null;
    return { name: folder, kit: JSON.parse(await readFile(path.join(playerDir, folder, 'kit.json'), 'utf8')) as Kit };
  } catch {
    return null;
  }
}
