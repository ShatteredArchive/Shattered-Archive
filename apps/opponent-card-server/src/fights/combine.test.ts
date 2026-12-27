import { combineFights } from './combine.js';
import type { Fight } from './extract.js';

let next = 0;
const fight = (lo: number, hi: number | null, more: Partial<Fight> = {}): Fight => ({
  name: 'Vorn', lo, hi, absorbed: lo, bands: [], fingerprint: `f${next++}`, ...more,
});

it('has no card without a fight', () => {
  expect(combineFights([])).toBeNull();
});

it('takes the highest of each bound, so a quick copy or a part-seen fight changes neither', () => {
  const card = combineFights([fight(1600, 1900), fight(1800, 2100), fight(40, 60)]);
  expect(card).toEqual({
    name: 'Vorn', low: 1800, high: 2100, fights: 3, used: 3, flagged: [], fewFights: false,
    base: null, absorbed: { typical: 1800, most: 1800 },
  });
});

it('counts the same fight read twice once', () => {
  const one = fight(1000, 1200);
  expect(combineFights([one, { ...one }])).toMatchObject({ fights: 1, used: 1, fewFights: true });
});

it('sets aside a fight far above the rest, as healing makes', () => {
  const card = combineFights([fight(1700, 2000), fight(1800, 2100), fight(6000, 6500)]);
  expect(card).toMatchObject({ low: 1800, high: 2100, fights: 3, used: 2, flagged: [{ lo: 6000, hi: 6500, reason: 'low' }] });
});

it('sets aside a fight whose upper bound alone is far out', () => {
  const card = combineFights([fight(1700, 2000), fight(1800, 2100), fight(1900, 4000)]);
  expect(card).toMatchObject({ low: 1800, high: 2100, flagged: [{ lo: 1900, hi: 4000, reason: 'high' }] });
});

it('keeps two out-of-range fights that agree, as a real boost does', () => {
  const card = combineFights([fight(1700, 2000), fight(1750, 2050), fight(1800, 2100), fight(4000, 4400), fight(4300, 4700)]);
  expect(card).toMatchObject({ low: 4300, high: 4700, used: 5, flagged: [] });
});

it('never sets aside a fight within what players usually have, however far above the median', () => {
  expect(combineFights([fight(300, 400), fight(320, 420), fight(2400, 2900)])).toMatchObject({ low: 2400, high: 2900, flagged: [] });
});

it('judges nothing with fewer than three fights', () => {
  expect(combineFights([fight(1000, 1100), fight(9000, 9500)])).toMatchObject({ low: 9000, high: 9500, flagged: [], fewFights: true });
});

it('has no upper bound when no fight gives one', () => {
  expect(combineFights([fight(900, null), fight(1000, null), fight(1100, null)])).toMatchObject({ low: 1100, high: null });
});

it('gives no upper bound when a fight without one proves more life than every bounded fight', () => {
  expect(combineFights([fight(900, 1200), fight(1800, null)])).toMatchObject({ low: 1800, high: null });
});

it('keeps an upper bound equal to the lower one', () => {
  expect(combineFights([fight(900, 1800), fight(1800, null)])).toMatchObject({ low: 1800, high: 1800 });
});

it('takes the base life from the band readings, the less healed bands counting for more', () => {
  // two readings at 1800 from high bands (weight 4 each) outweigh three at 3000 from a low band (weight 1 each)
  const card = combineFights([
    fight(1000, null, { bands: [[1, 1800], [5, 3000]] }),
    fight(1100, null, { bands: [[2, 1800], [5, 3000], [5, 3000]] }),
  ]);
  expect(card!.base).toEqual({ low: 1800, likely: 1800, high: 3000, readings: 5 });
});

it('gives what nine fights in ten absorbed and the most any did', () => {
  const fights = Array.from({ length: 10 }, (_, i) => fight(100, null, { absorbed: (i + 1) * 100 }));
  expect(combineFights(fights)!.absorbed).toEqual({ typical: 900, most: 1000 });
  expect(combineFights([fight(100, null, { absorbed: 700 })])!.absorbed).toEqual({ typical: 700, most: 700 });
});

it('makes a card from band readings alone, without bounds, for someone never seen defeated', () => {
  const seen = fight(0, null, { lo: null, absorbed: 900, bands: [[2, 1800]] });
  expect(combineFights([seen])).toMatchObject({
    low: null, high: null, fights: 0, used: 0, base: { likely: 1800 }, absorbed: { typical: null, most: 900 },
  });
});

it('takes what nine in ten absorbed from defeats only, and the most from every fight', () => {
  const card = combineFights([fight(100, 200, { absorbed: 300 }), fight(0, null, { lo: null, absorbed: 900, bands: [[2, 1800]] })]);
  expect(card).toMatchObject({ fights: 1, low: 100, high: 200, absorbed: { typical: 300, most: 900 } });
});

it('leaves out tiny readings as decoys only when enough larger ones exist, and says how many', () => {
  const seen = (...lives: number[]) => combineFights([fight(100, null, { bands: lives.map((life) => [4, life] as [number, number]) })])!.base;
  expect(seen(128, 267, 499, 2000, 2400, 2800)).toEqual({ low: 2000, likely: 2400, high: 2800, readings: 3, decoys: 3 });
  expect(seen(500, 2000, 2400)).toEqual({ low: 500, likely: 2000, high: 2400, readings: 3 });
  // two larger readings are not enough to call the small ones false, as for a low-level character
  expect(seen(300, 320, 340, 2000, 2400)).toMatchObject({ readings: 5, likely: 340 });
});
