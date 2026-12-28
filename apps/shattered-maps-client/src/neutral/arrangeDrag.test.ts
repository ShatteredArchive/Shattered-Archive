import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { DRAG_SLOP, cellsMoved, nextFreeCell, originOf, readStep, roomsOfTarget, scaleOf, targetOf } from './arrangeDrag';

const html = (markup: string): Element => {
  const host = document.createElement('div');
  host.innerHTML = markup;
  return host.firstElementChild as Element;
};
const map = candidatesMap();

describe('readStep', () => {
  it('reads the two numbers of data-step, and nothing else', () => {
    expect(readStep(html('<svg data-step="100 84"></svg>'))).toEqual({ x: 100, y: 84 });
    expect(readStep(html('<svg data-step=" 16   16 "></svg>'))).toEqual({ x: 16, y: 16 });
    for (const bad of ['<svg></svg>', '<svg data-step="16"></svg>', '<svg data-step="a b"></svg>', '<svg data-step="0 5"></svg>', '<svg data-step="1 2 3"></svg>', '<svg data-step="-4 4"></svg>'])
      expect(readStep(html(bad))).toBeNull();
    expect(readStep(null)).toBeNull();
  });
});

describe('scaleOf', () => {
  const sized = (width: number): Element => {
    const svg = html('<svg viewBox="0 0 400 200"></svg>');
    svg.getBoundingClientRect = () => ({ width }) as DOMRect;
    return svg;
  };
  it('is the drawn width over the view box width', () => {
    expect(scaleOf(sized(200))).toBe(0.5);
    expect(scaleOf(sized(800))).toBe(2);
  });
  it('is 1 when either is unknown (no layout, no view box, a view box that is not four numbers or has no width)', () => {
    expect(scaleOf(sized(0))).toBe(1);
    expect(scaleOf(html('<svg></svg>'))).toBe(1);
    expect(scaleOf(html('<svg viewBox="0 0 400"></svg>'))).toBe(1);
    expect(scaleOf(html('<svg viewBox="0 0 0 0"></svg>'))).toBe(1);
    expect(scaleOf(null)).toBe(1);
  });
});

describe('cellsMoved', () => {
  it('turns pixels into the nearest whole cells, through the scale and the step of each axis', () => {
    expect(cellsMoved(48, 32, 1, { x: 16, y: 16 })).toEqual({ x: 3, y: 2 });
    expect(cellsMoved(100, 84, 1, { x: 100, y: 84 })).toEqual({ x: 1, y: 1 });
    expect(cellsMoved(50, 0, 0.5, { x: 100, y: 84 })).toEqual({ x: 1, y: 0 });
    expect(cellsMoved(7, 9, 1, { x: 16, y: 16 })).toEqual({ x: 0, y: 1 });
  });
  it('goes negative, and a small negative movement is 0, never -0', () => {
    expect(cellsMoved(-33, -17, 1, { x: 16, y: 16 })).toEqual({ x: -2, y: -1 });
    const none = cellsMoved(-3, -2, 1, { x: 16, y: 16 });
    expect(Object.is(none.x, -0)).toBe(false);
    expect(Object.is(none.y, -0)).toBe(false);
  });
  it('works in hundredths of a cell when asked to (free placement), and the default stays whole cells', () => {
    expect(cellsMoved(24, 8, 1, { x: 16, y: 16 }, 'free')).toEqual({ x: 1.5, y: 0.5 });
    expect(cellsMoved(5, 1, 1, { x: 16, y: 16 }, 'free')).toEqual({ x: 0.31, y: 0.06 });
    expect(cellsMoved(24, 8, 1, { x: 16, y: 16 })).toEqual({ x: 2, y: 1 });
    expect(cellsMoved(24, 8, 1, { x: 16, y: 16 }, 'snap')).toEqual({ x: 2, y: 1 });
    const none = cellsMoved(-0.04, -0.03, 1, { x: 16, y: 16 }, 'free');
    expect(Object.is(none.x, -0)).toBe(false);
    expect(Object.is(none.y, -0)).toBe(false);
  });
  it('rounds where the thing would stand, so a thing between cells dropped with the snap way lands on the cell the outline shows', () => {
    // at 1.5 and 0.5: 24 px right and 8 px down (16 px a cell) reach the point 3, 1: a whole cell
    expect(cellsMoved(24, 8, 1, { x: 16, y: 16 }, 'snap', { x: 1.5, y: 0.5 })).toEqual({ x: 1.5, y: 0.5 });
    // 20 px right (1.25 cells) reaches 2.75: the nearest whole cell is 3, a movement of 1.5
    expect(cellsMoved(20, 0, 1, { x: 16, y: 16 }, 'snap', { x: 1.5, y: 0 })).toEqual({ x: 1.5, y: 0 });
    // a thing on a whole cell is moved by whole cells, as it always was
    expect(cellsMoved(24, 8, 1, { x: 16, y: 16 }, 'snap', { x: 2, y: 3 })).toEqual({ x: 2, y: 1 });
    // free: the movement is the pointer's, to a hundredth, with no float noise from the sum
    expect(cellsMoved(5, 1, 1, { x: 16, y: 16 }, 'free', { x: 0.14, y: 0.7 })).toEqual({ x: 0.31, y: 0.06 });
    const none = cellsMoved(-1, -1, 1, { x: 16, y: 16 }, 'snap', { x: 0, y: 0 });
    expect(Object.is(none.x, -0)).toBe(false);
  });
  it('has a slope of a few pixels', () => {
    expect(DRAG_SLOP).toBeGreaterThan(0);
    expect(DRAG_SLOP).toBeLessThan(10);
  });
});

