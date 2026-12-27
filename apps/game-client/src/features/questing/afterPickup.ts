// apps/game-client/src/features/questing/afterPickup.ts
//
// What to do after the quest item is in hand, before the walk back: a RULE per area. The mechanism is public; no rule is built in (the
// rule list starts empty and each player's own rules sit in their own settings). A rule may name a room to walk to by its title (the map
// finds it), commands to send there in one burst, and commands to run at the gem merchant after the turn-in (a sale).
// Example (the owner's, kept in their own settings, never shipped):
//   [{ "area": "Jovar", "room": "Kitchen", "commands": "open cab;get all cab;recall", "sell": "sell flat" }]
// Pure: the setting in, rules out.

export interface PickupRule {
  /** The quest's area as the game prints it, lower case ("jovar"). */
  area: string;
  /** The title of a room of that area to walk to first; none: the commands are sent where the item was picked up. */
  room: string | null;
  /** Sent together, in one burst (the game does not split ";" itself, so the engine sends each in the same tick). */
  commands: string[];
  /** Sent at the gem merchant after the turn-in, before the blues are bought. Only when the commands brought the item (see `item`). */
  sell: string[];
  /**
   * A word of the item the rule's commands collect ("flatware"): the sale is made only when the game says "You get ... <word> ... from ...". From the
   * rule's own `item`, else the vault's, else the word after `sell` in the first sale command. Null: the sale is always made.
   */
  item: string | null;
  /** Keep the item in the vault instead of selling it, when the shop holds enough or pays too little (saleDecision.ts); null: always sell. */
  vault: VaultRule | null;
}

export interface VaultRule {
  /** Sent in the vault room (`put flatware vault`). */
  commands: string[];
  /** The title of the vault's room, checked before the commands are sent; null: not checked (or set in the step rooms). */
  room: string | null;
  /** A word of the item's row in the shop's list, to read how many the shop holds ("flatware"). */
  item: string;
  /** What the shop pays for the first one, in gold: needed for whenOfferBelow. */
  baseGold: number;
  whenShopHolds: number;
  whenOfferBelow: number;
}

/** The word naming what a `sell` command sells: "sell flat" and "sell all.flatware" both give the item word. */
function itemOfSale(sell: readonly string[]): string | null {
  const m = /^sell\s+(?:\d+\.|all\.)?(\S+)/i.exec(sell[0] ?? '');
  const word = m?.[1] ?? '';
  return word === '' || /^all$/i.test(word) ? null : word;
}

/** The game's line for taking the item out of a container ("You get a set of golden flatware from a wooden china cabinet."). */
export function collectedLine(line: string, itemWord: string): boolean {
  const word = itemWord.trim().toLowerCase();
  if (word === '') return false;
  const m = /^You (?:get|take) (.+?) from /i.exec(line.trim());
  return m !== null && m[1].toLowerCase().includes(word);
}

export interface ParsedPickupRules {
  rules: PickupRule[];
  /** One line for each entry that was left out, for the player to read. */
  problems: string[];
}

const SEPARATOR = /[;\n]/;

const count = (value: unknown): number => {
  const n = typeof value === 'string' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};

/** The optional `vault` object of a rule; null with a line saying why when it cannot be used (the rule then always sells). */
function parseVault(value: unknown, at: string, problems: string[]): VaultRule | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    problems.push(`${at} has a vault that is not an object: the item is always sold.`);
    return null;
  }
  const v = value as Record<string, unknown>;
  const commands = commandList(v.commands);
  const item = typeof v.item === 'string' ? v.item.trim() : '';
  if (commands === null || commands.length === 0 || item === '') {
    problems.push(`${at} has a vault with no commands or no item word: the item is always sold.`);
    return null;
  }
  const whenShopHolds = count(v.whenShopHolds);
  const whenOfferBelow = count(v.whenOfferBelow);
  if (whenShopHolds === 0 && whenOfferBelow === 0) {
    problems.push(`${at} has a vault with no condition (whenShopHolds or whenOfferBelow): the item is always sold.`);
    return null;
  }
  const baseGold = count(v.baseGold);
  if (whenOfferBelow > 0 && baseGold === 0) {
    problems.push(
      `${at} has a vault with whenOfferBelow but no baseGold (what the shop pays for the first one): the item is always sold.`,
    );
    return null;
  }
  const room = typeof v.room === 'string' && v.room.trim() !== '' ? v.room.trim() : null;
  return { commands, room, item, baseGold, whenShopHolds, whenOfferBelow };
}

function commandList(value: unknown): string[] | null {
  if (value === undefined || value === null || value === '') return [];
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.split(SEPARATOR) : null;
  if (parts === null || parts.some((p) => typeof p !== 'string')) return null;
  return (parts as string[]).map((p) => p.trim()).filter(Boolean);
}

/** The setting is JSON text (a list of objects). A damaged value is no rules at all, and says so. */
export function parsePickupRules(setting: unknown): ParsedPickupRules {
  const text = String(setting ?? '').trim();
  if (text === '' || text === '[]') return { rules: [], problems: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { rules: [], problems: ['The after-pickup rules are not valid JSON, so none were used.'] };
  }
  if (!Array.isArray(raw))
    return { rules: [], problems: ['The after-pickup rules must be a list, so none were used.'] };

  const rules: PickupRule[] = [];
  const problems: string[] = [];
  raw.forEach((entry, index) => {
    const at = `Rule ${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      return void problems.push(`${at} is not an object: left out.`);
    const e = entry as Record<string, unknown>;
    const area = typeof e.area === 'string' ? e.area.trim().toLowerCase() : '';
    const room = typeof e.room === 'string' && e.room.trim() !== '' ? e.room.trim() : null;
    const commands = commandList(e.commands);
    const sell = commandList(e.sell);
    if (area === '') return void problems.push(`${at} has no area: left out.`);
    if (commands === null || sell === null)
      return void problems.push(`${at} has commands that are not text: left out.`);
    if (commands.length === 0 && sell.length === 0)
      return void problems.push(`${at} has no commands and nothing to sell: left out.`);
    const vault = parseVault(e.vault, at, problems);
    const named = typeof e.item === 'string' ? e.item.trim() : '';
    rules.push({ area, room, commands, sell, item: named !== '' ? named : (vault?.item ?? itemOfSale(sell)), vault });
  });
  return { rules, problems };
}

/** The first rule for the quest's area (any case), or null. */
export function pickupRuleFor(rules: readonly PickupRule[], area: string | null): PickupRule | null {
  if (area === null) return null;
  const wanted = area.trim().toLowerCase();
  return rules.find((rule) => rule.area === wanted) ?? null;
}
