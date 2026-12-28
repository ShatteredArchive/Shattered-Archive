import { bandOf, readBands, type BandEvent } from './bands.js';

const hit = (damage: number): BandEvent => ({ damage });
const at = (band: number): BandEvent => ({ band });

it('reads the band of a condition line for that name only', () => {
  expect(bandOf('Vorn has quite a few wounds.', 'Vorn')).toBe(3);
  expect(bandOf('Vorn is in excellent condition.', 'Vorn')).toBe(0);
  expect(bandOf('Ilvane looks pretty hurt.', 'Vorn')).toBeNull();
  expect(bandOf("Vorn's shadow looks pretty hurt.", 'Vorn')).toBeNull();
  expect(bandOf('Vorn waves.', 'Vorn')).toBeNull();
});

it('scales the damage taken to get through a band up to the whole life', () => {
  expect(readBands([hit(200), at(1), hit(100), hit(80), at(2), hit(270), at(3), hit(500), at(4)], true)).toEqual([
    [1, 1800],
    [2, 1800],
    [3, 2000],
  ]);
});

it('does not measure the first band seen when the fight was not seen from full health', () => {
  expect(readBands([at(1), hit(100), at(2), hit(270), at(3)], false)).toEqual([[2, 1800]]);
});

it('leaves out a stretch in which the condition improved, and measures again after it', () => {
  expect(readBands([at(2), hit(100), at(3), hit(50), at(2), hit(400), at(3), hit(100), at(4)], false)).toEqual([[3, 400]]);
});

it('leaves out a skipped band and one that no damage was seen for', () => {
  expect(readBands([at(1), hit(100), at(2), hit(600), at(4), hit(100), at(5)], false)).toEqual([]);
  expect(readBands([at(3), hit(100), at(4), hit(100), at(5)], false)).toEqual([[4, 500]]);
  expect(readBands([at(1), at(2), at(3)], false)).toEqual([]);
});

it('keeps measuring across a condition reported twice', () => {
  expect(readBands([at(1), hit(50), at(2), hit(100), at(2), hit(170), at(3)], false)).toEqual([[2, 1800]]);
});

it('takes drains off a reading, and leaves out one they mostly undo', () => {
  const read = (drained: number) => readBands([at(1), hit(10), at(2), hit(300), { heal: drained }, at(3)], false);
  expect(read(30)).toEqual([[2, 1800]]);
  expect(read(150)).toEqual([[2, 1000]]);
  expect(read(155)).toEqual([]);
});
