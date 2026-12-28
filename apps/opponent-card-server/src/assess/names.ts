// The who list's short race and class names, as the server's calculators spell them. A code with no entry (dragon colours and
// their "Dra" class, giants) has no calculator figure and is compared with players only.

const RACES: Record<string, string> = {
  Arbor: 'Arboren', 'B-Bear': 'Bugbear', Cent: 'Centaur', 'D-Dwf': 'Dark Dwarf', 'D-Elf': 'Dark Elf', DGnome: 'Deep Gnome',
  'G-Ogre': 'Giant Ogre', Gully: 'Gully Dwarf', 'H-Dwf': 'Hill Dwarf', 'H-Elf': 'Half Elf', 'H-Ogre': 'Half Ogre',
  HobGob: 'Hobgoblin', Lagoda: 'Lagodae', 'M-Dwf': 'Mountain Dwarf', Minotr: 'Minotaur', 'S-Elf': 'Shalonesti Elf',
  'Sea-E': 'Sea Elf', TGnome: 'Tinker Gnome', 'W-Elf': 'Wild Elf',
};

// Checked against who lists in the logs: "Skd" is in every clan (Skald), "Skn" almost only in Shadow (Shadowknight).
const CLASSES: Record<string, string> = {
  Arm: 'Armsman', Asn: 'Assassin', Avg: 'Avenger', Bar: 'Barbarian', Bat: 'Battlerager', Bla: 'Bladesinger',
  Bmg: 'Battlemage', Bnd: 'Bandit', Brd: 'Bard', Brw: 'Brewmaster', CWv: 'Chaos Weaver', Cfr: 'Confessor', Cha: 'Charlatan',
  Cle: 'Cleric', Cru: 'Crusader', Dru: 'Druid', Eld: 'Eldritch', Enc: 'Enchantor', Gbd: 'Gravebinder', Ill: 'Illusionist',
  Inv: 'Invoker', Jng: 'Jongleur', Mag: 'Mage', Mon: 'Monk', Mtl: 'Mentalist', Nec: 'Necromancer', Nin: 'Ninja',
  Nsh: 'Nightshade', Ovt: 'Ovate', Pal: 'Paladin', Pir: 'Pirate', Pri: 'Priest', Pug: 'Pugilist', Ran: 'Ranger',
  Run: 'Runesmith', Sam: 'Samurai', Sha: 'Shaman', Shu: 'Shukenja', Skd: 'Skald', Skn: 'Shadowknight', Slr: 'Dragonslayer',
  Smg: 'Shadowmage', Swb: 'Swashbuckler', Thi: 'Thief', Tra: 'Transmuter', War: 'Warrior', Wit: 'Witch', Wlk: 'Warlock',
  WuJ: 'Wu Jen',
};

// The level 51 crafted armor slots: head, body, arms, hands, legs and feet.
const CRAFTED_SLOTS = 6;
// The classes the server puts in its Mage and Cleric groups: casters and healers put more HP on crafted pieces.
const CASTERS = new Set([
  'Battlemage', 'Chaos Weaver', 'Eldritch', 'Enchantor', 'Illusionist', 'Invoker', 'Mage', 'Mentalist', 'Necromancer',
  'Shadowmage', 'Transmuter', 'Warlock', 'Witch', 'Wu Jen', 'Cleric', 'Confessor', 'Druid', 'Priest', 'Runesmith', 'Shaman', 'Shukenja',
]);

/** The per-piece bonus this class most likely wears. */
export const likelySet = (cls: string): 25 | 40 => (CASTERS.has(cls) ? 40 : 25);

/** The HP a full set of crafted armor is likely to add for this class. */
export const craftedBonus = (cls: string): number => CRAFTED_SLOTS * likelySet(cls);

// The rosters spell some of these their own way.
const ROSTER_CLASSES: Record<string, string> = { 'Shadow Knight': 'Shadowknight', 'Dragon Slayer': 'Dragonslayer' };
const capitals = (name: string): string => name.replace(/(^| )([a-z])/g, (_, space: string, letter: string) => space + letter.toUpperCase());

/** From a who list code or a roster's spelling ("Sea elf"). */
export const raceName = (code: string | undefined): string | undefined => (code ? capitals(RACES[code] ?? code) : undefined);
export const className = (code: string | undefined): string | undefined =>
  code ? (CLASSES[code] ?? ROSTER_CLASSES[code] ?? code) : undefined;
