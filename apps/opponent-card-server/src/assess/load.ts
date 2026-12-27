// The assessment the export wrote for one player. Optional: no folder, no file or a damaged file all mean "none".

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Assessment } from './assess.js';

/** `name` is a stored card's name (letters and apostrophes), so it is safe as a folder name. */
export async function loadAssessment(playerDir: string | undefined, name: string): Promise<Assessment | null> {
  if (!playerDir) return null;
  try {
    return JSON.parse(await readFile(path.join(playerDir, name, 'assessment.json'), 'utf8')) as Assessment;
  } catch {
    return null;
  }
}
