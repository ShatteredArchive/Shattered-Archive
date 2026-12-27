// apps/game-client/src/features/questing/travelBuffs.ts
//
// The spells a quest walk wants on, as the commands the player types (a locked door or an aggressive mob on the way stops a walk that lacks
// fly, pass door or invisibility). Those three are known: the lines below say when each is on or off, so a later walk casts only what wore off.
// Any other command in the list is cast once before the walks of a quest and taken as on, since nothing says when it wears off. The lines below were read from the game-server logs of 2026-12-18 to 12-25, from casts sent one after another:
//   fly            "Your feet rise off the ground."       worn off: "You float gently to the ground." / "You slowly float to the ground."
//   pass door      "You turn translucent."                worn off: "You feel solid again."
//   invisibility   "You fade out of existence."           worn off: "You are no longer invisible."
// A failed cast says "You lost your concentration."; a spell that is already on says nothing at all (none of the lines a refused cast would
// print, such as "You already ...", was seen in the week), so a cast with no answer is taken as already on.
// Pure: no host, no timers.

import { splitList } from './listText';

export interface TravelBuff {
  /** The spell's name for a known one (fly, pass door, invisibility), else its command in lower case. */
  id: string;
  /** What is sent: the command as the player listed it. */
  command: string;
  /** The game's lines for a known spell; null for a command nothing is known about. */
  on: RegExp | null;
  off: RegExp | null;
}

type KnownBuff = TravelBuff & { id: 'fly' | 'pass door' | 'invisibility'; on: RegExp; off: RegExp };

export const TRAVEL_BUFFS: readonly KnownBuff[] = [
  {
    id: 'fly',
    command: 'c fly',
    on: /^Your feet rise off the ground\.$/,
    off: /^You (?:slowly |gently )?float (?:gently )?to the ground\.$/,
  },
  { id: 'pass door', command: 'c pass', on: /^You turn translucent\.$/, off: /^You feel solid again\.$/ },
  {
    id: 'invisibility',
    command: 'c invis self',
    on: /^You fade out of existence\.$/,
    off: /^You are no longer invisible\.$/,
  },
];

/** The spell a command or name stands for once the verb, the quotes and the spacing are gone: "cast 'pass door'", "c pass" and "pass door" are one. */
function spellOf(entry: string): string {
  return entry
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:cast|c) /, '');
}

const ALIASES: Readonly<Record<string, KnownBuff['id']>> = {
  fly: 'fly',
  pass: 'pass door',
  'pass door': 'pass door',
  invis: 'invisibility',
  'invis self': 'invisibility',
  'invis me': 'invisibility',
  invisible: 'invisibility',
  invisibility: 'invisibility',
};

/** The commands a setting lists (commas, semicolons or lines; blanks dropped), as the player wrote them. */
export const splitCommands = splitList;

/** The spells a setting lists, in the player's order, each once: a known one with its lines, any other command as itself. */
export function enabledBuffs(setting: unknown): TravelBuff[] {
  const out: TravelBuff[] = [];
  for (const entry of splitCommands(setting)) {
    const spell = spellOf(entry);
    const known = TRAVEL_BUFFS.find((buff) => buff.id === ALIASES[spell]);
    const id = known ? known.id : spell;
    if (id === '' || out.some((buff) => buff.id === id)) continue;
    // a bare name from before the setting held commands ("fly") is sent as the built-in command; a command is sent as the player wrote it
    const sent = known && !/^(?:cast|c)\s/i.test(entry) ? known.command : entry;
    out.push(known ? { ...known, command: sent } : { id, command: entry, on: null, off: null });
  }
  return out;
}

/** The id a command stands for ('fly' for "cast 'fly'" and "c fly"), or null for an empty entry: two commands with one id are one spell. */
export function buffIdOf(entry: string): string | null {
  return enabledBuffs(entry)[0]?.id ?? null;
}

/** A line that says a known travel spell came on or wore off, or null. */
export function parseBuffLine(plain: string): { id: TravelBuff['id']; on: boolean } | null {
  for (const buff of TRAVEL_BUFFS) {
    if (buff.on.test(plain)) return { id: buff.id, on: true };
    if (buff.off.test(plain)) return { id: buff.id, on: false };
  }
  return null;
}

/** True for the spells whose lines are known; the others are cast again for each quest. */
export const isKnownBuff = (id: string): boolean => TRAVEL_BUFFS.some((buff) => buff.id === id);
