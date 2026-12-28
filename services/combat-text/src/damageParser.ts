// Damage parsing utilities for the DSL log viewer
// Values ported from apps/game-client/src/features/combat/damage/damage-map.ts

export const DAMAGE_VALUES: Record<string, number> = {
  // Greens
  misses: 0,      miss: 0,
  scratches: 2.5, scratch: 2.5,
  grazes: 6.5,    graze: 6.5,
  hits: 10.5,     hit: 10.5,
  injures: 14.5,  injure: 14.5,
  wounds: 18.5,   wound: 18.5,
  mauls: 22.5,    maul: 22.5,
  decimates: 26.5, decimate: 26.5,
  devastates: 30.5, devastate: 30.5,
  maims: 34.5,    maim: 34.5,
  // Yellows
  MUTILATES: 38.5, MUTILATE: 38.5,
  DISEMBOWELS: 42.5, DISEMBOWEL: 42.5,
  DISMEMBERS: 46.5, DISMEMBER: 46.5,
  MASSACRES: 50.5, MASSACRE: 50.5,
  MANGLES: 54.5,  MANGLE: 54.5,
  // Reds
  DEMOLISHES: 58.5, DEMOLISH: 58.5,
  DEVASTATES: 68,  DEVASTATE: 68,
  OBLITERATES: 88, OBLITERATE: 88,
  ANNIHILATES: 113, ANNIHILATE: 113,
  ERADICATES: 138, ERADICATE: 138,
  // Blinks
  GHASTLY: 163,
  HORRID: 188,
  DREADFUL: 213,
  HIDEOUS: 238,
  INDESCRIBABLE: 263,
  UNSPEAKABLE: 276,
};

/**
 * The HP band each damage verb stands for (inclusive). DAMAGE_VALUES above holds the MIDPOINT of these bands
 * (scratches 1-4 -> 2.5, hits 9-12 -> 10.5, DEVASTATES 61-75 -> 68, ...); it is not a median or an average of
 * observed damage. The bands are the classic ROM damage-message thresholds and were checked against the server
 * log corpus (2026-12-02): in rounds where exactly one damage line was aimed at You, the most HP ever lost for a
 * verb sits on its upper edge (scratches 4, grazes 8, hits 12 ... mangles 56, demolishes 60, annihilates 125).
 * UNSPEAKABLE is open-ended: 276 and up (its "value" 276 is its floor, not a midpoint).
 */
export const DAMAGE_RANGES: Record<string, { min: number; max: number }> = (() => {
  const bands: Array<[string[], number, number]> = [
    [['misses', 'miss'], 0, 0],
    [['scratches', 'scratch'], 1, 4],
    [['grazes', 'graze'], 5, 8],
    [['hits', 'hit'], 9, 12],
    [['injures', 'injure'], 13, 16],
    [['wounds', 'wound'], 17, 20],
    [['mauls', 'maul'], 21, 24],
    [['decimates', 'decimate'], 25, 28],
    [['devastates', 'devastate'], 29, 32],
    [['maims', 'maim'], 33, 36],
    [['MUTILATES', 'MUTILATE'], 37, 40],
    [['DISEMBOWELS', 'DISEMBOWEL'], 41, 44],
    [['DISMEMBERS', 'DISMEMBER'], 45, 48],
    [['MASSACRES', 'MASSACRE'], 49, 52],
    [['MANGLES', 'MANGLE'], 53, 56],
    [['DEMOLISHES', 'DEMOLISH'], 57, 60],
    [['DEVASTATES', 'DEVASTATE'], 61, 75],
    [['OBLITERATES', 'OBLITERATE'], 76, 100],
    [['ANNIHILATES', 'ANNIHILATE'], 101, 125],
    [['ERADICATES', 'ERADICATE'], 126, 150],
    [['GHASTLY'], 151, 175],
    [['HORRID'], 176, 200],
    [['DREADFUL'], 201, 225],
    [['HIDEOUS'], 226, 250],
    [['INDESCRIBABLE'], 251, 275],
    [['UNSPEAKABLE'], 276, Infinity],
  ];
  const out: Record<string, { min: number; max: number }> = {};
  for (const [keys, min, max] of bands) for (const k of keys) out[k] = { min, max };
  return out;
})();

// Sorted longest-first so "OBLITERATES" beats "OBLITERATE", etc.
export const DAMAGE_KEYS_SORTED = Object.keys(DAMAGE_VALUES).sort((a, b) => b.length - a.length);

// Condition/status phrase suffixes that contain a DAMAGE_VALUES keyword ("scratches"/"wounds")
// but are health reports, not combat hits. Ported from opponent-buckets.ts and
// self-condition-buckets.ts in apps/game-client/src/features/combat/ — only the tiers whose
// wording collides with a damage keyword are needed here.
export const CONDITION_SUFFIXES = [
  'a few scratches.',                        // "<name> has a few scratches." / "You have a few scratches."
  'some small wounds and bruises.',          // "... has/have some small wounds and bruises."
  'quite a few wounds.',                     // "... has/have quite a few wounds."
  'some big nasty wounds and scratches.',    // "... has/have some big nasty wounds and scratches."
];

const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;
export function stripAnsi(s: string): string { return s.replace(ANSI_RE, ''); }

export function fmt1(n: number): string {
  const v = Math.round((n ?? 0) * 10) / 10;
  return Number.isFinite(v) ? (v % 1 === 0 ? String(v) : v.toFixed(1)) : '0';
}

export interface ParsedDmg {
  key: string;
  value: number;
  /** Character index of the keyword in the stripped (no-ANSI) text. */
  plainIndex: number;
}

/**
 * Damage of one weapon-flag proc, whole numbers (the game deals whole HP). REFERENCE ONLY except `flash`: the
 * viewer scores just the flash lines, because the other echoes carry no damage word and are not tallied.
 *
 * `flash` is the owner's figure; holy and unholy do the same damage (the corpus cannot show it: a flash never lands
 * on You). Vampiric is the measured average taken per drain (see VAMPIRIC_HEAL for what the wielder gets
 * back). The rest are rounded from HP lost by You per flag line, fitted over 797,955 server-log rounds
 * (see README "Damage tiers and weapon flags"): shocked 3.3, burned 4.2, frost 3.8, holy wrath 4.4.
 * Unholy wrath measured about 1, which is treated as misleading: it is set equal to holy wrath.
 */
