// apps/game-client/src/features/questing/saleDecision.ts
//
// Sell the item to the shop, or keep it (in the vault): decided at the shop from what the shop holds. The shop pays less for each set it already
// holds (the 2026 logs: 150, 112, 84, 63 gold, a quarter less for each one more) and its `list` shows how many it holds in a Qty column
// ("[Lv Blues Silver Qty] Item", a row "[40 0 16665 2 ] a set of golden flatware"). The price offered is therefore an ESTIMATE from the quantity;
// the game's own offer is only known once the item is sold. Pure: lines and a condition in, a decision out.

/** What the shop's price does for each set it holds: three quarters of the one before. */
export const PRICE_FALL_PER_SET = 0.75;

/** The condition of a vault rule. Either one is enough; none: always sell. */
export interface VaultCondition {
  /** Keep it when the shop already holds at least this many (0 or absent: not checked). */
  whenShopHolds: number;
  /** Keep it when the estimated offer is below this many gold (0 or absent: not checked). */
  whenOfferBelow: number;
  /** What the shop pays for the first one, in gold, for the estimate. */
  baseGold: number;
}

/** The Qty of the row whose item text holds `item`, or 0 for a row with `--` (none held); null when no row names the item. */
export function shopQuantity(lines: readonly string[], item: string): number | null {
  const wanted = item.trim().toLowerCase();
  if (wanted === '') return null;
  for (const line of lines) {
    const m = /^\s*\[\s*\d+\s+\d+\s+\d+\s+(\d+|--)\s*\]\s*(.+?)\s*$/.exec(line);
    if (m && m[2].toLowerCase().includes(wanted)) return m[1] === '--' ? 0 : Number(m[1]);
  }
  return null;
}

/** The gold the shop is expected to offer when it holds `held` sets already. */
export function estimateOffer(baseGold: number, held: number): number {
  return Math.floor(baseGold * Math.pow(PRICE_FALL_PER_SET, Math.max(0, held)));
}

export type SaleDecision =
  | { action: 'sell'; held: number | null; reason: string }
  | { action: 'vault'; held: number; offer: number; reason: string };

/** Sell, or keep it in the vault. A list that cannot be read, or no condition, sells. */
export function decideSale(held: number | null, condition: VaultCondition | null): SaleDecision {
  if (condition === null) return { action: 'sell', held, reason: 'no condition set' };
  if (held === null) return { action: 'sell', held, reason: 'the shop list could not be read' };
  const offer = estimateOffer(condition.baseGold, held);
  if (condition.whenShopHolds > 0 && held >= condition.whenShopHolds)
    return { action: 'vault', held, offer, reason: `the shop holds ${held}` };
  if (condition.whenOfferBelow > 0 && offer < condition.whenOfferBelow)
    return { action: 'vault', held, offer, reason: `the offer would be about ${offer} gold` };
  return { action: 'sell', held, reason: `the shop holds ${held}, the offer would be about ${offer} gold` };
}
