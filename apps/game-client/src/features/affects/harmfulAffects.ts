// apps/game-client/src/features/affects/harmfulAffects.ts
//
// Which effects work against the character. The game does not say, so these are rules: a few effects by name, then the
// direction of each stat change.
import type { AffectData } from '@shatteredarchive/types-global';

/** Harmful whether or not they change a stat. */
const HARMFUL = new Set([
  'blindness',
  'charm person',
  'choke',
  'curse',
  'deafen',
  'drown',
  'entwine',
  'plague',
  'poison',
  'silence',
  'sleep',
  'strangle',
  'suffocate',
  'weaken',
]);

/** Buffs that cost something: never listed for the cost. */
const BUFFS = new Set(['berserk', 'dragonskin setbonus', 'frenzy', 'we come, we come']);

const LOWER_IS_WORSE = new Set([
  'constitution',
  'damage roll',
  'dexterity',
  'hit roll',
  'hp',
  'intelligence',
  'level',
  'mana',
  'moves',
  'strength',
  'wisdom',
]);
const HIGHER_IS_WORSE = new Set(['armor class', 'save vs spell', 'saves']);

export type BadModifier = { location: string; amount: number };
export type HarmfulAffect = { name: string; ticks: number; modifiers: BadModifier[] };

function badModifier({ lc, m }: AffectData): BadModifier | undefined {
  const location = (lc ?? '').trim().toLowerCase();
  const worse = (m < 0 && LOWER_IS_WORSE.has(location)) || (m > 0 && HIGHER_IS_WORSE.has(location));
  return worse ? { location, amount: m } : undefined;
}

/** One entry per harmful effect, in the order given. `ticks` is the longest of its lines, negative when it has no end. */
export function harmfulAffects(affects: AffectData[]): HarmfulAffect[] {
  const found = new Map<string, HarmfulAffect>();

  for (const affect of affects) {
    const name = affect.n.trim();
    const known = name.toLowerCase();
    if (BUFFS.has(known)) continue;
    const bad = badModifier(affect);
    if (!bad && !HARMFUL.has(known)) continue;

    const entry = found.get(known) ?? { name, ticks: affect.d, modifiers: [] };
    entry.ticks = entry.ticks < 0 || affect.d < 0 ? -1 : Math.max(entry.ticks, affect.d);
    if (bad) entry.modifiers.push(bad);
    found.set(known, entry);
  }

  return [...found.values()];
}