export const WEAPON_FLAG_DAMAGE = {
  /** "A flash of holy|unholy power erupts from <item> and hits X!" */
  flash: 5,
  /** Shocking: "You are shocked by <item>." / "X is struck by lightning from <item>." */
  shocking: 3,
  /** Flaming: "<item> sears your flesh." / "X is burned by <item>." */
  flaming: 4,
  /** Frost: "The cold touch of <item> surrounds you with ice." / "<item> freezes X." */
  frost: 4,
  /** Vampiric: "You feel <item> drawing your life away." / "<item> draws life from X." */
  vampiric: 4,
  /** Holy wrath: "You feel a surge of <name>'s holy wrath race through your body." */
  holyWrath: 4,
  /** Unholy wrath: same damage as holy wrath. */
  unholyWrath: 4,
  /** Mana drain takes mana, not HP: "<item> draws energy from X." / "You feel something drawing your energy away." */
  manaDrain: 1,
} as const;

/** Damage scored for one item proc line ("A flash of holy power erupts from <item> and hits X!"). */
export const WEAPON_EFFECT_DAMAGE: number = WEAPON_FLAG_DAMAGE.flash;
const PROC_RE = /^\s*(?:\[[^\]]*\]\s*)?An?\s.*\berupts from\b.*\band hits?\b/i;

const SPEECH_VERBS = 'say|says|tell|tells|yell|yells|shout|shouts|ask|asks|answer|answers|clan|clans|gossip|gossips|whisper|whispers|chat|chats|reply|replies';
// A speaker, a speech verb (optionally "in a deep voice" / "(to X)"), then a quote: "<who> says in a deep voice '...'".
// Or a typed command echo at the start of the line: "say ...", "tell Bob ...", ">Kes ...".
const SPEECH_RE = new RegExp(`^(?:\\([^)]*\\)\\s*)?(?:[^'"]{1,60}?\\s(?:${SPEECH_VERBS})\\b[^']{0,60}'|(?:${SPEECH_VERBS})\\s)`);

/**
 * Parse a damage keyword from a line that may or may not contain ANSI codes.
 * Strips ANSI first, then case-sensitively matches damage keys (longest first).
 * Returns null if no damage keyword found.
 */
export function parseDmgLine(line: string): ParsedDmg | null {
  const plain = stripAnsi(line);
  // Defence lines are not damage: "senses they're about to be hit and deflects the blow" contains
  // the damage word "hit" and would otherwise be tallied as a 10.5 hit.
  if (parseDefenceLine(plain)) return null;
  // "Wimpy set to 50 hit points." (and any other line about hit POINTS) is not a hit.
  if (/\bhit points?\b/i.test(plain)) return null;
  // Speech is not combat: "Kessa says 'hit me'", "You say (to X) 'miss'", "Nash clans '...'", and the typed
  // command echo "say hit me" / "clan ...".
  if (SPEECH_RE.test(plain)) return null;
  // Skip death/kill announcement lines where damage verbs appear in non-combat context
  if (/\bDEAD[.!]/.test(plain) || /\bhits the ground\b/.test(plain)) return null;
  // Skip condition/status lines whose wording happens to contain a damage keyword.
  // Literal suffixes ported from opponent-buckets.ts ("<name> has/is/looks ...") and
  // self-condition-buckets.ts ("You have/are ...") — only the tiers that collide with
  // a DAMAGE_VALUES key need listing here.
  for (const suffix of CONDITION_SUFFIXES) {
    if (plain.includes(suffix)) return null;
  }
  // Healing wording: "Shadow coils around Eryn, seeping inward as their wounds knit beneath its embrace."
  // (dark healing) carries the damage word "wounds" but restores HP. Left in, it became a fake attacker that
  // "hit" for 18.5 each cast and inflated the fight total in both the pov and the arena-viewer logs.
  if (/\bwounds? knit\b/i.test(plain)) return null;
  // Skip spell/affect display lines ("modifies hit roll by N for N cycles")
  if (/\bmodifies\s+\w+\s+roll\b/i.test(plain)) return null;
  for (const key of DAMAGE_KEYS_SORTED) {
    const idx = plain.indexOf(key);
    if (idx === -1) continue;
    // Word-boundary check (prev/next char must not be a letter)
    const pre  = idx > 0               ? plain[idx - 1]          : ' ';
    const post = idx + key.length < plain.length ? plain[idx + key.length] : ' ';
    if (/[a-zA-Z]/.test(pre) || /[a-zA-Z]/.test(post)) continue;
    // An item proc ("A flash of holy power erupts from <item> and hits X!") says "hits" but is a flat weapon
    // flag worth about 5, not the 10.5 of the "hits" tier.
    if (PROC_RE.test(plain)) return { key, value: WEAPON_EFFECT_DAMAGE, plainIndex: idx };
    return { key, value: DAMAGE_VALUES[key], plainIndex: idx };
  }
  return null;
}

// Some logs end a damage line with a one-letter marker after two or more spaces ("Your pierce hits Ilvane.  V").
// It is not part of the target's name; left on, it made "Ilvane" and "Ilvane.  V" two different targets.
const TRAILING_MARK_RE = /([.!])[ \t]{2,}[A-Z][ \t]*(?=[\r\n]*$)/;

// Matches "[ Room Name ] " at the start of a line
const ROOM_PREFIX_RE = /^\s*\[[^\]]*\]\s*/;

/**
 * Drops the trailing characters that match the one-character pattern (no /g flag). A loop, not /[...]+$/: that regex retries
 * from every position of a long run that is not at the end, which takes seconds on a very long line.
 */
export function trimEndChars(text: string, oneChar: RegExp): string {
  let end = text.length;
  while (end > 0 && oneChar.test(text[end - 1])) end--;
  return text.slice(0, end);
}

