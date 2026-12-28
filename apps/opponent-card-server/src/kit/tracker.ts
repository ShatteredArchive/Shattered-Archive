// What the logs show a player carrying and attacking with: dragonskin pieces from equipment listings and the lines about them,
// attack words from their hits, and weapon flags from the line a weapon's effect prints. A flag line names the weapon and not
// its holder, so it is tied to whoever swung at that target just before.

import { dmgSource, dmgTarget, parseDmgLine } from '@shatteredarchive/combat-text';

const COLORS = 'gold|golden|silver|brass|bronze|copper|steel|red|blue|green|black|white|brown|crystal|topaz|emerald|sapphire|amethyst';
const SKIN_RE = new RegExp(`\\b(${COLORS}) dragonskin\\b(.*)`, 'i');
/** A dragonskin piece's slot, from what the piece is called. */
const SLOTS: [RegExp, string][] = [
  [/\b(tunic|breastplate|shirt)\b/, 'torso'],
  [/\bhelmet\b/, 'head'],
  [/\b(leggings|pants|barding|greaves|leg wraps|flank guards)\b/, 'legs'],
  [/\b(boots|hoof|shoes)\b/, 'feet'],
  [/\bgloves\b/, 'hands'],
  [/\bsleeves\b/, 'arms'],
];

export type DamageGroup = 'slash' | 'pierce' | 'bash' | 'magic';
// The server's groupings (Server.Dsl/Calculators/DamageTypeGroupings.cs), in the words a hit line uses.
const GROUPS: Record<DamageGroup, string[]> = {
  pierce: ['bite', 'charge', 'grep', 'peck', 'pierce', 'stab', 'sting', 'thrust'],
  bash: ['beating', 'blast', 'crush', 'pound', 'punch', 'slap', 'slime', 'smash', 'suction', 'thwack'],
  slash: ['chop', 'claw', 'cleave', 'scratch', 'slash', 'slice', 'whip'],
  magic: [
    'acidic bite', 'divine power', 'drain', 'life drain', 'flame', 'flaming bite', 'chill', 'freezing bite', 'magic', 'shock',
    'shocking bite', 'wrath',
  ],
};
export const groupOf = (word: string): DamageGroup | null =>
  (Object.keys(GROUPS) as DamageGroup[]).find((group) => GROUPS[group].includes(word)) ?? null;

export type Flag = 'shocking' | 'flaming' | 'frost' | 'vampiric' | 'mana drain' | 'poison' | 'holy' | 'unholy';
/** Each pattern's groups are the weapon and whom it struck, in the order `weaponFirst` says. */
const FLAG_LINES: { flag: Flag; re: RegExp; weaponFirst: boolean }[] = [
  { flag: 'flaming', re: /^(.+) sears your flesh\.$/, weaponFirst: true },
  { flag: 'flaming', re: /^(.+) is burned by (.+)\.$/, weaponFirst: false },
  { flag: 'shocking', re: /^You are shocked by (.+)\.$/, weaponFirst: true },
  { flag: 'shocking', re: /^(.+) is struck by lightning from (.+)\.$/, weaponFirst: false },
  { flag: 'frost', re: /^The cold touch of (.+) surrounds you with ice\.$/, weaponFirst: true },
  { flag: 'frost', re: /^(.+) freezes (.+)\.$/, weaponFirst: true },
  { flag: 'vampiric', re: /^You feel (.+) drawing your life away\.$/, weaponFirst: true },
  { flag: 'vampiric', re: /^(.+) draws life from (.+)\.$/, weaponFirst: true },
  { flag: 'mana drain', re: /^(.+) draws energy from (.+)\.$/, weaponFirst: true },
  { flag: 'poison', re: /^(.+) is poisoned by the venom on (.+)\.$/, weaponFirst: false },
];
const FLASH_RE = /^A flash of (holy|unholy) power erupts from (.+) and hits (.+)!$/;

