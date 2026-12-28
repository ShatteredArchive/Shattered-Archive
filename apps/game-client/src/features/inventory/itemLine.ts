// apps/game-client/src/features/inventory/itemLine.ts
//
// An item as the game writes it: a line of the carried listing, and how one name matches another.

export type CarriedItem = {
  name: string;
  quantity: number;
  /** `(Glowing)` and the like, without the brackets. */
  flags: string[];
};

// "( 2) a Magic Mushroom", or five spaces (six for a name that starts with a space)
const LISTED = /^(?:\(\s*(\d+)\)\s+| {5,})(\S.*?)\s*$/;
const FLAG = /^\(([^)]*)\)\s*/;

/** Leading flags come off; brackets inside a name stay. */
export function splitFlags(text: string): { name: string; flags: string[] } {
  const flags: string[] = [];
  let name = text.trim();
  for (let match = FLAG.exec(name); match; match = FLAG.exec(name)) {
    flags.push(match[1]);
    name = name.slice(match[0].length);
  }
  return { name, flags };
}

/** Whether a line, whole or still arriving, is laid out as a listed item. */
export function looksListed(line: string): boolean {
  return /^(\(|\s)/.test(line);
}

export function parseItemLine(line: string): CarriedItem | null {
  const match = LISTED.exec(line);
  if (!match) return null;

  const { name, flags } = splitFlags(match[2]);
  return name ? { name, quantity: match[1] ? Number(match[1]) : 1, flags } : null;
}

export const itemKey = (name: string): string => splitFlags(name).name.toLowerCase().replace(/\s+/g, ' ');

const withoutArticle = (key: string): string => key.replace(/^(a|an|the|some) /, '');

/**
 * The listed item a message means, or -1. For more than one the game drops the article and adds an "s" to the whole
 * name ("2 potion of divine protections").
 */
export function findItem(items: CarriedItem[], name: string, count = 1): number {
  const wanted = itemKey(name);
  const exact = items.findIndex((item) => itemKey(item.name) === wanted);
  if (exact >= 0 || count < 2) return exact;

  const plural = withoutArticle(wanted);
  return items.findIndex((item) => {
    const listed = withoutArticle(itemKey(item.name));
    return plural === `${listed}s` || plural === listed;
  });
}

/** Adds to the entry of the same name, or appends one. */
export function mergeItem(items: CarriedItem[], added: CarriedItem): CarriedItem[] {
  const at = items.findIndex((item) => itemKey(item.name) === itemKey(added.name));
  if (at < 0) return [...items, added];

  return items.map((item, i) => (i === at ? { ...item, quantity: item.quantity + added.quantity } : item));
}
