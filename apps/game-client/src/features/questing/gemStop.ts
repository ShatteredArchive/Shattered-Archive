// apps/game-client/src/features/questing/gemStop.ts
//
// The stop at the gem merchant after a turn-in: whether to go, and how many blue gems to buy. The game sells in quantities
// ("You buy 10 ..." for `buy 10 <item>`) and refuses a purchase it cannot cover ("You can't afford to buy that many."), so the
// bot sends one `buy <n> blue` sized from the gold it last read, never a count the gold cannot pay for.

/** A setting typed as text: a whole number, or the fallback when it is empty or not a number. */
export function wholeNumber(text: unknown, fallback: number): number {
  const raw = String(text ?? '').trim();
  if (raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

/** How many blues the gold pays for, at most `max`; 0 when the price, the gold or the limit leave none. */
export function gemBuyCount(gold: number, price: number, max: number): number {
  if (!Number.isFinite(gold) || !Number.isFinite(price) || !Number.isFinite(max)) return 0;
  if (price <= 0 || max <= 0 || gold < price) return 0;
  return Math.min(Math.floor(gold / price), Math.floor(max));
}

export interface GemStopInput {
  /** The gold last read (0 when never read). */
  gold: number;
  /** The gold needed to make the stop for buying at all; 0 always stops (when the way is known). */
  threshold: number;
  price: number;
  maxPerVisit: number;
  /** A path to the gem merchant is known for this home. */
  hasPath: boolean;
  /** Something is carried to sell there (the after-pickup rules' sales). */
  sales: number;
}

export interface GemStopPlan {
  /** Walk to the merchant at all: a known way, and either gold to spend or something to sell. */
  visit: boolean;
  /** Blues to buy: 0 when the gold is under the threshold or cannot pay for one. */
  buy: number;
}

export function planGemStop(input: GemStopInput): GemStopPlan {
  const rich = input.gold >= input.threshold;
  const visit = input.hasPath && (rich || input.sales > 0);
  const buy = visit && rich ? gemBuyCount(input.gold, input.price, input.maxPerVisit) : 0;
  return { visit, buy };
}

/** The command that buys `count` blues: the plain command for one, the counted one for more. */
export function buyCommand(count: number): string {
  return count > 1 ? `buy ${count} blue` : 'buy blue';
}

/** What puts the bought blues in the pouch: one by name, all of them by `all.blue`. */
export function putCommand(count: number, pouch: string): string {
  const quoted = pouch.includes(' ') ? `'${pouch}'` : pouch;
  return `put ${count > 1 ? 'all.blue' : 'blue'} ${quoted}`;
}
