// apps/game-client/src/features/worldmap/route/questLine.ts
//
// The lines that name where a quest item is: the quest master's "The <quest master> says 'Look in the general vicinity of <area> for <room>!'", and the
// same words with no speaker, which `pq info` prints. Pure. A speakerless line must start with the words and end with "!" (the end of wrapped speech has a
// quote after it). Only a speaker beginning "The " is taken: the quest masters are named that way ("The Royal Taskmaster of …", "The Bishop of …") and a
// player's name is one word, so another player saying the same words does not point the route anywhere.

export interface QuestPlace {
  area: string;
  room: string;
}

const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
const COLOUR_CODE = /\{[a-zA-Z]/g;
// a prompt such as "<20hp 30m 40mv>" can stand before the line when the game did not break after it
const SAID = /^(?:\s*<[^<>]*>)*\s*The [^'"]{1,80}? says '\s*Look in the general vicinity of (.+)!'\s*$/;
const OWN_QUEST = /^(?:\s*<[^<>]*>)*\s*Look in the general vicinity of (.+)!\s*$/;
const SPLIT = ' for ';

const PROMPT = /^(?:\s*<[^<>]*>)*\s*/;
const STOLEN = /^(?:\s*<[^<>]*>)*\s*The [^'"]{1,80}? says '\s*Vile thieves have stolen (.+) from the royal treasury!'\s*$/;
const PICKUP = /^(?:\s*<[^<>]*>)*\s*You get (.+)\.\s*$/;
const HAND_IN = /^You hand .+ to .+\.\s*$/;
// the five items seen in the 2026 logs; any other item is learned from the quest master's "Vile thieves have stolen ..." line
const KNOWN_ITEMS = [
  'a valuable painting',
  'the crown jewels',
  "the king's sceptre",
  'a bright green emerald',
  'a blue diamond shard',
];

const plainOf = (line: string): string => String(line).replace(ANSI, '').replace(COLOUR_CODE, '');

/** The quest item the quest master says was stolen (lower case, as said), or null when the line is not that. */
export function parseStolenItem(line: string): string | null {
  const item = STOLEN.exec(plainOf(line))?.[1];
  return item === undefined ? null : item.trim().toLowerCase();
}

/** "You get <item>." for the quest's item: the one the quest master named, or one of the known five. */
export function isQuestItemPickup(line: string, stolen: string | null): boolean {
  const got = PICKUP.exec(plainOf(line))?.[1]?.trim().toLowerCase();
  return got !== undefined && (got === stolen || KNOWN_ITEMS.includes(got));
}

/** The quest is finished: the item was handed over, or the quest master congratulates the player. */
export function isQuestHandIn(line: string): boolean {
  const plain = plainOf(line).replace(PROMPT, '');
  return HAND_IN.test(plain) || plain.includes('Congratulations on completing the quest!');
}

/**
 * Every way the line can be read as "<area> for <room>": either name may itself hold the word "for", and only the map knows which area exists.
 * Null when the line is neither the quest master naming a place nor the player's own quest status.
 */
export function parseQuestLine(line: string): QuestPlace[] | null {
  const plain = plainOf(line);
  const rest = (SAID.exec(plain) ?? OWN_QUEST.exec(plain))?.[1];
  if (rest === undefined) return null;
  const places: QuestPlace[] = [];
  for (let at = rest.indexOf(SPLIT); at >= 0; at = rest.indexOf(SPLIT, at + 1)) {
    const area = rest.slice(0, at).trim();
    const room = rest.slice(at + SPLIT.length).trim();
    if (area !== '' && room !== '') places.push({ area, room });
  }
  return places.length > 0 ? places : null;
}
