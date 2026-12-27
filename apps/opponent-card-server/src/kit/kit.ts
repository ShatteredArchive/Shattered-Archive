// One player's sightings turned into what is worth knowing before a fight, and the card section that says it.

import { groupOf, type DamageGroup, type Seen, type WeaponSeen } from './tracker.js';

/** A word or flag seen fewer times than this is left out: one line can be misread or be someone else's. */
const SEEN = 2;
/** A weapon tied to them only by its effects is believed from this many. */
const TIED = 3;
const MOST_WEAPONS = 8;
const MOST_OTHERS = 6;

export interface Kit {
  skins: { color: string; slots: string[] }[];
  /** Grouped attack words, most used first. */
  types: { group: DamageGroup; words: string[] }[];
  /** Attacks outside the groups: skills and spells. */
  others: string[];
  risks: string[];
  weapons: { name: string; damage: string[]; risks: string[] }[];
}

/** The item list's short codes for the words a hit line spells out. */
const CODES: Record<string, string> = {
  acbite: 'acidic bite',
  flbite: 'flaming bite',
  frbite: 'freezing bite',
  shbite: 'shocking bite',
  divine: 'divine power',
};

/** Weapon name (lower case) to its damage word, from the item list. */
export type Items = ReadonlyMap<string, string>;

const total = (map: ReadonlyMap<unknown, number>): number => [...map.values()].reduce((sum, count) => sum + count, 0);
const often = <K>(map: ReadonlyMap<K, number>): K[] =>
  [...map].filter(([, count]) => count >= SEEN).sort((a, b) => b[1] - a[1]).map(([key]) => key);

function weaponOf(weapon: WeaponSeen, items: Items): Kit['weapons'][number] {
  const known = items.get(weapon.name);
  const damage = known ? [CODES[known] ?? known] : often(weapon.words).filter((word) => groupOf(word) !== null).slice(0, 2);
  return { name: weapon.name, damage, risks: often(weapon.flags) };
}

/** Null when nothing worth saying was seen. */
export function kitOf(seen: Seen, items: Items): Kit | null {
  const words = often(seen.words);
  const grouped = new Map<DamageGroup, string[]>();
  for (const word of words) {
    const group = groupOf(word);
    if (group) grouped.set(group, [...(grouped.get(group) ?? []), word]);
  }
  const weapons = [...seen.weapons.values()]
    // the item list says what a listed item is; a sheathed scabbard or quiver is not a weapon
    .filter((weapon) => (weapon.listed && items.has(weapon.name)) || total(weapon.flags) >= TIED)
    .sort((a, b) => Number(b.listed) - Number(a.listed) || total(b.flags) - total(a.flags) || a.name.localeCompare(b.name))
    .slice(0, MOST_WEAPONS)
    .map((weapon) => weaponOf(weapon, items));
  const kit: Kit = {
    skins: [...seen.skins].sort(([a], [b]) => a.localeCompare(b)).map(([color, slots]) => ({ color, slots: [...slots].sort() })),
    types: [...grouped].map(([group, list]) => ({ group, words: list })),
    others: words.filter((word) => groupOf(word) === null).slice(0, MOST_OTHERS),
    risks: often(seen.flags),
    weapons,
  };
  return Object.values(kit).some((list) => list.length > 0) ? kit : null;
}

export const HEADING = '## Gear and damage';
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function section(kit: Kit): string {
  const lines = [HEADING, ''];
  for (const { color, slots } of kit.skins) lines.push(`- Seen with ${capital(color)} dragon skin (${slots.join(', ')})`);
  if (kit.types.length > 0) {
    lines.push(`- Damage types: ${kit.types.flatMap(({ words }) => words).join(', ')}`);
  }
  if (kit.others.length > 0) lines.push(`- Other attacks: ${kit.others.join(', ')}`);
  if (kit.risks.length > 0) lines.push(`- Weapon effects: ${kit.risks.join(', ')}`);
  if (kit.weapons.length > 0) {
    lines.push('', '### Weapons', '');
    for (const { name, damage, risks } of kit.weapons) {
      const facts = [damage.length > 0 ? damage.join(', ') : 'damage type unknown', ...risks];
      lines.push(`- ${name}: ${facts.join('; ')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
