/**
 * Commands the game or the screen already rules out. The producer tells the model why once and shows nothing if it insists. A rule that
 * rests on the game's own lists (commands, exits) is applied on the Simulacrum only: the DSL adds commands of its own and what its exit
 * list leaves out is unverified. Messages quoted are merc-mud's (`interp.c`, `act_move.c`, `fight.c`).
 */
import type { World } from '../world/worlds.js';
import { isGameCommand } from './commands.js';
import { dropOpenExits, normalizeCommand } from './commandText.js';
import type { Route } from './router.js';
import type { Situation } from './situation.js';

const WALK = new Set(['n', 's', 'e', 'w', 'u', 'd', 'ne', 'nw', 'se', 'sw']);
/** Commands that only show something: typing one again right away shows the same. */
const INFORMATION = new Set(['look', 'l', 'exits', 'examine', 'exa', 'score', 'inventory', 'inv', 'i', 'affects', 'equipment', 'eq', 'consider', 'con', 'scan', 'read', 'list', 'worth', 'where']);
const LOOK = new Set(['look', 'l', 'lo', 'loo', 'exits']);
const LOOK_AT = new Set(['look', 'l', 'lo', 'loo', 'examine', 'exa', 'exam', 'exami', 'examin', 'read']);
/** Targets that are not things in a room. */
const NOT_THINGS = new Set(['exits', 'exit', 'room', 'area', 'here', 'around', 'surroundings']);
const SELF = new Set(['me', 'self']);
/** Verbs whose next word names a thing or creature: the game reads that one word (`interp.c` `one_argument`). */
const TAKES_NAME = new Set([...LOOK_AT, 'consider', 'con', 'cons', 'kill', 'k', 'hit', 'murder', 'get', 'take', 'open', 'close', 'wear', 'wield', 'eat', 'drink', 'follow', 'give']);
const ARTICLES = new Set(['the', 'a', 'an']);
/** `scan` names what is in the rooms around (`scan.c` `distance`); those cannot be reached from here. */
const ELSEWHERE = /, (nearby to the|not far|off in the distance) \w+\.$/i;
const AIMED = new Set(['consider', 'con', 'cons', 'kill', 'k', 'hit', 'murder', 'examine', 'exa', 'look', 'l']);
const ATTACK = new Set(['kill', 'k', 'hit', 'murder', 'murde']);
const RESTING = /feel too relaxed|Better stand up first/i;
const SLEEPING = /In your dreams, or what/i;
const EXHAUSTED = /^You are too exhausted/i;
/** How many of the newest lines still describe the character's state (a prompt may follow the message). */
const NEWEST = 2;

const isExitsLine = (line: string): boolean => /^\[?\s*(obvious )?exits\b/i.test(line);

/** Whether the screen or a hint names a thing by this word, or a word starting with it (the game matches a typed word as a prefix). */
function named(word: string, situation: Situation, route: Route): boolean {
  const texts = [...situation.lines.filter((line) => !isExitsLine(line)), ...(route.hints ?? [])];
  return texts.some((text) => text.toLowerCase().split(/[^a-z0-9'-]+/).some((candidate) => candidate.startsWith(word)));
}

export function whyItCannotWork(situation: Situation, command: string, route: Route, world: World | undefined): string | undefined {
  const said = normalizeCommand(command);
  const [verb = '', ...rest] = said.split(' ');
  const walking = rest.length === 0 && WALK.has(verb);
  const { room, vitals, inFight } = situation.game;
  const newest = situation.lines.slice(-NEWEST);

  if (world === 'sandbox') {
    if (!isGameCommand(said)) return `"${verb}" is not a command of this game`;
    if (room !== undefined && room.exits.length > 0) {
      if (dropOpenExits([said], room.exits).length === 0) return 'that exit is listed, so it is already open';
      if (walking && !room.exits.some((exit) => normalizeCommand(exit) === verb)) return `there is no open exit "${verb}" from here`;
    }
  }

  if (inFight) {
    if (ATTACK.has(verb)) return 'you are already fighting: attacking again does nothing';
    if (walking || verb === 'rest' || verb === 'sleep' || verb === 'sit') return 'you cannot walk or rest while fighting';
  }
  if (walking) {
    if (vitals !== undefined && vitals.move <= 0) return 'you have no movement points left: rest or sleep';
    if (newest.some((line) => EXHAUSTED.test(line))) return 'the game just said you are too exhausted to walk: rest or sleep';
    if (newest.some((line) => RESTING.test(line))) return 'you are resting or sitting: stand first';
    if (newest.some((line) => SLEEPING.test(line))) return 'you are asleep: wake first';
  }

  const target = rest.find((word) => word !== 'at' && word !== 'in');
  if (target !== undefined && TAKES_NAME.has(verb) && ARTICLES.has(target)) return `the game reads only one word there: name it without "${target}"`;
  if (target !== undefined && AIMED.has(verb) && !WALK.has(target)) {
    const naming = situation.lines.filter((line) => line.toLowerCase().split(/[^a-z0-9'-]+/).some((word) => word.startsWith(target)));
    if (naming.length > 0 && naming.every((line) => ELSEWHERE.test(line))) return `"${target}" is in another room: walk there first`;
  }

  if (LOOK.has(verb) && rest.length === 0 && room !== undefined && situation.lines.includes(room.name)) return 'the room has just been shown';
  if (LOOK_AT.has(verb) && rest.length > 0) {
    if (target !== undefined && !WALK.has(target) && !SELF.has(target)) {
      if (NOT_THINGS.has(target)) return `"${target}" is not a thing you can examine`;
      if (!named(target, situation, route)) return `nothing called "${target}" is named in the text`;
    }
  }

  const last = situation.sent?.at(-1);
  if (INFORMATION.has(verb) && last !== undefined && normalizeCommand(last) === said) return 'you just typed that: its answer is on the screen';
  return undefined;
}
