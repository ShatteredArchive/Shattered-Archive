// apps/game-client/src/features/abilities/abilityListing.ts
//
// The answer to `spells` or `skills`: blocks of `Level N:`, two abilities to a line, the lines after the first indented. Spells
// have a cost; skills do not. There is no header, so a row is recognised by every part of it being an ability.
import { createBlockReader } from '../terminal/blockReader';
import type { BlockReader } from '../terminal/blockReader';

export type Ability = {
  name: string;
  level: number;
  /** Mana, or null when the line gives none. */
  cost: number | null;
  /** Practised, or null for `n/a`. */
  percent: number | null;
};

export type AbilityListing = {
  /** A listing with costs (spells), or without (skills). */
  costed: boolean;
  abilities: Ability[];
};

const ENTRY = /([A-Za-z][A-Za-z ',-]*?)\s+(?:(\d+)\s+mana,?\s*)?(\d+%|n\/a)(?=\s|$)/g;
const LEVEL = /^Level\s+(\d+):/;
const CONTINUATION = /^\s{4,}(?=\S)/;

/** The abilities of one row, or null when anything on it is something else. */
export function parseAbilityRow(text: string, level: number): Ability[] | null {
  const abilities = Array.from(text.matchAll(ENTRY), ([, name, cost, percent]) => ({
    name: name.trim(),
    level,
    cost: cost === undefined ? null : Number(cost),
    percent: percent === 'n/a' ? null : Number.parseInt(percent, 10),
  }));
  return abilities.length && !text.replace(ENTRY, '').trim() ? abilities : null;
}

export function createAbilityReader(): BlockReader<AbilityListing> {
  let abilities: Ability[] = [];
  let level = 0;

  const row = (line: string): { level: number; found: Ability[] } | null => {
    const header = LEVEL.exec(line);
    if (!header && !CONTINUATION.test(line)) return null;

    const at = header ? Number(header[1]) : level;
    const found = parseAbilityRow(header ? line.slice(header[0].length) : line, at);
    return found ? { level: at, found } : null;
  };

  return createBlockReader({
    starts: (line, reading) => !reading && LEVEL.test(line) && row(line) !== null,
    take(line) {
      const next = row(line);
      if (!next) return false;

      level = next.level;
      abilities.push(...next.found);
      return true;
    },
    // the next row, or the next line of this one, still arriving
    mayContinue: (unfinished) => /^\s/.test(unfinished) || /^L(e(v(e(l[\s\d:].*)?)?)?)?$/.test(unfinished) || LEVEL.test(unfinished),
    // a block only opens on a row that was read, so there is always something here
    result: () => ({ costed: abilities.some((ability) => ability.cost !== null), abilities }),
    clear() {
      abilities = [];
      level = 0;
    },
  });
}
