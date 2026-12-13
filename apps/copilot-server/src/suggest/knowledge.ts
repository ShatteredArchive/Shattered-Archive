/**
 * What a model is told about the game before it sees the situation: what to aim for, the commands and how a ROM MUD behaves. Commands and
 * rules are merc-mud's (`src/interp.c`, `act_move.c`, `act_info.c`, `act_obj.c`, `fight.c`); the DSL shares this core and adds its own.
 * No text from a bench scenario belongs here (bench.test.ts checks it).
 */
import type { Mode } from '@shatteredarchive/copilot-core';

const EXPLORE =
  'Learn this place and make progress. Deal with what needs you now (hunger, thirst, wounds, tiredness), then try what the room itself names, then move on through another exit.';
const FIGHT = 'Win this fight without dying: use a combat skill, or flee when your hit points are low.';

export const GOALS: Record<Mode, string> = { exploration: EXPLORE, questing: EXPLORE, leveling: EXPLORE, battle: FIGHT };

export const COMMANDS: readonly string[] = [
  'walk: n, e, s, w, u, d, ne, nw, se, sw (the direction alone is the whole command; there is no "move" or "go <direction>")',
  'look closer: look <thing>, examine <thing>, read <thing>, exits, scan',
  'doors and containers: open <door, direction or container>, close <it>, unlock <it> (with its key), pick <it>, enter <portal>',
  'items: get <item>, get all <corpse or container>, drop <item>, put <item> <container>, wear <item>, wield <weapon>, remove <item>, sacrifice <corpse>',
  'yourself: inventory, equipment, score, affects, eat <food>, drink <fountain or container>, rest, sleep, stand, wake, recall',
  'people: list, buy <item>, sell <item> (shops), heal (a healer), practice, train (teachers)',
  'fighting: consider <creature>, kill <creature>, kick, bash, trip, dirt, disarm, cast \'<spell>\' <target>, flee',
];

export const PRIMER: readonly string[] = [
  'A room is shown by itself when you walk into it, so "look" or "exits" right after shows nothing new.',
  'Look at or use only things that the text names. A room name, an exit list or a direction is not a thing to examine.',
  'Name a creature or thing by one word of its name, without "the" or "a": the game reads only that one word.',
  'What "scan" shows is in another room: walk there before dealing with it.',
  'Only the listed exits are open ways. A closed door is not listed: open it before walking through it.',
  'Sitting or resting you cannot walk: stand first. Asleep you can do almost nothing: wake first.',
  'Out of movement points, rest or sleep until they return. Badly hurt and not fighting, rest or sleep.',
  'Hungry or thirsty: eat or drink something you carry ("inventory" shows it) or drink from a fountain in the room.',
  'Before attacking a creature, "consider" it. If the answer says you would die, leave.',
  'While fighting you cannot walk or rest, and "kill" again does nothing: use a combat skill, or "flee".',
  'A dead creature leaves a corpse: "get all corpse" takes what it carried.',
  'Never repeat a command that the text shows has just failed: change what stops it first.',
];
