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
// the steps of an Elite quest, printed at the request, by `pq info` and after every `pq question`: the room first, then the area
const STEP = /^(?:\s*<[^<>]*>)*\s*(?:Question the [a-z][a-z' -]{0,30}? at|Look for the cache at) (.+)\.\s*$/;
const STEP_SPLIT = ' in ';
// the quest's header after it was given: "Elite Find - 200 to 300 QP ...", the difficulty and the type the game named
const KIND =
  /^(?:\s*<[^<>]*>)*\s*(Easy|Normal|Hard|Elite) (Find|Hunt|Investigate|Recover|Bounty|Exterminate|Rescue) - /;
// the action done: the item is on the ground
const UNCOVER = /^(?:\s*<[^<>]*>)*\s*You uncover (.+)! Pick it up with GET\.\s*$/;
// the quest's hint in the room text: a flavour sentence, then the command in bright yellow at the end of the line. Since 2026-12-24 the game prints the
// question hint twice, "PQ QUESTION tinker or PQ ASK tinker", each in its own yellow span: the first is the command to send, the "or PQ ASK" is only
// allowed after it, never taken as the hint itself (read from the Docker game-server logs: 38 of the 40 question hints of 12-24 and 12-25).
const HINT =
  /\u001b\[(?:[01];)?(?:33|93)m(pq (?:question|move|lift|search|dig|open|free)(?: [a-z][a-z' -]{0,30})?)\u001b\[0m(?: or \u001b\[(?:[01];)?(?:33|93)mpq ask(?: [a-z][a-z' -]{0,30})?\u001b\[0m)?\s*$/i;

const PROMPT = /^(?:\s*<[^<>]*>)*\s*/;
const STOLEN =
  /^(?:\s*<[^<>]*>)*\s*The [^'"]{1,80}? says '\s*Vile thieves have stolen (.+) from the royal treasury!'\s*$/;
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
export interface QuestKind {
  difficulty: string;
  type: string;
}

/** The difficulty and type of the quest the game just gave (lower case), or null. */
export function parseQuestKind(line: string): QuestKind | null {
  const found = KIND.exec(plainOf(line));
  return found === null ? null : { difficulty: found[1].toLowerCase(), type: found[2].toLowerCase() };
}

/** An Elite step line ("Question the <npc> at <room> in <area>." / "Look for the cache at ..."), as opposed to the Normal quest's "Look in the general vicinity" line. */
/**
 * The area a step line names ("Question the tinker at Second Floor in Jovar." gives "Jovar"), in lower case, or null. A room title may itself hold
 * " in ", so the area is what follows the last one.
 */
export function parseStepArea(line: string): string | null {
  const match = STEP.exec(plainOf(line));
  if (!match) return null;
  const at = match[1].lastIndexOf(STEP_SPLIT);
  const area = at < 0 ? '' : match[1].slice(at + STEP_SPLIT.length).trim();
  return area === '' ? null : area.toLowerCase();
}

export function isQuestStep(line: string): boolean {
  return STEP.test(plainOf(line));
}

/** "You uncover <item>! Pick it up with GET." The item's name, lower case, or null. */
export function parseUncovered(line: string): string | null {
  return UNCOVER.exec(plainOf(line))?.[1].trim().toLowerCase() ?? null;
}

export function parseQuestLine(line: string): QuestPlace[] | null {
  const plain = plainOf(line);
  const step = STEP.exec(plain)?.[1];
  if (step !== undefined) return stepPlaces(step);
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

/** Every way "<room> in <area>" can be read: either name may itself hold the word "in", and only the map knows which area exists. */
function stepPlaces(rest: string): QuestPlace[] | null {
  const places: QuestPlace[] = [];
  for (let at = rest.indexOf(STEP_SPLIT); at >= 0; at = rest.indexOf(STEP_SPLIT, at + 1)) {
    const room = rest.slice(0, at).trim();
    const area = rest.slice(at + STEP_SPLIT.length).trim();
    if (area !== '' && room !== '') places.push({ area, room });
  }
  return places.length > 0 ? places : null;
}

/**
 * The quest's hint at its spot ("One end of a broken plank sticks up. PQ lift plank", the command in bright yellow at the end of the line): the command to
 * type, in lower case, or null. The yellow span is what marks it, so the help text and a player quoting the words are not hints.
 */
export function parseQuestHint(line: string): string | null {
  return HINT.exec(String(line))?.[1]?.toLowerCase() ?? null;
}

/**
 * The quest master giving a quest: the place line (the SAID form) or the stolen-item speech, which every kind of find quest has (the Elite ones name no place
 * in a "vicinity" line, they send the player to question someone). The speakerless `pq info` form is the player asking, not a giving.
 */
export function isQuestGiven(line: string): boolean {
  const plain = plainOf(line);
  return SAID.test(plain) || STOLEN.test(plain);
}

const CLEARED = /^(?:\s*<[^<>]*>)*\s*Quest cleared\.\s*$/;

/** The player gave the quest up (`pq clear`): the game's answer, the same for any kind of quest. */
export function isQuestCleared(line: string): boolean {
  return CLEARED.test(plainOf(line));
}

/** Where the game says to return the quest: the area, and every way its room title can be read. */
export interface ReturnPlace {
  area: string;
  rooms: string[];
}

const RETURN = /^(?:\s*<[^<>]*>)*\s*Return to (The .+) \(([^()]+)\)\.\s*$/;
const IN = ' in ';

/**
 * `pq info`'s "Return to The <title> in <room> (<area>)." (the task master who gave the job). A room title may itself hold " in ", so every reading is
 * listed, shortest title first, and only the map knows which room exists. Null for any other line.
 */
export function parseReturnLine(line: string): ReturnPlace | null {
  const found = RETURN.exec(plainOf(line));
  if (found === null) return null;
  const rooms: string[] = [];
  for (let at = found[1].indexOf(IN); at >= 0; at = found[1].indexOf(IN, at + 1)) {
    const room = found[1].slice(at + IN.length).trim();
    if (room !== '') rooms.push(room);
  }
  return rooms.length > 0 ? { area: found[2].trim(), rooms } : null;
}

const RECALL_BOUND = /^(?:\s*<[^<>]*>)*\s*You will now recall to this room\.\s*$/;

/** The game's answer to a `bind` at a bind stone (the same line for a first bind and a rebind). Only the whole line counts, so a player quoting it does not. */
export function isRecallBound(line: string): boolean {
  return RECALL_BOUND.test(plainOf(line));
}

/** An unfinished line is not allowed to grow without end. */
const MAX_PARTIAL_CHARS = 4_000;

export interface ColourLines {
  /** The whole lines (colour codes kept) a chunk of the game's text completes; the unfinished end is kept for the next chunk. */
  push(chunk: string): string[];
  clear(): void;
}

/** The game's text cut into lines with its colour codes kept: a quest hint is told apart from help text and chat by its colour, which plain lines no longer have. */
export function createColourLines(): ColourLines {
  let partial = '';
  return {
    push(chunk) {
      const joined = partial + chunk;
      const lastBreak = joined.lastIndexOf('\n');
      partial = joined.slice(lastBreak + 1).slice(-MAX_PARTIAL_CHARS);
      return lastBreak < 0 ? [] : joined.slice(0, lastBreak).split('\n');
    },
    clear() {
      partial = '';
    },
  };
}

// ── what `pq info` and `pq time` answer about the cooldown and an active quest (read from the Docker game-server logs, 2026-12) ──
// "You aren't currently on a quest." then either "You may request a quest now." or "Next quest in 12 min 5 sec."; an active quest prints
// "Time remaining: 40 min 3 sec." (or "Time left for current quest: ..."), the item as "Recover <item>." or "You are on a quest to recover <item>!",
// its place as the speakerless "Look in the general vicinity of <area> for <room>!", and "You can clear this quest without a wait." /
// "Clearing now means a N-minute wait for another quest." The end of a wait is "You can now quest again."

const NOT_ON_QUEST = /^(?:\s*<[^<>]*>)*\s*You aren't currently on a quest\.\s*$/;
const MAY_REQUEST = /^(?:\s*<[^<>]*>)*\s*You may request a quest now\.\s*$/;
const NEXT_QUEST = /^(?:\s*<[^<>]*>)*\s*Next quest in (.+?)\.\s*$/;
const QUEST_AGAIN = /^(?:\s*<[^<>]*>)*\s*You can now quest again\.\s*$/;
const ACTIVE_TIME = /^(?:\s*<[^<>]*>)*\s*(?:Time remaining:|Time left for current quest:)/;
const CLEAR_HINT =
  /^(?:\s*<[^<>]*>)*\s*(?:You can clear this quest without a wait\.|Clearing now means a \d+-minute wait)/;
const RECOVER = /^(?:\s*<[^<>]*>)*\s*(?:Recover (.+?)\.|You are on a quest to recover (.+?)!)\s*$/;

/** "You aren't currently on a quest." */
export function isNotOnQuest(line: string): boolean {
  return NOT_ON_QUEST.test(plainOf(line));
}

/** "You may request a quest now.": no cooldown. */
export function isMayRequestQuest(line: string): boolean {
  return MAY_REQUEST.test(plainOf(line));
}

/** "You can now quest again.": the cooldown has ended. */
export function isQuestAgain(line: string): boolean {
  return QUEST_AGAIN.test(plainOf(line));
}

/** The wait before the next quest, in milliseconds, from "Next quest in 12 min 5 sec." (hours, minutes and seconds each optional); null for any other line. */
export function parseQuestCooldown(line: string): number | null {
  const body = NEXT_QUEST.exec(plainOf(line))?.[1];
  if (body === undefined) return null;
  const unit = { hour: 3_600_000, min: 60_000, sec: 1_000 } as const;
  let total = 0;
  let found = false;
  let rest = body.trim();
  while (rest.length > 0) {
    const m = /^(\d+)\s*(hour|min|sec)[a-z]*\s*/i.exec(rest);
    if (!m) return null; // a part this reads wrongly is not guessed at
    total += Number(m[1]) * unit[m[2].toLowerCase() as keyof typeof unit];
    found = true;
    rest = rest.slice(m[0].length);
  }
  return found ? total : null;
}

/** A line only an active quest prints: its time left, or the offer to clear it. */
export function isActiveQuestInfo(line: string): boolean {
  const plain = plainOf(line);
  return ACTIVE_TIME.test(plain) || CLEAR_HINT.test(plain);
}

/** The quest item from "Recover <item>." or "You are on a quest to recover <item>!" (lower case), or null. */
export function parseRecoverItem(line: string): string | null {
  const m = RECOVER.exec(plainOf(line));
  const item = m?.[1] ?? m?.[2];
  return item === undefined ? null : item.trim().toLowerCase();
}
