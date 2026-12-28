// Reads every log for the players of an exported Player-Data folder and writes each one's gear and damage.

import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { withSection } from '../assess/section.js';
import { listLogFiles, type LogRoots } from '../sources/list-files.js';
import { readLogLines } from '../sources/read-lines.js';
import { HEADING, kitOf, section, type Items } from './kit.js';
import { Tracker } from './tracker.js';

/** The item list's weapons: name to damage word. */
export function weaponItems(list: readonly { item_name: string; item_type: string; damage_type: string | null }[]): Items {
  return new Map(
    list.flatMap((item) =>
      item.item_type === 'weapon' && item.damage_type ? [[item.item_name.toLowerCase(), item.damage_type] as const] : [],
    ),
  );
}

export interface Counts {
  logs: number;
  players: number;
  withKit: number;
  withSkins: number;
  withWeapons: number;
}

export async function run(playerDir: string, roots: LogRoots, items: Items): Promise<Counts> {
  const names = (await readdir(playerDir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  const tracker = new Tracker(new Set(names));
  const files = await listLogFiles(roots);
  const stats = { badRecords: 0 };
  for (const file of files) {
    // colour means nothing here, so an arena log is read like any server log
    await readLogLines(file.path, file.kind === 'arena' ? 'jsonl' : file.kind, (line) => tracker.push(line), stats);
    tracker.end();
  }
  const counts = { logs: files.length, players: names.length, withKit: 0, withSkins: 0, withWeapons: 0 };
  for (const name of names) {
    const seen = tracker.players.get(name);
    const kit = seen ? kitOf(seen, items) : null;
    const json = path.join(playerDir, name, 'kit.json');
    if (kit) await writeFile(json, `${JSON.stringify(kit, null, 2)}\n`);
    else await rm(json, { force: true });
    const cardFile = path.join(playerDir, name, 'card.md');
    const card = await readFile(cardFile, 'utf8').catch(() => `# ${name}\n`);
    await writeFile(cardFile, withSection(card, HEADING, kit ? section(kit) : null));
    if (!kit) continue;
    counts.withKit++;
    if (kit.skins.length > 0) counts.withSkins++;
    if (kit.weapons.length > 0) counts.withWeapons++;
  }
  return counts;
}
