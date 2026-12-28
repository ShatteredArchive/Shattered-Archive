import { parseMapLayout } from './mapLayout.js';
import { LIMITS } from './schema.js';
import { sampleMap } from './testing/fixtures.js';
import { validateMapFile } from './validate.js';
import { MIN_APART, POSITION_STEP, Places, isPosition, roundPosition, tooClose } from './positions.js';

/** One rule for a position everywhere a map or a layout file is read (E3, E13, E14). */

describe('rounding to hundredths', () => {
  it.each([
    [0.1 + 0.2, 0.3],
    [1.005, 1],
    [-3.456, -3.46],
    [7, 7],
    [0.004, 0],
  ])('rounds %p to %p', (input, expected) => {
    expect(roundPosition(input)).toBe(expected);
  });

  it('never gives negative zero', () => {
    expect(Object.is(roundPosition(-0.001), 0)).toBe(true);
    expect(Object.is(roundPosition(-0), 0)).toBe(true);
  });

  it('has a step of one hundredth and keeps things half a cell apart', () => {
    expect(POSITION_STEP).toBe(0.01);
    expect(MIN_APART).toBe(0.5);
  });
});

describe('what a position is', () => {
  it.each([0, 1, -1, 0.5, 0.25, 12.34, -99.99, 0.07, 1.15, LIMITS.maxCoord, -LIMITS.maxCoord])('accepts %p', (value) => {
    expect(isPosition(value)).toBe(true);
  });

  it.each([
    ['three decimals', 1.005],
    ['float noise', 0.1 + 0.2],
    ['a tiny number', 1e-7],
    ['not a number', NaN],
    ['infinity', Infinity],
    ['beyond the limit', LIMITS.maxCoord + 1],
    ['a string', '3'],
    ['null', null],
    ['undefined', undefined],
  ])('refuses %s', (_name, value) => {
    expect(isPosition(value)).toBe(false);
  });
});

describe('two things too close on one floor', () => {
  it('is true on the same spot and inside half a cell in both directions', () => {
    expect(tooClose({ x: 1, y: 1 }, { x: 1, y: 1 })).toBe(true);
    expect(tooClose({ x: 1, y: 1 }, { x: 1.49, y: 1.49 })).toBe(true);
    expect(tooClose({ x: 1.3, y: 2 }, { x: 1, y: 2.2 })).toBe(true);
  });

  it('is false at half a cell in either direction, and for whole-cell neighbours', () => {
    expect(tooClose({ x: 1, y: 1 }, { x: 1.5, y: 1 })).toBe(false);
    expect(tooClose({ x: 1, y: 1 }, { x: 1, y: 0.5 })).toBe(false);
    expect(tooClose({ x: 1, y: 1 }, { x: 2, y: 1 })).toBe(false);
  });

  it('is not fooled by float noise at the boundary', () => {
    expect(tooClose({ x: 0.1 + 0.2, y: 0 }, { x: 0.8, y: 0 })).toBe(false); // 0.5 apart once rounded
  });

  it('takes another distance when given one', () => {
    expect(tooClose({ x: 0, y: 0 }, { x: 0.9, y: 0.9 }, 1)).toBe(true);
    expect(tooClose({ x: 0, y: 0 }, { x: 1, y: 0.9 }, 1)).toBe(false);
  });
});

describe('the strict map reader and the layout file read a position the same way (E3)', () => {
  const mapWith = (x: unknown, w: unknown) => {
    const map = sampleMap();
    const first = map.continents[0].areas[0];
    first.subzones[0].rooms[0].coords = { x: x as number, y: 0, z: 0 };
    first.placement = { x: x as number, y: 0, w: w as number, h: 1 };
    return map;
  };
  const layoutWith = (x: unknown, w: unknown): string =>
    JSON.stringify({ format: 'shattered-map-layout', version: 1, world: 'dsl', continents: [], areas: [{ id: 'a', x, y: 0, w }], subzones: [], rooms: [{ id: 'r', x, y: 0 }] });

  it.each([0, 0.5, -12.34, 7, 1.15, LIMITS.maxCoord])('both accept %p', (value) => {
    expect(validateMapFile(mapWith(value, 2)).ok).toBe(true);
    expect(parseMapLayout(layoutWith(value, 2)).ok).toBe(true);
  });

  it.each([1.005, 1e-7, 0.1 + 0.2, LIMITS.maxCoord + 1, '1', null])('both refuse %p', (value) => {
    expect(validateMapFile(mapWith(value, 2)).ok).toBe(false);
    expect(parseMapLayout(layoutWith(value, 2)).ok).toBe(false);
  });

  it('both take a box size with decimals from one cell up, and refuse one below it', () => {
    expect(validateMapFile(mapWith(0, 1.25)).ok).toBe(true);
    expect(parseMapLayout(layoutWith(0, 1.25)).ok).toBe(true);
    expect(validateMapFile(mapWith(0, 0.5)).ok).toBe(false);
    expect(parseMapLayout(layoutWith(0, 0.5)).ok).toBe(false);
  });

  it('keep a floor whole', () => {
    const map = mapWith(0, 2);
    map.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 0, y: 0, z: 0.5 };
    expect(validateMapFile(map).ok).toBe(false);
  });
});

describe('places on a floor', () => {
  it('holds whole cells as keys and finds the cell a point rounds to', () => {
    const places = new Places();
    places.add(2, 3);
    expect(places.has(2, 3)).toBe(true);
    expect(places.has(2.4, 3.4)).toBe(true);
    expect(places.has(1.6, 2.6)).toBe(true);
    expect(places.has(2.5, 3)).toBe(false); // rounds to 3
    expect(places.has(3, 3)).toBe(false);
  });

  it('keeps floors apart', () => {
    const places = new Places();
    places.add(0, 0, 1);
    places.add(0.5, 0.5, 2);
    expect(places.has(0, 0)).toBe(false);
    expect(places.has(0, 0, 1)).toBe(true);
    expect(places.has(0.5, 0.5, 1)).toBe(false);
    expect(places.has(0.5, 0.5, 2)).toBe(true);
  });

  it('blocks a point inside half a cell of a room between cells, and not a point half a cell below it', () => {
    const places = new Places();
    places.add(1.25, 2.75);
    expect(places.has(1, 3)).toBe(true);
    expect(places.has(1.5, 3)).toBe(true);
    expect(places.has(1, 2)).toBe(false);
    expect(places.has(0.5, 3)).toBe(false);
    expect(places.has(1, 3, 1)).toBe(false);
  });

  it('finds a room half a cell from a whole one from a point between them, and not from the next cell on', () => {
    const places = new Places();
    places.add(0, 0);
    places.add(0.5, 0);
    expect(places.has(0, 0)).toBe(true);
    expect(places.has(0.5, 0)).toBe(true);
    expect(places.has(1, 0)).toBe(false);
    expect(places.has(-0.5, 0)).toBe(true); // -0.5 rounds to -0, whose key is 0,0
  });
});
