// apps/game-client/src/features/plugins/core-plugins/who-name.ts
//
// Which word of a who-list line is the character's name. After the clan or kingdom a line prints any
// rank or custom title, then the name: "(VR) Aboleth Pomacanthus Asfur." A title list alone cannot keep
// up with custom titles, so names heard where the game always prints the real one come first.

// Titles seen in front of a name in the game logs, checked against the public rosters (2026-12).
export const TITLE_WORDS: ReadonlySet<string> = new Set(
  (
    'Abbott Aboleth Acolyte Adept Admiral Advisor Advocate Ambassador Analyst Apprentice Arcanist Archmage ' +
    'Archmagus Archon Archwizard Armiger Artificer Aspirant Assistant Axebearer Baron Baroness Bayam Bishop ' +
    'Bloodmage Bloodwarden Brave Brother Brute Brutish Cabin Cadet Caliph Captain Cardinal Champion Chancellor ' +
    'Chaplain Chief_librarian Citizen Civilian Cleaver Clerist Colonel Commander Confessor Conjuress ' +
    'Connoisseur Conscript Corporal Count Countess Crafter Crier Crownguard Crusher Dame Darkness Deacon ' +
    'Deadspeaker Deckhand Defender Devout Disciple Doozer Dread Dreadborn Drottning Drunkard Duchess Duke Earl ' +
    'Eidolon Elder Emissary Emperor Empress Enlisted Ensign Eriaf Exarch Executioner Explorer Fallah Fiend ' +
    'Finder Floramancer Ganker General Gentleman Ghost Gladius Gorger Grand Grandmother Grunt Guard Guardian ' +
    'Guardsman Guest Hajji Harbinger Headmistress Healer Hellion High Historian Hollow Horsemaster Hunter ' +
    'Huntress Infected Infernalist Initiate Inquisitor Jarl Joker Jujumaster Jujumon King Knight Laborer Lady ' +
    'Legend Legionnaire Lexicon Lieutenant Longbeard Lord Lurker Magi Magistrate Magus Magus-murshid Marine ' +
    'Mariner Marshal Master Mate Mayor Medic Menace Mentor Minister Misericorde Mogul Monsignor Moonlighter ' +
    'Murid Mystic Nameless Nascent Neophyte Noble Notorious Novitiate Officer Ogrelord Oneiromancer Overlord ' +
    'Page Patron Person Philanthropist Pirate Pisacha Postulant Priest Prince Princess Private Prodigy ' +
    'Professor Protector Purveyor Quarlani Queen Queensguard Raider Reaper Recruit Regent Renown Researcher ' +
    'Ritualist Rom-baro Royal Sage Sahir Sailor Samaritan Sandsworn Scallywag Scholarch Scout Seeker Senator ' +
    'Sentinel Sentry Sergeant Shade Shadowhunter Sheikh Sheriff Shortbeard Sir Sister Slave Smasher Soldier ' +
    'Speaker Spectre Spellbinder Spiritualist Stablemaster Steward Strategist Student Sultan Supreme Swordsman ' +
    'Tactician Tadpole Templar Thane Thaumaturge The Thrall Troublemaker Tyro Umbrus Urchin Vengeant Veteran ' +
    'Viking-queen Virtuoso Visionary Vizier Voivode Warden Warg Warlord Warwright Windseer Wizard Wraith'
  ).split(' '),
);

// Only lines a player, never a mob, can produce: the out-of-character channels and arena results.
const HEARD_RES = [
  /^(?:\([^)]*\) )?([A-Z][A-Za-z']{1,20}) (?:OOC(?: Clan| Kingdom)?|Bloodbath): '/,
  /\] ([A-Z][A-Za-z']{1,20}) got \w+ by ([A-Z][A-Za-z']{1,20}) \[/,
];
const NOT_NAMES = new Set(['You', 'Someone', 'The', 'An']);

/** The character names a line proves real; empty for any other line. */
export function heardNames(line: string): string[] {
  for (const re of HEARD_RES) {
    const match = re.exec(line);
    if (match) return match.slice(1).filter((name) => !NOT_NAMES.has(name));
  }
  return [];
}

/** The name text of a who line runs up to the first comma or bracket. */
function words(rest: string): string[] {
  return (/^[\w\s'-]+/.exec(rest)?.[0] ?? '').trim().split(/\s+/);
}

/**
 * The name, and the words in front of it: a heard name that is no title, else any heard name, else the
 * first word that is no title (the last word when they all are).
 */
export function whoName(rest: string, heard: (word: string) => boolean): { name: string; before: string[] } {
  const all = words(rest);
  const first = all.slice(0, 6);
  let at = first.findIndex((word) => !TITLE_WORDS.has(word) && heard(word));
  if (at < 0) at = first.findIndex(heard);
  if (at < 0) at = all.findIndex((word) => !TITLE_WORDS.has(word));
  if (at < 0) at = all.length - 1;
  return { name: all[at], before: all.slice(0, at) };
}
