import { buyCommand, gemBuyCount, planGemStop, putCommand, wholeNumber } from './gemStop';

describe('wholeNumber', () => {
  it.each([
    ['550', 1, 550],
    [' 12 ', 1, 12],
    ['7.9', 1, 7],
    ['0', 5, 0],
    ['', 5, 5],
    [undefined, 5, 5],
    [null, 5, 5],
    ['abc', 5, 5],
    ['-3', 5, 5],
    [42, 5, 42],
  ])('reads %p with fallback %p as %p', (text, fallback, expected) => {
    expect(wholeNumber(text, fallback)).toBe(expected);
  });
});

describe('gemBuyCount', () => {
  it.each([
    [0, 550, 10, 0],
    [549, 550, 10, 0],
    [550, 550, 10, 1],
    [1099, 550, 10, 1],
    [1100, 550, 10, 2],
    [99999, 550, 10, 10],
    [5000, 550, 0, 0],
    [5000, 0, 10, 0],
    [5000, -1, 10, 0],
    [NaN, 550, 10, 0],
    [5000, NaN, 10, 0],
    [5000, 550, Infinity, 0],
    [1700, 550, 2.9, 2],
  ])('gold %p at price %p with limit %p buys %p', (gold, price, max, expected) => {
    expect(gemBuyCount(gold, price, max)).toBe(expected);
  });
});

describe('planGemStop', () => {
  const base = { gold: 1000, threshold: 550, price: 550, maxPerVisit: 10, hasPath: true, sales: 0 };

  it('visits and buys when there is a way and the gold reaches the threshold', () => {
    expect(planGemStop(base)).toEqual({ visit: true, buy: 1 });
  });
  it('does not visit without a known way, whatever the gold or the sales', () => {
    expect(planGemStop({ ...base, hasPath: false, sales: 2 })).toEqual({ visit: false, buy: 0 });
  });
  it('visits only to sell when the gold is under the threshold', () => {
    expect(planGemStop({ ...base, gold: 100, sales: 1 })).toEqual({ visit: true, buy: 0 });
    expect(planGemStop({ ...base, gold: 100 })).toEqual({ visit: false, buy: 0 });
  });
  it('buys when the gold equals the threshold exactly, and not one gold under it', () => {
    expect(planGemStop({ ...base, gold: 550 })).toEqual({ visit: true, buy: 1 });
    expect(planGemStop({ ...base, gold: 549 })).toEqual({ visit: false, buy: 0 });
  });
  it('visits but buys nothing when the threshold is under the price and the gold pays for no blue', () => {
    expect(planGemStop({ ...base, gold: 300, threshold: 200 })).toEqual({ visit: true, buy: 0 });
  });
  it('buys and visits when rich and carrying a sale, capped by the per-visit maximum', () => {
    expect(planGemStop({ ...base, gold: 99999, sales: 1, maxPerVisit: 3 })).toEqual({ visit: true, buy: 3 });
  });
  it('a threshold of 0 always visits but buys nothing it cannot pay for', () => {
    expect(planGemStop({ ...base, gold: 0, threshold: 0 })).toEqual({ visit: true, buy: 0 });
  });
});

describe('the commands', () => {
  it('uses the plain buy for one and the counted buy for more', () => {
    expect(buyCommand(1)).toBe('buy blue');
    expect(buyCommand(4)).toBe('buy 4 blue');
  });
  it('puts one by name and several with all, quoting a pouch name of two words', () => {
    expect(putCommand(1, 'pouch')).toBe('put blue pouch');
    expect(putCommand(3, 'gem pouch')).toBe("put all.blue 'gem pouch'");
  });
});
