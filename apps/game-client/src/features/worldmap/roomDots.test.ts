import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  floorLabel,
  floorName,
  polygonCenter,
  polygonDot,
  MAX_DOTS,
  MIN_DOT_CONFIDENCE,
} from './roomDots';

describe('polygonCenter', () => {
  it('averages the points of a polygon', () => {
    expect(polygonCenter('0,0 10,0 10,10 0,10')).toEqual({ x: 5, y: 5 });
    expect(polygonCenter(' 4,8 ')).toEqual({ x: 4, y: 8 });
  });

  it('is null for nothing usable, and skips a pair that is not two numbers', () => {
    expect(polygonCenter(null)).toBeNull();
    expect(polygonCenter(undefined)).toBeNull();
    expect(polygonCenter('')).toBeNull();
    expect(polygonCenter('a,b c,d')).toBeNull();
    expect(polygonCenter('1,2,3 6,8')).toEqual({ x: 6, y: 8 });
    expect(polygonCenter('1,Infinity 6,8')).toEqual({ x: 6, y: 8 });
  });
});

describe('polygonDot', () => {
  const tile = '0,0 100,0 100,100 0,100';

  it('draws the shared dot cases the phone app is held to as well', () => {
    const file = path.join(__dirname, '../../../../../services/shattered-maps-core/src/locate/cases.json');
    const { dots } = JSON.parse(readFileSync(file, 'utf8')) as {
      dots: { points: string; confidence: number; below: boolean; expect: Record<string, number> }[];
    };
    expect(dots.length).toBeGreaterThan(3);
    for (const dot of dots) {
      const drawn = polygonDot(dot.points, dot.confidence, dot.below) as unknown as Record<string, number>;
      for (const key of ['x', 'y', 'r', 'opacity']) expect(drawn[key]).toBeCloseTo(dot.expect[key], 2);
    }
  });

  it('is tighter and more solid the surer the position', () => {
    expect(polygonDot(tile, 1)).toEqual({ x: 50, y: 50, r: 12, opacity: 1 });
    const half = polygonDot(tile, 0.5)!;
    expect(half.r).toBeCloseTo(27);
    expect(half.opacity).toBeCloseTo(0.675);
    const least = polygonDot(tile, MIN_DOT_CONFIDENCE)!;
    expect(least.r).toBeCloseTo(41.4);
    expect(least.opacity).toBeCloseTo(0.363);
  });

  it('takes a position as sure unless told otherwise, and keeps a confidence outside 0 to 1 inside it', () => {
    expect(polygonDot(tile)).toEqual(polygonDot(tile, 7));
    expect(polygonDot(tile, -1)).toEqual(polygonDot(tile, 0));
  });

  it('moves below the middle of the tile when the middle is taken', () => {
    expect(polygonDot(tile, 1, true)).toEqual({ x: 50, y: 77.5, r: 12, opacity: 1 });
  });

  it('never shrinks to nothing on a tiny tile', () => {
    expect(polygonDot('0,0 3,0 3,3 0,3', 1)?.r).toBe(3);
  });

  it('has none for points that hold no usable point, and skips an unusable pair', () => {
    expect(polygonDot(null)).toBeNull();
    expect(polygonDot('')).toBeNull();
    expect(polygonDot('a,b c,d')).toBeNull();
    expect(polygonDot('x,y 0,0 100,0 100,100 0,100')).toEqual({ x: 50, y: 50, r: 12, opacity: 1 });
  });

  it('is limited in number', () => {
    expect(MAX_DOTS).toBe(200);
  });
});
describe('floor names', () => {
  it('label the ground G, floors above +n and floors below -n, and say them in words', () => {
    expect([floorLabel(0), floorLabel(3), floorLabel(-2)]).toEqual(['G', '+3', '-2']);
    expect([floorName(0), floorName(3), floorName(-2)]).toEqual(['Ground floor', 'Up 3', 'Down 2']);
  });
});
