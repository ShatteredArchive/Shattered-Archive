// The assessment the export wrote for one player. Optional: no folder, no file or a damaged file all mean "none".

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Assessment } from './assess.js';
import { className, raceName } from './names.js';

/** Who the player is, as the export has them, with race and class spelled out. */
export interface PlayerInfo {
  name: string;
  level?: number;
  race?: string;
  class?: string;
  org?: string;
  orgType?: string;
  sex?: string;
  craft?: string;
  craftRank?: string;
  status?: string;
  team?: string;
  /** When the People plugin last saw them, in milliseconds. */
  lastSeen?: number;
  /** As the roster prints it. */
  lastLogin?: string;
  /** "roster": not in the People export. */
  source?: string;
  onRoster?: boolean;
}

/** `name` passed the request's name shape or is a stored card's, so it is safe as a folder name. */
export async function loadPlayer(playerDir: string | undefined, name: string): Promise<PlayerInfo | null> {
  if (!playerDir) return null;
  try {
    const stored = JSON.parse(await readFile(path.join(playerDir, name, 'player.json'), 'utf8')) as PlayerInfo;
    return { ...stored, race: raceName(stored.race), class: className(stored.class) };
  } catch {
    return null;
  }
}

/** `name` is a stored card's name (letters and apostrophes), so it is safe as a folder name. */
export async function loadAssessment(playerDir: string | undefined, name: string): Promise<Assessment | null> {
  if (!playerDir) return null;
  try {
    return JSON.parse(await readFile(path.join(playerDir, name, 'assessment.json'), 'utf8')) as Assessment;
  } catch {
    return null;
  }
}