const LISTING_RE = /^(?:\[[^\]]*\] )?([A-Z][A-Za-z'-]+) is using:$/;
const WORN_RE = /^<((?:used|worn|wielded|held|floating|sheathed|secondary)[^>]*)>\s*(.+)$/;
const WIELD_SLOTS = new Set(['wielded', 'secondary weapon', 'sheathed']);
const CARRY_RE = /^([A-Z][A-Za-z'-]+) (?:wears|stops using|gets|drops|gives \S+) (.+)$/;
/** Lines between a swing and the flag it set off. */
const ADJACENT = 3;

export interface WeaponSeen {
  name: string;
  /** Seen in one of their equipment listings, in a hand or sheath. */
  listed: boolean;
  flags: Map<Flag, number>;
  words: Map<string, number>;
}

export interface Seen {
  /** Color to the slots of the pieces seen. */
  skins: Map<string, Set<string>>;
  words: Map<string, number>;
  flags: Map<Flag, number>;
  weapons: Map<string, WeaponSeen>;
}

const bump = <K>(map: Map<K, number>, key: K): void => void map.set(key, (map.get(key) ?? 0) + 1);
const itemName = (text: string): string => text.replace(/^(?:\s*\([^)]*\))+\s*/, '').replace(/\.$/, '').trim().toLowerCase();
const who = (text: string): string => text.replace(/^(?:\[[^\]]*\] )?/, '');

interface Swing {
  line: number;
  source: string;
  target: string;
  word: string;
}

export class Tracker {
  readonly players = new Map<string, Seen>();
  private readonly names: ReadonlySet<string>;
  private line = 0;
  private swings: Swing[] = [];
  private listing: { name: string; item: { slot: string; text: string } | null } | null = null;

  /** Only these players are followed. */
  constructor(names: ReadonlySet<string>) {
    this.names = names;
  }

  private seen(name: string): Seen | null {
    if (!this.names.has(name)) return null;
    let seen = this.players.get(name);
    if (!seen) this.players.set(name, (seen = { skins: new Map(), words: new Map(), flags: new Map(), weapons: new Map() }));
    return seen;
  }

  private weapon(seen: Seen, name: string): WeaponSeen {
    const key = name.toLowerCase();
    let weapon = seen.weapons.get(key);
    if (!weapon) seen.weapons.set(key, (weapon = { name: key, listed: false, flags: new Map(), words: new Map() }));
    return weapon;
  }

  private skin(name: string, item: string): void {
    const found = SKIN_RE.exec(item);
    const slot = found && SLOTS.find(([re]) => re.test(found[2].toLowerCase()))?.[1];
    const seen = slot ? this.seen(name) : null;
    if (!found || !slot || !seen) return;
    const color = found[1].toLowerCase().replace('golden', 'gold');
    seen.skins.set(color, (seen.skins.get(color) ?? new Set()).add(slot));
  }

  /** The listed item is complete: a long name wraps onto a second line, so it is taken when the next one starts. */
  private takeItem(): void {
    const listing = this.listing;
    if (!listing?.item) return;
    const { slot, text } = listing.item;
    listing.item = null;
    this.skin(listing.name, text);
    const seen = WIELD_SLOTS.has(slot) ? this.seen(listing.name) : null;
    if (seen) this.weapon(seen, itemName(text)).listed = true;
  }

  private inListing(text: string): boolean {
    const header = LISTING_RE.exec(text);
    if (header) {
      this.takeItem();
      this.listing = { name: header[1], item: null };
      return true;
    }
    if (!this.listing) return false;
    const worn = WORN_RE.exec(text);
    if (worn) {
      this.takeItem();
      this.listing.item = { slot: worn[1], text: worn[2] };
      return true;
    }
    // the rest of a wrapped name starts in lower case; anything else ends the listing
    if (this.listing.item && /^[a-z]/.test(text)) {
      this.listing.item.text += ` ${text}`;
      return true;
    }
    this.takeItem();
    this.listing = null;
    return false;
  }

  private swingAt(target: string): Swing | undefined {
    return this.swings.filter((swing) => swing.target === target).pop();
  }

  private flag(flag: Flag, weaponName: string, target: string): void {
    const swing = this.swingAt(target.replace(/^(?:an?|the) /i, '').replace(/^you$/i, 'you'));
    const seen = swing && this.seen(swing.source);
    if (!swing || !seen) return;
    bump(seen.flags, flag);
    const weapon = this.weapon(seen, weaponName);
    bump(weapon.flags, flag);
    bump(weapon.words, swing.word);
  }

  /** Takes one cleaned line of one log, in order. */
  push(text: string): void {
    this.line++;
    this.swings = this.swings.filter((swing) => this.line - swing.line <= ADJACENT);
    if (this.inListing(text)) return;
    // speech ends in a quote; nothing below does
    if (text.endsWith("'")) return;
    const carry = CARRY_RE.exec(who(text));
    if (carry) this.skin(carry[1], carry[2]);
    const line = who(text);
    const flash = FLASH_RE.exec(line);
    if (flash) return this.flag(flash[1] as Flag, flash[2], flash[3]);
    for (const { flag, re, weaponFirst } of FLAG_LINES) {
      const found = re.exec(line);
      if (!found) continue;
      const [first, second] = [found[1], found[2] ?? 'you'];
      return weaponFirst ? this.flag(flag, first, second) : this.flag(flag, second, first);
    }
    const hit = parseDmgLine(text);
    if (!hit) return;
    const source = dmgSource(text, hit.plainIndex);
    const before = who(text.slice(0, hit.plainIndex)).replace(/[\s*<>=-]+$/, '');
    if (!before.startsWith(`${source}'s `)) return;
    const word = before.slice(source.length + 3).toLowerCase().replace(/ (?:does|do)$/, '');
    const target = dmgTarget(text.slice(hit.plainIndex + hit.key.length)).replace(/[\s<>*=!.-]+$/, '');
    this.swings.push({ line: this.line, source, target: target.replace(/^you$/i, 'you'), word });
    const seen = this.seen(source);
    if (seen) bump(seen.words, word);
  }

  /** The log has ended: nothing carries into the next one. */
  end(): void {
    this.takeItem();
    this.listing = null;
    this.swings = [];
  }
}
