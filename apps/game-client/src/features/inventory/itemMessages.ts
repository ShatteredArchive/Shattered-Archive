// apps/game-client/src/features/inventory/itemMessages.ts
//
// The game's messages that change what is carried. A message is a whole line from the margin ending in a full stop, so a
// chat line quoting one, which starts with a speaker, is not read.
import { parseEqDeltaLine } from '../equipment/eq-delta-parse';

export type ItemEvent =
  /** `names`: the readings of the message's item, most likely first. */
  { kind: 'add' | 'remove'; names: string[]; count: number } | { kind: 'death' };

const DEATH = 'You have been KILLED!!';
const COINS = /^(?:(?:\d+|a|an|one) )?(?:silver|gold)(?: coins?)?(?: and \d+ gold coins?)?$/i;
// things "gives you" says that are not items: gestures, and help text
const NOT_AN_ITEM = /^(?:almost|any|less|more|that|until) |\b(?:bow|glance|grin|hug|kiss|look|nod|salute|smile|view|wink)$/i;
const ARTICLE_OR_NAME = '(?=(?:a|an|the|some) |[A-Z\'])';

/**
 * The X of "X in Y", split at the word that starts Y: a container or a recipient has an article or a capital. Null when
 * there is no such Y, so the sentence was not about an item.
 */
const beforeLast = (text: string, word: string): string | null => {
  const parts = text.split(new RegExp(` ${word} ${ARTICLE_OR_NAME}`));
  return parts.length > 1 ? parts.slice(0, -1).join(` ${word} `) : null;
};

/** "You get X from Y": item names can hold "from" too, so every reading is offered. */
function fromReadings(text: string): string[] {
  const likely = text.split(new RegExp(` from ${ARTICLE_OR_NAME}`))[0];
  const pieces = text.split(' from ');
  const readings = pieces.map((_, i) => pieces.slice(0, pieces.length - i).join(' from '));
  return [...new Set([likely, ...readings])];
}

function event(kind: 'add' | 'remove', readings: string[], count?: string): ItemEvent | null {
  let quantity = count ? Number(count) : 1;
  const names = readings.map((reading) => {
    const numbered = /^(\d+) (.+)$/.exec(reading);
    if (!numbered) return reading;
    quantity = Number(numbered[1]);
    return numbered[2];
  });
  return COINS.test(readings[0]) ? null : { kind, names, count: quantity };
}

function carried(body: string): ItemEvent | null {
  let match: RegExpExecArray | null;

  if ((match = /^You get (.+)\.$/.exec(body))) return event('add', fromReadings(match[1]));
  if ((match = /^You buy (?:(\d+) )?(.+) for \d+ silver\.$/.exec(body))) return event('add', [match[2]], match[1]);
  if ((match = /^You drop (.+)\.$/.exec(body))) return event('remove', [match[1]]);
  // "You give a monk 1 gold." is money, and names no item
  if ((match = /^You (give|put) (.+)\.$/.exec(body))) {
    const item = beforeLast(match[2], match[1] === 'give' ? 'to' : 'in');
    return item === null ? null : event('remove', [item]);
  }
  if ((match = /^You sell (.+) for \d+ silver(?: and \d+ gold pieces?)?\.$/.exec(body))) return event('remove', [match[1]]);
  if ((match = /^You (?:quaff|eat|recite) (.+)\.$/.exec(body))) return event('remove', [match[1]]);
  if ((match = /^Your (.+) (?:explodes into fragments|blazes bright and is gone)\.$/.exec(body))) {
    return event('remove', [match[1]]);
  }
  if ((match = /^[A-Z][^'"[\]:]*? gives you (.+)\.$/.exec(body))) {
    return NOT_AN_ITEM.test(match[1]) ? null : event('add', [match[1]]);
  }
  return null;
}

export function parseItemMessage(line: string): ItemEvent | null {
  const text = line.trimEnd();
  if (text === DEATH) return { kind: 'death' };
  if (/^\s/.test(text)) return null;

  // wearing takes an item off the carried list, stopping puts it back ("You put X on your shoulder." is wearing)
  const worn = parseEqDeltaLine(text);
  if (worn) {
    if (worn.kind === 'disarm') return null;
    return { kind: worn.kind === 'stop_using' ? 'add' : 'remove', names: [worn.item], count: 1 };
  }

  // "You get a box from a shelf (in inventory)." says where the container is
  return carried(text.replace(/ \((?:in [a-z]+)\)\.$/, '.'));
}
