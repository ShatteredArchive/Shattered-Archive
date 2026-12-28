import { decideSale, estimateOffer, shopQuantity, type VaultCondition } from './saleDecision';

const LIST = [
  '[Lv Blues Silver Qty] Item',
  '[40     0  16665  2 ] a set of golden flatware',
  '[ 0     1   5550 -- ] a blue diamond',
  '[ 5     0    277 -- ] a skull & crossbones earring',
];
const COND: VaultCondition = { whenShopHolds: 3, whenOfferBelow: 0, baseGold: 150 };

describe('shopQuantity', () => {
  it('reads the Qty of the row that names the item', () => {
    expect(shopQuantity(LIST, 'flatware')).toBe(2);
    expect(shopQuantity(LIST, 'FLATWARE')).toBe(2);
  });
  it('reads a "--" row as none held', () => {
    expect(shopQuantity(LIST, 'blue diamond')).toBe(0);
  });
  it('reads a many-digit Qty', () => {
    expect(shopQuantity(['[40 0 16665 12 ] a set of golden flatware'], 'flatware')).toBe(12);
  });
  it('is null with no row for the item, an empty word, or lines that are not rows', () => {
    expect(shopQuantity(LIST, 'chalice')).toBeNull();
    expect(shopQuantity(LIST, '  ')).toBeNull();
    expect(
      shopQuantity(['You sell a set of golden flatware for 0 silver and 150 gold pieces.'], 'flatware'),
    ).toBeNull();
  });
});

describe('estimateOffer: a quarter less for each set the shop holds (the logged 150, 112, 84, 63)', () => {
  it.each([
    [0, 150],
    [1, 112],
    [2, 84],
    [3, 63],
  ])('with %i held the offer is about %i gold', (held, gold) => {
    expect(estimateOffer(150, held)).toBe(gold);
  });
  it('does not go up for a negative count', () => {
    expect(estimateOffer(150, -2)).toBe(150);
  });
});

describe('decideSale', () => {
  it('sells with no condition', () => {
    expect(decideSale(9, null)).toMatchObject({ action: 'sell', reason: 'no condition set' });
  });
  it('sells, and says the list could not be read, when the quantity is unknown', () => {
    expect(decideSale(null, COND)).toMatchObject({
      action: 'sell',
      held: null,
      reason: 'the shop list could not be read',
    });
  });
  it('keeps it once the shop holds the limit, and sells below it', () => {
    expect(decideSale(3, COND)).toMatchObject({ action: 'vault', held: 3, offer: 63, reason: 'the shop holds 3' });
    expect(decideSale(2, COND).action).toBe('sell');
  });
  it('keeps it when the estimated offer is under the value limit, not when it equals it', () => {
    const cond: VaultCondition = { whenShopHolds: 0, whenOfferBelow: 84, baseGold: 150 };
    expect(decideSale(3, cond)).toMatchObject({ action: 'vault', offer: 63 });
    expect(decideSale(2, cond).action).toBe('sell'); // 84 is not under 84
  });
  it('keeps it when either condition holds', () => {
    const cond: VaultCondition = { whenShopHolds: 5, whenOfferBelow: 100, baseGold: 150 };
    expect(decideSale(2, cond).action).toBe('vault'); // 84 < 100
    expect(decideSale(0, cond).action).toBe('sell');
  });
  it('ignores a condition set to 0', () => {
    expect(decideSale(50, { whenShopHolds: 0, whenOfferBelow: 0, baseGold: 150 }).action).toBe('sell');
  });
});