describe('targetOf: what a press on a drawn element moves at each level', () => {
  const inside = (attr: string, id: string): Element => html(`<g ${attr}="${id}"><rect id="inner"></rect></g>`).querySelector('rect') as Element;
  it('a continent in the world picture, an area in the continent picture', () => {
    expect(targetOf(map, { level: 'world', id: 'world' }, inside('data-continent', 'c-green'))).toEqual({ level: 'continent', id: 'c-green' });
    expect(targetOf(map, { level: 'continent', id: 'c-green' }, inside('data-area', 'a-farm'))).toEqual({ level: 'area', id: 'a-farm' });
  });
  it('the subzone of the room, in an area picture; the room, in a subzone picture', () => {
    expect(targetOf(map, { level: 'area', id: 'a-farm' }, inside('data-room', 'r-barn'))).toEqual({ level: 'subzone', id: 's-fields' });
    expect(targetOf(map, { level: 'area', id: 'a-farm' }, inside('data-room', 'r-cellar'))).toEqual({ level: 'subzone', id: 's-cellar' });
    expect(targetOf(map, { level: 'subzone', id: 's-fields' }, inside('data-room', 'r-barn'))).toEqual({ level: 'room', id: 'r-barn' });
  });
  it('at an area, a room is the thing moved when the grain is room (whatever subzone it is in), and its subzone when it is zone (the default)', () => {
    const area = { level: 'area' as const, id: 'a-farm' };
    expect(targetOf(map, area, inside('data-room', 'r-barn'), 'room')).toEqual({ level: 'room', id: 'r-barn' });
    expect(targetOf(map, area, inside('data-room', 'r-cellar'), 'room')).toEqual({ level: 'room', id: 'r-cellar' });
    expect(targetOf(map, area, inside('data-room', 'r-barn'), 'zone')).toEqual({ level: 'subzone', id: 's-fields' });
    expect(targetOf(map, area, inside('data-room', 'r-barn'))).toEqual({ level: 'subzone', id: 's-fields' });
  });
  it('the grain changes nothing at the other levels', () => {
    expect(targetOf(map, { level: 'world', id: 'world' }, inside('data-continent', 'c-green'), 'room')).toEqual({ level: 'continent', id: 'c-green' });
    expect(targetOf(map, { level: 'continent', id: 'c-green' }, inside('data-area', 'a-farm'), 'room')).toEqual({ level: 'area', id: 'a-farm' });
    expect(targetOf(map, { level: 'subzone', id: 's-fields' }, inside('data-room', 'r-barn'), 'zone')).toEqual({ level: 'room', id: 'r-barn' });
    expect(targetOf(map, { level: 'area', id: 'a-farm' }, html('<svg><rect></rect></svg>').querySelector('rect') as Element, 'room')).toBeNull();
  });
  it('nothing for ground, for the wrong kind of element at a level, for a room the map lacks or has merged away, and at the room view', () => {
    const ground = html('<svg><rect></rect></svg>').querySelector('rect') as Element;
    expect(targetOf(map, { level: 'world', id: 'world' }, ground)).toBeNull();
    expect(targetOf(map, { level: 'continent', id: 'c-green' }, ground)).toBeNull();
    expect(targetOf(map, { level: 'subzone', id: 's-fields' }, ground)).toBeNull();
    expect(targetOf(map, { level: 'world', id: 'world' }, inside('data-area', 'a-farm'))).toBeNull();
    expect(targetOf(map, { level: 'area', id: 'a-farm' }, inside('data-room', 'r-nowhere'))).toBeNull();
    expect(targetOf(map, { level: 'area', id: 'a-farm' }, inside('data-room', 'r-old'))).toBeNull();
    expect(targetOf(map, { level: 'room', id: 'r-gate' }, inside('data-room', 'r-gate'))).toBeNull();
  });
});