/**
 * The attacker named in "You get hit by <name>'s <weapon>", without an article, or null. Searched in steps so it stays linear:
 * first a name after an article, and only when there is none, whatever follows "by" (so "a 's " still names "a").
 */
function hitByName(line: string): string | null {
  const head = /^You (?:get|got) hit by /i.exec(line);
  if (!head) return null;
  const rest = line.slice(head[0].length);
  // where the next possessive starts, leaving at least one character of name after "from"
  const possessive = (from: number) => {
    const at = rest.slice(from).search(/(?<=.)['’]s\s/i);
    return at === -1 ? -1 : from + at;
  };
  const article = /^(?:an?|the)\s+/i.exec(rest);
  let start = article ? article[0].length : 0;
  let end = article ? possessive(start) : -1;
  if (article && end === -1) {
    end = possessive(article[0].trimEnd().length + 1); // only spaces between the article and the 's: the name reads as empty
    start = end - 1;
  }
  if (end === -1) {
    end = possessive(0);
    start = 0;
  }
  if (end === -1) return null;
  const named = rest.slice(start, end);
  return /[\r\n\u2028\u2029]/.test(named) ? null : named.trim(); // a name never runs over a line break
}

/** Source name for item-proc damage ("A flash of holy power erupts from <item> and hits X!"). */
export const WEAPON_EFFECT = 'Weapon effect';

/**
 * Extract the attacker name from the left side of the plain-text line.
 * Strips any room prefix ([ Room Name ]) and possessive+weapon (" 's chop").
 */
export function dmgSource(plain: string, keyIdx: number): string {
  if (keyIdx <= 0) return '?';
  const named = plain
    .slice(0, keyIdx)
    .replace(ROOM_PREFIX_RE, '')    // strip [ Room Name ]
    .trim();
  const undecorated = trimEndChars(named, /[*>=<\-\s]/); // strip trailing decoration
  const left = trimEndChars(undecorated, /[,:;.\s]/).trim(); // strip trailing punctuation
  if (!left) return '?';
  // "You get hit by Ilvane's concealed dagger!": damage taken, so the source is the one named after "by".
  const hitBy = hitByName(plain.replace(ROOM_PREFIX_RE, ''));
  if (hitBy !== null) return hitBy;
  if (left.startsWith('Your ') || left.startsWith('You ')) return 'You';
  // "A flash of holy power erupts from a pair of bull elephant leather pit wraps and hits Kessa!":
  // an item proc. The line names the item, not who wears it, so it gets its own row rather than
  // a sentence fragment as an "actor".
  if (/^An?\s.*\berupts from\b/i.test(left)) return WEAPON_EFFECT;
  // "Garrick's shocking bite" → "Garrick"
  const possIdx = left.indexOf("'s ");
  if (possIdx !== -1) return left.slice(0, possIdx).trim();
  return left;
}

/**
 * Extract the target from the text AFTER the damage keyword.
 * e.g. " Garrick." → "Garrick"
 *      " <<< Fenna!" → "Fenna"
 *      " a gryffon!" → "gryffon"
 *      " things to Fenna!" → "Fenna"
 */
export function dmgTarget(textAfterKey: string): string {
  // Strip leading decoration chars (*, >, <, =, !) and whitespace
  const unmarked = textAfterKey
    .replace(/^[\s*><!=-]+/, '')
    .replace(TRAILING_MARK_RE, '$1');
  const text = trimEndChars(unmarked, /[!\r\n.]/).trim();
  if (!text) return '?';

  // "You get hit by Ilvane's concealed dagger!": the one hit is you.
  if (/^by\s+\S.*['’]s\s/i.test(text)) return 'you';

  // "a X" / "an X" — target prefixed with article
  const aMatch = text.match(/^an?\s+(\S.*)/i);
  if (aMatch) return trimEndChars(aMatch[1], /[!\r\n.]/).trim();

  // "things to X" — used by HIDEOUS-tier hit messages
  const thingsTo = text.match(/^things to (.+)$/i);
  if (thingsTo) return trimEndChars(thingsTo[1], /[!\r\n.]/).trim();

  if (/^you$/i.test(text)) return 'you';

  return text;
}

// ─── Defences ─────────────────────────────────────────────────────────────────
//
// A defence line is the game's report that an attack was turned aside. It REPLACES the
// hit/miss line for that attack (checked against the 2026-11-25 server log: a parried mob
// attack produces "You parry X's attack." and no damage line), so a defence is its own event.
//
// Wording sources: every form marked [corpus] was counted in the server log corpus
// (the private game-server log corpus, 411 jsonl files);
// [owner] forms are the owner's own wording for newer messages that the corpus predates.
// Third-person dodge/parry/shield-block lines were not found in the corpus (the game only
// shows those to the people involved), so they are deliberately not parsed.

export type DefenceKind = 'dodge' | 'parry' | 'shield block' | 'danger sense' | 'slip' | 'pit guard';

export const DEFENCE_KINDS: readonly DefenceKind[] = [
  'dodge', 'parry', 'shield block', 'danger sense', 'slip', 'pit guard',
];

export interface DefenceInfo {
  kind: DefenceKind;
  /** Pit guard only: the second forearm deflected a second swing. Counts as its own defence. */
  second?: boolean;
}

interface DefenceRule {
  kind: DefenceKind;
  second?: boolean;
  re: RegExp;
  /** Fixed defender when the line does not name one ("You dodge ..."). */
  defender?: string;
  /** Fixed attacker when the line does not name one ("... dodges your attack."). */
  attacker?: string;
}

// ['’]: the game uses a plain apostrophe; the second form guards against pasted logs.
// SK: what was attacked with. Usually "attack", but a named skill shows through ("parries your jab.",
// "dodges your uppercut.", "blocks your jab with a shield."; the corpus also has "parries your tiger strike.").
const SK = '(?:attack|[a-z]+(?: [a-z]+)?)';
const DEFENCE_RULES: DefenceRule[] = [
  // dodge
  { kind: 'dodge', re: new RegExp(`^You dodge (?<a>.+?)['’]s ${SK}\\.$`), defender: 'You' },              // [corpus]
  { kind: 'dodge', re: new RegExp(`^(?<d>.+?) dodges your ${SK}\\.$`), attacker: 'You' },                  // [corpus]
  // parry
  { kind: 'parry', re: new RegExp(`^You parry (?<a>.+?)['’]s ${SK}\\.$`), defender: 'You' },               // [corpus]
  { kind: 'parry', re: new RegExp(`^(?<d>.+?) parries your ${SK}\\.$`), attacker: 'You' },                 // [corpus]
  // shield block
  { kind: 'shield block', re: new RegExp(`^You block (?<a>.+?)['’]s ${SK} with your shield\\.$`), defender: 'You' }, // [corpus]
  { kind: 'shield block', re: new RegExp(`^(?<d>.+?) blocks your ${SK} with a shield\\.$`), attacker: 'You' },       // [corpus]
  // danger sense: the self form and the bystander form never name the attacker
  { kind: 'danger sense', re: /^You sense you['’]re about to be hit and deflect the blow\.$/, defender: 'You' }, // [owner]
  { kind: 'danger sense', re: /^(?<d>.+?) senses your attack coming and avoids its blow\.$/, attacker: 'You' },    // [corpus]
  { kind: 'danger sense', re: /^(?<d>.+?) senses they['’]re about to be hit and deflects the blow\.$/ },           // [corpus]
  // slip
  { kind: 'slip', re: /^You step clear of (?<a>.+?)['’]s swing\.$/, defender: 'You' },                  // [owner]
  { kind: 'slip', re: /^(?<d>.+?) steps clear of your swing\.$/, attacker: 'You' },                     // [owner]
  // pit guard, first forearm
  { kind: 'pit guard', re: /^You catch (?<a>.+?)['’]s blow on your forearms\.$/, defender: 'You' },     // [owner]
  { kind: 'pit guard', re: /^(?<d>.+?) catches your blow on (?:his|her|its|their) forearms\.$/, attacker: 'You' }, // [owner]
  { kind: 'pit guard', re: /^(?<d>.+?) catches (?<a>.+?)['’]s blow on (?:his|her|its|their) forearms\.$/ },          // [corpus]
  // pit guard, second forearm
  { kind: 'pit guard', second: true, re: /^You turn aside another blow from (?<a>.+?) with your other forearm\.$/, defender: 'You' },                              // [owner]
  { kind: 'pit guard', second: true, re: /^(?<d>.+?) turns aside another of your blows with (?:his|her|its|their) other forearm\.$/, attacker: 'You' },           // [owner]
];

/** "You" for the player; a leading article is dropped so "A gnome" and a damage target "gnome" agree. */
export function canonActor(name: string): string {
  const n = trimEndChars(name.trim(), /[.!]/);
  if (/^you$/i.test(n)) return 'You';
  return n.replace(/^(?:an?|the)\s+/i, '');
}

/**
 * Parse a line that reports an avoided attack. Returns the defender and attacker (canonical
 * names; '?' when the line does not say) or null when the line is not a defence.
 */
export function parseDefenceLine(line: string): (DefenceInfo & { defender: string; attacker: string }) | null {
  if (line.length > 400) return null;
  const plain = stripAnsi(line).replace(/[\r\n]+$/, '').replace(ROOM_PREFIX_RE, '').replace(TRAILING_MARK_RE, '$1').trim();
  for (const rule of DEFENCE_RULES) {
    const m = rule.re.exec(plain);
    if (!m) continue;
    const g = m.groups ?? {};
    return {
      kind: rule.kind,
      ...(rule.second ? { second: true } : {}),
      defender: rule.defender ?? canonActor(g.d),
      attacker: rule.attacker ?? (g.a ? canonActor(g.a) : '?'),
    };
  }
  return null;
}

/** The defence on a line as a DmgEvent (source = attacker, target = defender, value 0), or null. */
export function parseDefenceEvent(line: string): DmgEvent | null {
  const d = parseDefenceLine(line);
  if (!d) return null;
  return {
    source: d.attacker,
    target: d.defender,
    key: d.kind,
    value: 0,
    defence: { kind: d.kind, ...(d.second ? { second: true } : {}) },
  };
}

// ─── Terminal color constants ─────────────────────────────────────────────────
const R       = '\x1b[0m';
const CYAN    = '\x1b[0;36m';
const BCYAN   = '\x1b[1;36m';
const YELLOW  = '\x1b[0;33m';
const GRAY    = '\x1b[2;37m';
const MAGENTA = '\x1b[0;35m';
const BLUE    = '\x1b[0;34m';

// Damage tier colors — match DamageMapAnsi from damage-map.ts
const COL_GREEN  = '\x1b[0;32m';   // miss … maim  (0 – 34.5)
const COL_YELLOW = '\x1b[1;33m';   // MUTILATES … MANGLES  (38.5 – 54.5)
const COL_RED    = '\x1b[1;31m';   // DEMOLISHES … ERADICATES  (58.5 – 138)
const COL_BLINK  = '\x1b[1;37m';   // GHASTLY … UNSPEAKABLE  (163+)

/**
 * Returns the ANSI color for a damage value based on its tier.
 * Aggregated values use the same thresholds so totals are colored consistently.
 */
export function dmgColor(value: number): string {
  if (value <= 0)    return GRAY;
  if (value <= 34.5) return COL_GREEN;
  if (value <= 54.5) return COL_YELLOW;
  if (value <= 162)  return COL_RED;
  return COL_BLINK;
}

/** Inline damage annotation appended to a damage line: blue parens, tier-colored value. */
export const dmgAnnotation = (val: number): string =>
  ` ${BLUE}(${R}${dmgColor(val)}${fmt1(val)}${BLUE})${R}`;

// ─── Vampiric drains ───────────────────────────────────────────────────────────
// A vampiric weapon heals whoever wields it, and the game's line names only the victim. The wielder is taken to be the one who
// just swung at the victim, or else the one the weapon has consistently belonged to in this log, if they attacked the victim
// recently. A drain that cannot be tied to anyone heals nobody.

/** What one drain takes from its victim and gives its wielder: averages, the game rolls both. */
export const VAMPIRIC_DAMAGE: number = WEAPON_FLAG_DAMAGE.vampiric;
export const VAMPIRIC_HEAL = 2;

const FELT_RE = /^You feel (.+) drawing your life away\.$/;

const DRAWS = ' draws life from ';

/** "<weapon> draws life from <victim>." split at its last DRAWS, without a regex that backtracks over both names. */
function splitDrain(text: string): { weapon: string; victim: string } | null {
  if (!text.endsWith('.') || /[\r\n\u2028\u2029]/.test(text)) return null;
  const body = text.slice(0, -1);
  const at = body.lastIndexOf(DRAWS, body.length - DRAWS.length - 1); // leaves at least one character of victim
  return at > 0 ? { weapon: body.slice(0, at), victim: body.slice(at + DRAWS.length) } : null;
}

/** The weapon and victim of a drain line, or null. A line someone spoke ends in a quote and does not match. */
export function parseDrainLine(text: string): { weapon: string; victim: string } | null {
  const seen = splitDrain(text);
  // a hit's target is named without its article ("a purist" -> "purist"), so the victim is read the same way
  if (seen) return { weapon: seen.weapon, victim: seen.victim.replace(/^an? /i, '') };
  const felt = FELT_RE.exec(text);
  return felt ? { weapon: felt[1], victim: 'you' } : null;
}

/** A swing this close before the drain is the one that caused it. */
export const ADJACENT_LINES = 3;
/** A weapon's known wielder is believed only while they have attacked the victim this recently. */
export const RECENT_LINES = 20;
/** How many times, and how consistently, a weapon must be seen with one wielder. */
export const OWNER_SEEN = 3;
export const OWNER_SHARE = 0.9;

interface Swing {
  line: number;
  source: string;
  victim: string;
}

export class DrainLedger {
  private line = 0;
  private swings: Swing[] = [];
  private readonly weapons = new Map<string, Map<string, number>>();

  /** Takes one cleaned line; returns who it healed, when it is a drain whose wielder is known. */
  push(text: string): string | null {
    this.line++;
    this.swings = this.swings.filter((swing) => this.line - swing.line <= RECENT_LINES);
    const drain = parseDrainLine(text);
    if (drain) return this.wielder(drain.weapon, drain.victim);
    const hit = parseDmgLine(text);
    if (hit) {
      const victim = trimEndChars(dmgTarget(text.slice(hit.plainIndex + hit.key.length)), /[\s<>*=!.-]/);
      this.swings.push({ line: this.line, source: dmgSource(text, hit.plainIndex), victim });
    }
    return null;
  }

  private wielder(weapon: string, victim: string): string | null {
    const onVictim = this.swings.filter((swing) => swing.victim === victim);
    const last = onVictim[onVictim.length - 1];
    const owners = this.weapons.get(weapon.toLowerCase()) ?? new Map<string, number>();
    this.weapons.set(weapon.toLowerCase(), owners);
    if (last && this.line - last.line <= ADJACENT_LINES) {
      owners.set(last.source, (owners.get(last.source) ?? 0) + 1);
      return last.source;
    }
    const total = [...owners.values()].reduce((sum, count) => sum + count, 0);
    const owner = [...owners].find(([, count]) => count >= OWNER_SEEN && count >= OWNER_SHARE * total)?.[0];
    return owner !== undefined && onVictim.some((swing) => swing.source === owner) ? owner : null;
  }
}

// ─── One log, line by line ─────────────────────────────────────────────────────

/** What a viewer makes of one line: the damage to mark up, and the event to tally. Both null on any other line. */
export interface CombatLine {
  dmg: ParsedDmg | null;
  event: DmgEvent | null;
}

/** Colour codes, prompts, a room prefix and a damage note would all become part of the weapon's or a name. */
const bareLine = (line: string): string =>
  stripAnsi(line)
    .replace(/[\x07\r]/g, '')
    .trim()
    .replace(/^(?:(?:<[^>]*>|\[[^\]]*\])\s*)+/, '')
    .replace(/\s*\(\d+(?:\.\d+)? damage\)$/, '');

/** Reads one log's lines in order, which is what tying a drain to its wielder needs. Use one per pass over a log. */
export class CombatReader {
  private readonly drains = new DrainLedger();

  read(line: string): CombatLine {
    const bare = bareLine(line);
    const healer = this.drains.push(bare);
    const plain = stripAnsi(line);
    const drain = parseDrainLine(bare);
    if (drain) {
      const key = plain.includes('draws life') ? 'draws life' : 'drawing your life away';
      return {
        dmg: { key, value: VAMPIRIC_DAMAGE, plainIndex: plain.indexOf(key) },
        event: {
          source: healer ?? '?',
          target: drain.victim,
          key,
          value: VAMPIRIC_DAMAGE,
          drain: { heal: healer === null ? 0 : VAMPIRIC_HEAL },
        },
      };
    }
    const dmg = parseDmgLine(line);
    if (!dmg) return { dmg: null, event: parseDefenceEvent(line) };
    return {
      dmg,
      event: {
        source: dmgSource(plain, dmg.plainIndex),
        target: dmgTarget(plain.slice(dmg.plainIndex + dmg.key.length)),
        key: dmg.key,
        value: dmg.value,
      },
    };
  }
}

/** The vampiric section of a round or fight summary. Empty without a drain. */
export function buildDrainLines(events: DmgEvent[]): string[] {
  const pairs = new Map<string, { source: string; target: string; count: number; damage: number; heal: number }>();
  for (const ev of events) {
    if (!ev.drain) continue;
    const id = `${ev.source}\u0000${ev.target}`;
    const pair = pairs.get(id) ?? { source: ev.source, target: ev.target, count: 0, damage: 0, heal: 0 };
    pairs.set(id, pair);
    pair.count++;
    pair.damage += ev.value;
    pair.heal += ev.drain.heal;
  }
  if (pairs.size === 0) return [];
  return [
    `  ${BLUE}Vampiric${R}`,
    ...[...pairs.values()].map((pair) => {
      const who = pair.source === '?' ? 'unknown wielder' : pair.source;
      const healed = pair.source === '?' ? 'healing not credited' : `healed ${fmt1(pair.heal)}`;
      return `    ${YELLOW}${who}${R} drains ${MAGENTA}${pair.target}${R}: ${pair.count}×  ${GRAY}·${R}  ${fmt1(pair.damage)} dmg  ${GRAY}·${R}  ${healed}`;
    }),
  ];
}

// ─── Event & aggregate types ──────────────────────────────────────────────────

export interface DmgEvent {
  source: string;
  target: string;
  key: string;
  value: number; // 0 = miss
  /** Set for an avoided attack (see parseDefenceEvent): not a hit and not a miss. */
  defence?: DefenceInfo;
  /** Set for a vampiric drain: damage, but neither a hit nor a miss. `heal` is what its wielder (the source) got back. */
  drain?: { heal: number };
}

export interface TargetAgg {
  damage: number;
  hits: number;
  misses: number;
}

export interface ActorAgg {
  damage: number;
  hits: number;
  misses: number;
  targets: Map<string, TargetAgg>;
}

function newAgg(): ActorAgg {
  return { damage: 0, hits: 0, misses: 0, targets: new Map() };
}

export function eventsToActorMap(events: DmgEvent[]): Map<string, ActorAgg> {
  const map = new Map<string, ActorAgg>();
  for (const ev of events) {
    if (ev.defence) continue; // an avoided attack is neither a hit nor a miss
    const src = ev.source || '?';
    let a = map.get(src);
    if (!a) { a = newAgg(); map.set(src, a); }
    let tgt = a.targets.get(ev.target);
    if (!tgt) { tgt = { damage: 0, hits: 0, misses: 0 }; a.targets.set(ev.target, tgt); }
    if (ev.drain) {
      a.damage   += ev.value;
      tgt.damage += ev.value;
    } else if (ev.value > 0) {
      a.damage   += ev.value;
      a.hits     += 1;
      tgt.damage += ev.value;
      tgt.hits   += 1;
    } else {
      a.misses  += 1;
      tgt.misses += 1;
    }
  }
  return map;
}

// ─── Defence statistics ────────────────────────────────────────────────────────

export interface DefenceRow {
  defender: string;
  /** Who was attacking; '?' when defences were seen but the attacker cannot be named. */
  attacker: string;
  /** Every defence, all kinds. */
  defended: number;
  byKind: Record<DefenceKind, number>;
  /** Pit guard defences made by the second forearm (already included in defended / byKind). */
  secondArm: number;
  /** Damage lines from this attacker that landed on this defender. */
  hitsTaken: number;
  /** Attacks from this attacker that missed outright (never reached a defence). */
  missesAgainst: number;
  /** Defences whose attacker the line did not name, attributed here because only one attacker fits. */
  inferred: number;
}

function emptyKindCounts(): Record<DefenceKind, number> {
  return { dodge: 0, parry: 0, 'shield block': 0, 'danger sense': 0, slip: 0, 'pit guard': 0 };
}

function newDefenceRow(defender: string, attacker: string): DefenceRow {
  return {
    defender, attacker, defended: 0, byKind: emptyKindCounts(), secondArm: 0,
    hitsTaken: 0, missesAgainst: 0, inferred: 0,
  };
}

/**
 * Defence tally per defender-versus-attacker pair from a mixed event list.
 *
 * Rate = defended ÷ (defended + hitsTaken): of the attacks that were not an outright miss, how many
 * did the defender turn aside. Misses are reported beside it, not in it, because a miss is the
 * attacker failing, not the defender succeeding.
 *
 * Why pairs: the game only shows a defence to the people in the fight, so a defence is visible only
 * when You are the defender or the attacker. Pooling every damage line aimed at a mob (weapon procs,
 * a steed's bites, other players) would swamp the denominator with attacks whose defences are never
 * shown; over the 2026-11/12 corpus that read a thread vendor's dodge rate as 2.7% instead of 5.2%.
 *
 * A defence line that names no attacker (danger sense) is attributed to the defender's only named
 * attacker, if there is exactly one (a duel); otherwise it is kept on a '?' row.
 * Rows are ordered by attacks faced, most first.
 */
export function computeDefenceStats(events: DmgEvent[]): DefenceRow[] {
  const rows = new Map<string, DefenceRow>();
  const rowFor = (defender: string, attacker: string): DefenceRow => {
    const key = `${defender.toLowerCase()}\u0000${attacker.toLowerCase()}`;
    let r = rows.get(key);
    if (!r) { r = newDefenceRow(defender, attacker); rows.set(key, r); }
    return r;
  };
  const record = (r: DefenceRow, d: DefenceInfo) => {
    r.defended++;
    r.byKind[d.kind]++;
    if (d.second) r.secondArm++;
  };
  const unnamed: { defender: string; info: DefenceInfo }[] = [];
  for (const ev of events) {
    if (ev.drain) continue; // a weapon effect, not an attack that could have been defended
    const defender = canonActor(ev.target);
    if (!defender || defender === '?') continue;
    const attacker = canonActor(ev.source || '?');
    if (ev.defence) {
      if (attacker === '?') unnamed.push({ defender, info: ev.defence });
      else record(rowFor(defender, attacker), ev.defence);
    } else if (attacker !== '?') {
      const r = rowFor(defender, attacker);
      if (ev.value > 0) r.hitsTaken++; else r.missesAgainst++;
    }
  }
  for (const u of unnamed) {
    const named = [...rows.values()].filter(r => r.defender.toLowerCase() === u.defender.toLowerCase() && r.attacker !== '?');
    if (named.length === 1) { record(named[0], u.info); named[0].inferred++; }
    else record(rowFor(u.defender, '?'), u.info);
  }
  const faced = (r: DefenceRow) => r.defended + r.hitsTaken + r.missesAgainst;
  return [...rows.values()].sort((a, b) =>
    faced(b) - faced(a) || a.defender.localeCompare(b.defender) || a.attacker.localeCompare(b.attacker));
}

/** A pair is worth reporting when the game would have shown its defences: You are in it, or one was seen. */
function visibleRow(r: DefenceRow): boolean {
  return r.defended > 0 || r.defender === 'You' || r.attacker === 'You';
}

function pct(n: number, d: number): string {
  return d > 0 ? `${(Math.round((n / d) * 1000) / 10).toFixed(1)}%` : '–';
}

function kindBreakdown(r: Pick<DefenceRow, 'byKind' | 'secondArm'>, denom: number, withPct: boolean): string {
  return DEFENCE_KINDS
    .filter(k => r.byKind[k] > 0)
    .map(k => {
      const extra = k === 'pit guard' && r.secondArm > 0 ? ` (${r.secondArm} 2nd arm)` : '';
      return `${k} ${r.byKind[k]}${withPct ? ` (${pct(r.byKind[k], denom)})` : ''}${extra}`;
    })
    .join(` ${GRAY}·${R} `);
}

/**
 * Defence section for a round or fight summary. Empty when the events hold no defence at all,
 * so summaries of logs without defences are unchanged.
 */
export function buildDefenceLines(events: DmgEvent[], detail: 'round' | 'fight'): string[] {
  if (!events.some(e => e.defence)) return [];
  const rows = computeDefenceStats(events).filter(visibleRow);
  const lines: string[] = [];
  lines.push(detail === 'fight'
    ? `  ${GRAY}Defences · rate = defended ÷ (defended + hit); misses shown apart${R}`
    : `  ${GRAY}Defences${R}`);
  const total = newDefenceRow('All', '*');
  for (const r of rows) {
    const denom = r.defended + r.hitsTaken;
    total.defended += r.defended; total.hitsTaken += r.hitsTaken; total.missesAgainst += r.missesAgainst;
    total.secondArm += r.secondArm;
    for (const k of DEFENCE_KINDS) total.byKind[k] += r.byKind[k];
    const kinds = kindBreakdown(r, denom, detail === 'fight');
    const who = r.attacker === '?' ? `${MAGENTA}${r.defender}${R} ${GRAY}vs unnamed attacker${R}`
      : `${MAGENTA}${r.defender}${R} ${GRAY}vs${R} ${r.attacker}`;
    lines.push(
      `    ${who}: ${r.defended}/${denom} defended ${GRAY}(${pct(r.defended, denom)})${R}` +
      `  ${GRAY}${r.hitsTaken} hit · ${r.missesAgainst} missed${R}` +
      (kinds ? `  ${kinds}` : ''),
    );
  }
  if (detail === 'fight' && rows.length > 1) {
    const denom = total.defended + total.hitsTaken;
    const kinds = kindBreakdown(total, denom, true);
    lines.push(
      `    ${YELLOW}All defenders${R}: ${total.defended}/${denom} defended ${GRAY}(${pct(total.defended, denom)})${R}` +
      `  ${GRAY}${total.hitsTaken} hit · ${total.missesAgainst} missed${R}` +
      (kinds ? `  ${kinds}` : ''),
    );
  }
  return lines;
}

// ─── Summary line builders ─────────────────────────────────────────────────────

interface TargetGroup {
  damage: number;
  hits: number;
  misses: number;
  /** damage verb → { count, value } */
  types: Map<string, { count: number; value: number }>;
}

interface SourceGroup {
  damage: number;
  hits: number;
  misses: number;
  targets: Map<string, TargetGroup>;
}

function typeString(types: Map<string, { count: number; value: number }>): string {
  return [...types.entries()]
    .sort((a, b) => b[1].value - a[1].value || b[1].count - a[1].count)
    .map(([verb, t]) => t.count > 1 ? `${verb}×${t.count}` : verb)
    .join(', ');
}

export function buildRoundSummaryLines(allEvents: DmgEvent[]): string[] {
  if (allEvents.length === 0) return [];
  const events = allEvents.filter(e => !e.defence);
  const defenceLines = buildDefenceLines(allEvents, 'round');

  // Aggregate: source → target → stats
  const bySource = new Map<string, SourceGroup>();
  for (const ev of events) {
    let src = bySource.get(ev.source);
    if (!src) {
      src = { damage: 0, hits: 0, misses: 0, targets: new Map() };
      bySource.set(ev.source, src);
    }
    let tgt = src.targets.get(ev.target);
    if (!tgt) {
      tgt = { damage: 0, hits: 0, misses: 0, types: new Map() };
      src.targets.set(ev.target, tgt);
    }
    if (ev.drain) {
      src.damage += ev.value;
      tgt.damage += ev.value;
    } else if (ev.value > 0) {
      src.damage += ev.value;  src.hits++;
      tgt.damage += ev.value;  tgt.hits++;
      const t = tgt.types.get(ev.key) ?? { count: 0, value: ev.value };
      t.count++;
      tgt.types.set(ev.key, t);
    } else {
      src.misses++;
      tgt.misses++;
    }
  }

  const roundTotal = events.reduce((s, e) => s + e.value, 0);
  const lines: string[] = [];
  lines.push(`${CYAN}─── Round ──────────────────────────────${R}`);

  for (const [srcName, src] of bySource) {
    // Source total line
    const srcRatio = `${GRAY}[${src.hits}h/${src.misses}m]${R}`;
    lines.push(
      `  ${YELLOW}${srcName}${R}: ${dmgColor(src.damage)}${fmt1(src.damage)}${R}  ${srcRatio}`
    );
    // Per-target breakdown (indented)
    for (const [tgtName, tgt] of src.targets) {
      const types = typeString(tgt.types);
      const tgtDmg = tgt.damage > 0 ? `${dmgColor(tgt.damage)}${fmt1(tgt.damage)}${R}` : `${GRAY}0${R}`;
      const tgtTypes = types ? `  ${GRAY}${types}${R}` : '';
      lines.push(
        `    ${GRAY}→${R} ${MAGENTA}${tgtName}${R}: ${tgtDmg}${tgtTypes}`
      );
    }
  }

  lines.push(...buildDrainLines(events), ...defenceLines);
  if (events.length > 0) lines.push(`  Round total: ${dmgColor(roundTotal)}${fmt1(roundTotal)}${R}`);
  lines.push(`${CYAN}───────────────────────────────────────${R}`);
  return lines;
}

export function buildFightSummaryLines(allEvents: DmgEvent[]): string[] {
  if (allEvents.length === 0) return [];
  const lines: string[] = [];
  const actorMap = eventsToActorMap(allEvents);
  const totalDmg    = [...actorMap.values()].reduce((s, a) => s + a.damage, 0);
  const totalHits   = [...actorMap.values()].reduce((s, a) => s + a.hits, 0);
  const totalMisses = [...actorMap.values()].reduce((s, a) => s + a.misses, 0);

  lines.push(`${BCYAN}══════════ FIGHT SUMMARY ══════════════${R}`);
  const sorted = [...actorMap.entries()].sort((a, b) => b[1].damage - a[1].damage);
  for (const [actor, agg] of sorted) {
    lines.push(
      `  ${YELLOW}${actor}${R}: ${dmgColor(agg.damage)}${fmt1(agg.damage)}${R} dmg` +
      `  ${GRAY}·${R}  ${agg.hits} hits  ${GRAY}·${R}  ${agg.misses} misses`
    );
    const tgtsSorted = [...agg.targets.entries()].sort((a, b) => b[1].damage - a[1].damage);
    for (const [tgt, t] of tgtsSorted) {
      lines.push(
        `    ${GRAY}→${R} ${MAGENTA}${tgt}${R}: ${dmgColor(t.damage)}${fmt1(t.damage)}${R}` +
        `  ${GRAY}[${t.hits}h/${t.misses}m]${R}`
      );
    }
  }
  lines.push(`  ${GRAY}─────────────────────────────────────${R}`);
  if (actorMap.size > 0) {
    lines.push(
      `  Total: ${dmgColor(totalDmg)}${fmt1(totalDmg)}${R} dmg` +
      `  ${GRAY}·${R}  ${totalHits} hits  ${GRAY}·${R}  ${totalMisses} misses`
    );
  }
  lines.push(...buildDrainLines(allEvents), ...buildDefenceLines(allEvents, 'fight'));
  lines.push(`${BCYAN}═══════════════════════════════════════${R}`);
  return lines;
}

// ─── ANSI → HTML conversion ───────────────────────────────────────────────────

// [normal, bold/bright] CSS color values for a dark-background terminal palette
const ANSI_FG_CSS: Record<number, [string, string]> = {
  30: ["#555555", "#555555"],
  31: ["#cc0000", "#ff5555"],
  32: ["#00aa00", "#55ff55"],
  33: ["#aa5500", "#ffff55"],
  34: ["#0000cc", "#5555ff"],
  35: ["#aa00aa", "#ff55ff"],
  36: ["#00aaaa", "#55ffff"],
  37: ["#aaaaaa", "#ffffff"],
};

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Converts ANSI SGR color codes in a line to HTML <span> elements with inline styles.
 * Handles: reset (0), bold (1), dim (2), fg (30-37), bright fg (90-97).
 * All text content is HTML-escaped.
 */
export function ansiToHtml(line: string): string {
  const esc = /\x1b\[([0-9;]*)m/g;
  let out = "";
  let last = 0;
  let spanOpen = false;

  let m: RegExpExecArray | null;
  while ((m = esc.exec(line))) {
    out += escHtml(line.slice(last, m.index));
    last = esc.lastIndex;
    const codes = m[1] ? m[1].split(";").map(Number) : [0];

    if (codes.includes(0) && spanOpen) { out += "</span>"; spanOpen = false; }

    const bold      = codes.includes(1);
    const dim       = codes.includes(2);
    const bright90  = codes.find(c => c >= 90 && c <= 97);
    const fg30      = codes.find(c => c >= 30 && c <= 37);

    let color: string | null = null;
    if (codes[0] === 38 && codes[1] === 2 && codes.length >= 5) {
      const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");
      color = `#${toHex(codes[2])}${toHex(codes[3])}${toHex(codes[4])}`;
    } else if (bright90 !== undefined) {
      color = ANSI_FG_CSS[bright90 - 60]?.[1] ?? null;
    } else if (fg30 !== undefined) {
      color = (dim && fg30 === 37) ? "#777777" : (ANSI_FG_CSS[fg30]?.[bold ? 1 : 0] ?? null);
    }

    if (color) {
      if (spanOpen) out += "</span>";
      out += `<span style="color:${color}">`;
      spanOpen = true;
    }
  }

  out += escHtml(line.slice(last));
  if (spanOpen) out += "</span>";
  return out;
}

/**
 * Wraps HTML lines in a dark-background <pre> block suitable for embedding or downloading.
 */
export function buildHtmlPage(htmlLines: string[]): string {
  const body = htmlLines.join("\n");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
body{background:#111;color:#ccc;margin:0;padding:8px}
pre{font-family:'Courier New',Courier,monospace;font-size:13px;line-height:1.4;white-space:pre-wrap;word-break:break-all}
</style></head><body><pre>${body}</pre></body></html>`;
}

/**
 * Annotates raw server data (may contain multiple \n-separated lines and ANSI codes).
 * Appends damage annotation after lines that contain a damage keyword, before the newline.
 */
export function annotateRawData(data: string): string {
  if (!data) return data;
  const out: string[] = [];
  const reader = new CombatReader();
  let pos = 0;
  while (pos < data.length) {
    const nl  = data.indexOf('\n', pos);
    const end = nl === -1 ? data.length : nl + 1;
    const line = data.slice(pos, end);
    // Strip trailing \r\n to determine content, then re-attach suffix
    const content = line.replace(/[\r\n]+$/, '');
    const suffix  = line.slice(content.length);
    const dmg = reader.read(content).dmg;
    if (dmg) {
      out.push(content + dmgAnnotation(dmg.value) + suffix);
    } else {
      out.push(line);
    }
    pos = end;
    if (nl === -1) break;
  }
  return out.join('');
}
