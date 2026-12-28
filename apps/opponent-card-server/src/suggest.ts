// Names to offer while one is typed: everyone with a card, and everyone with a folder in the player export.

import { readdir } from 'node:fs/promises';

export const MAX_SUGGESTIONS = 10;

/** A missing or unreadable player folder only means fewer names. */
export async function suggestNames(prefix: string, cardNames: readonly string[], playerDir: string | undefined): Promise<string[]> {
  const folders = playerDir
    ? await readdir(playerDir, { withFileTypes: true }).then(
        (entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
        () => [],
      )
    : [];
  const wanted = prefix.toLowerCase();
  const found = new Map<string, string>();
  for (const name of [...folders, ...cardNames]) {
    if (name.toLowerCase().startsWith(wanted)) found.set(name.toLowerCase(), name);
  }
  return [...found.keys()].sort().slice(0, MAX_SUGGESTIONS).map((key) => found.get(key)!);
}