describe('originOf: where a thing is now', () => {
  it('a placed continent or area is at its box corner, an unplaced one has no origin', () => {
    expect(originOf(map, { level: 'area', id: 'a-farm' })).toEqual({ x: 0, y: 0 });
    expect(originOf(map, { level: 'area', id: 'a-harbor' })).toBeNull();
    expect(originOf(map, { level: 'continent', id: 'c-green' })).toBeNull();
    const placed: MapFile = JSON.parse(JSON.stringify(map));
    placed.continents[0].placement = { x: 4, y: -2 };
    expect(originOf(placed, { level: 'continent', id: 'c-green' })).toEqual({ x: 4, y: -2 });
    expect(originOf(map, { level: 'continent', id: 'c-nope' })).toBeNull();
    expect(originOf(map, { level: 'area', id: 'a-nope' })).toBeNull();
  });
  it('a subzone is at the top-left corner of its live placed rooms (a merged-away room does not count); a room is at its cell', () => {
    expect(originOf(map, { level: 'subzone', id: 's-fields' })).toEqual({ x: 0, y: 0 });
    const shifted: MapFile = JSON.parse(JSON.stringify(map));
    const fields = shifted.continents[0].areas[0].subzones[0];
    fields.rooms.forEach((r) => {
      if (r.coords && r.aliasOf === undefined) r.coords = { ...r.coords, x: r.coords.x + 5, y: r.coords.y + 7 };
    });
    expect(originOf(shifted, { level: 'subzone', id: 's-fields' })).toEqual({ x: 5, y: 7 });
    expect(originOf(map, { level: 'room', id: 'r-well' })).toEqual({ x: 1, y: 1 });
  });
  it('nothing for a subzone with no placed room, a room with no position, a merged-away room, or an id the map lacks', () => {
    const bare: MapFile = JSON.parse(JSON.stringify(map));
    for (const room of bare.continents[0].areas[0].subzones[1].rooms) delete room.coords;
    expect(originOf(bare, { level: 'subzone', id: 's-cellar' })).toBeNull();
    expect(originOf(bare, { level: 'room', id: 'r-cellar' })).toBeNull();
    expect(originOf(map, { level: 'room', id: 'r-old' })).toBeNull();
    expect(originOf(map, { level: 'subzone', id: 's-nope' })).toBeNull();
  });
});

describe('roomsOfTarget', () => {
  it('a room is itself, a subzone is its live rooms, anything else carries no rooms', () => {
    expect(roomsOfTarget(map, { level: 'room', id: 'r-gate' })).toEqual(['r-gate']);
    expect(roomsOfTarget(map, { level: 'subzone', id: 's-fields' })).toEqual(['r-gate', 'r-barn', 'r-well']);
    expect(roomsOfTarget(map, { level: 'subzone', id: 's-nope' })).toEqual([]);
    expect(roomsOfTarget(map, { level: 'area', id: 'a-farm' })).toEqual([]);
  });
});

describe('nextFreeCell', () => {
  it('is the origin when nothing is placed, and one gap to the right of the placed boxes on their top row otherwise', () => {
    expect(nextFreeCell([])).toEqual({ x: 0, y: 0 });
    expect(nextFreeCell([{ x: 1, y: 3, w: 4 }, { x: 10, y: 2 }])).toEqual({ x: 12, y: 2 });
    expect(nextFreeCell([{ x: -5, y: 0, w: 2 }])).toEqual({ x: -2, y: 0 });
  });
});
