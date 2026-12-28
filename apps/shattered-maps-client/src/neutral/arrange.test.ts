import { LIMITS, validateMapFile, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';
import {
  diffPositions,
  emptySnapshot,
  isEmptySnapshot,
  mergeSeed,
  moveTarget,
  restorePositions,
  roomIdsOf,
  seedOf,
  seedOfTarget,
  land,
  snap,
  type MoveOutcome,
} from './arrange';

const room = (id: string, x?: number, y?: number, z = 0, extra: Partial<Room> = {}): Room => ({
  id,
  title: `Room ${id}`,
  exits: {},
  sources: [],
  ...(x === undefined || y === undefined ? {} : { coords: { x, y, z } }),
  ...extra,
});

/**
 * c1 (no placement): town (placed 2,3 size 4x2): town-main t1 (0,0) t2 (1,0) t3 (0,1) t4 (0,1 floor -1) t5 (no position) t6 (merged away, at 9,9)
 *                                                   town-yard y1 (5,5)
 *                     forest (not placed): forest-main f1 (0,0)
 * c2 (placed 7,7): no areas
 */
function seed(): MapFile {
  return {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'One',
        areas: [
          {
            id: 'town',
            name: 'Town',
            placement: { x: 2, y: 3, w: 4, h: 2 },
            subzones: [
              {
                id: 'town-main',
                name: 'Main',
                kind: 'consistent',
                rooms: [room('t1', 0, 0), room('t2', 1, 0), room('t3', 0, 1), room('t4', 0, 1, -1), room('t5'), room('t6', 9, 9, 0, { aliasOf: 't1' })],
              },
              { id: 'town-yard', name: 'Yard', kind: 'consistent', rooms: [room('y1', 5, 5)] },
            ],
          },
          { id: 'forest', name: 'Forest', placement: null, subzones: [{ id: 'forest-main', name: 'Main', kind: 'consistent', rooms: [room('f1', 0, 0)] }] },
        ],
      },
      { id: 'c2', name: 'Two', placement: { x: 7, y: 7 }, areas: [] },
    ],
    links: [],
  };
}

const roomsOf = (map: MapFile): Room[] => map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const at = (map: MapFile, id: string) => roomsOf(map).find((r) => r.id === id)?.coords;
const moved = (outcome: MoveOutcome): MapFile => {
  if (!outcome.ok) throw new Error(outcome.reason);
  return outcome.map;
};
const refusal = (outcome: MoveOutcome): string => (outcome.ok ? '' : outcome.reason);

describe('snap', () => {
  it('lands on the nearest whole cell, halves going up', () => {
    expect([snap(2.4), snap(2.5), snap(-2.5), snap(-2.6), snap(3)]).toEqual([2, 3, -2, -3, 3]);
  });
});

describe('moveTarget: continents and areas', () => {
  it('puts a continent or an area on the cell, keeps the size it has and gives an unplaced one a first box', () => {
    const map = seed();
    expect(moved(moveTarget(map, { level: 'area', id: 'town' }, 10, 11)).continents[0].areas[0].placement).toEqual({ x: 10, y: 11, w: 4, h: 2 });
    expect(moved(moveTarget(map, { level: 'area', id: 'forest' }, 1, 2)).continents[0].areas[1].placement).toEqual({ x: 1, y: 2 });
    expect(moved(moveTarget(map, { level: 'continent', id: 'c2' }, -4, 5)).continents[1].placement).toEqual({ x: -4, y: 5 });
    expect(moved(moveTarget(map, { level: 'continent', id: 'c1' }, 0, 0)).continents[0].placement).toEqual({ x: 0, y: 0, w: 4, h: 2 });
  });

  it('gives a continent with no place yet a first box as large as the box its placed areas span, and leaves one that has a place its size', () => {
    const map = seed(); // c1 has no placement: its area town is placed at 2,3 size 4x2 and forest is not placed
    expect(moved(moveTarget(map, { level: 'continent', id: 'c1' }, 1, 1)).continents[0].placement).toEqual({ x: 1, y: 1, w: 4, h: 2 });
    expect(moved(moveTarget(map, { level: 'continent', id: 'c2' }, 9, 9)).continents[1].placement).toEqual({ x: 9, y: 9 }); // c2 has a place and no size
    const none = seed();
    none.continents[0].areas.forEach((a) => (a.placement = null));
    expect(moved(moveTarget(none, { level: 'continent', id: 'c1' }, 1, 1)).continents[0].placement).toEqual({ x: 1, y: 1 }); // nothing to span
    const spread = seed();
    spread.continents[0].areas[1].placement = { x: 10, y: 0 };
    expect(moved(moveTarget(spread, { level: 'continent', id: 'c1' }, 0, 0)).continents[0].placement).toEqual({ x: 0, y: 0, w: 9, h: 5 });
  });

  it('snaps a drop that is between cells, and does not change the map it is given', () => {
    const map = seed();
    const before = JSON.stringify(map);
    expect(moved(moveTarget(map, { level: 'area', id: 'town' }, 10.4, 11.6)).continents[0].areas[0].placement).toEqual({ x: 10, y: 12, w: 4, h: 2 });
    expect(JSON.stringify(map)).toBe(before);
  });

  it('refuses an id the map does not have', () => {
    expect(refusal(moveTarget(seed(), { level: 'area', id: 'nope' }, 1, 1))).toBe('There is no area nope in the map.');
    expect(refusal(moveTarget(seed(), { level: 'continent', id: 'nope' }, 1, 1))).toBe('There is no continent nope in the map.');
    expect(refusal(moveTarget(seed(), { level: 'room', id: 'nope' }, 1, 1))).toBe('There is no room nope in the map.');
    expect(refusal(moveTarget(seed(), { level: 'subzone', id: 'nope' }, 1, 1))).toBe('There is no subzone nope in the map.');
  });
});

describe('moveTarget: the edge of the grid (E5)', () => {
  it('accepts the last cell and refuses the next one, a fraction that rounds out, and a number that is not one', () => {
    const edge = LIMITS.maxCoord;
    expect(moved(moveTarget(seed(), { level: 'area', id: 'town' }, edge, -edge)).continents[0].areas[0].placement).toEqual({ x: edge, y: -edge, w: 4, h: 2 });
    for (const [x, y] of [[edge + 1, 0], [0, -edge - 1], [edge + 0.6, 0], [Number.NaN, 0], [0, Infinity]]) {
      expect(refusal(moveTarget(seed(), { level: 'area', id: 'town' }, x, y))).toBe('That is outside the grid the map can hold.');
    }
  });
});

describe('moveTarget: a room', () => {
  it('goes to the cell on its own floor and keeps its floor, giving an unplaced room a first position', () => {
    const map = seed();
    expect(at(moved(moveTarget(map, { level: 'room', id: 't1' }, 3, 4)), 't1')).toEqual({ x: 3, y: 4, z: 0 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 't4' }, 3, 4)), 't4')).toEqual({ x: 3, y: 4, z: -1 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 't5' }, 3, 4)), 't5')).toEqual({ x: 3, y: 4 });
  });

  it('refuses a cell another live room of the area has on that floor, but not another floor, another area, or a merged-away room', () => {
    const map = seed();
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 1, 0))).toBe('That cell is taken.');
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 5, 5))).toBe('That cell is taken.'); // a room of another subzone of the area
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 0, 1))).toBe('That cell is taken.'); // t3 is on the same floor
    expect(at(moved(moveTarget(map, { level: 'room', id: 't4' }, 0, 0)), 't4')).toEqual({ x: 0, y: 0, z: -1 }); // t1 is on floor 0
  });

  it('allows a cell another area has, and a cell only a merged-away room has, and the cell it already stands on', () => {
    const map = seed();
    expect(at(moved(moveTarget(map, { level: 'room', id: 'f1' }, 1, 0)), 'f1')).toEqual({ x: 1, y: 0, z: 0 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 't2' }, 9, 9)), 't2')).toEqual({ x: 9, y: 9, z: 0 });
    expect(moved(moveTarget(map, { level: 'room', id: 't1' }, 0, 0))).toEqual(map);
  });

  it('does not refuse a room that stays where it is even when the seed has two rooms there (E-overlap)', () => {
    const map = seed();
    map.continents[0].areas[0].subzones[1].rooms.push(room('y2', 0, 0)); // on top of t1, as the seed has in places
    expect(moved(moveTarget(map, { level: 'room', id: 't1' }, 0, 0))).toEqual(map);
    expect(refusal(moveTarget(map, { level: 'room', id: 'y1' }, 0, 0))).toBe('That cell is taken.');
  });

  it('does not find a merged-away room', () => {
    expect(refusal(moveTarget(seed(), { level: 'room', id: 't6' }, 1, 1))).toBe('There is no room t6 in the map.');
  });
});

describe('moveTarget: a subzone block', () => {
  it('moves every placed live room so that the top-left corner is on the cell, floors kept, rooms with no position left alone', () => {
    const out = moved(moveTarget(seed(), { level: 'subzone', id: 'town-main' }, 10, 20));
    expect(at(out, 't1')).toEqual({ x: 10, y: 20, z: 0 });
    expect(at(out, 't2')).toEqual({ x: 11, y: 20, z: 0 });
    expect(at(out, 't3')).toEqual({ x: 10, y: 21, z: 0 });
    expect(at(out, 't4')).toEqual({ x: 10, y: 21, z: -1 });
    expect(at(out, 't5')).toBeUndefined();
    expect(at(out, 't6')).toEqual({ x: 9, y: 9, z: 0 }); // merged away: not part of the block
    expect(at(out, 'y1')).toEqual({ x: 5, y: 5, z: 0 }); // another subzone
  });

  it('adds or removes nothing and leaves a valid map (E19)', () => {
    const map = seed();
    const out = moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 10, 20));
    expect(roomsOf(out).map((r) => r.id)).toEqual(roomsOf(map).map((r) => r.id));
    expect(out.links).toEqual(map.links);
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('moving it to where it is changes nothing', () => {
    const map = seed();
    expect(moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 0, 0))).toEqual(map);
  });

  it('refuses a block that would land on a room of another subzone of the area, and says so', () => {
    expect(refusal(moveTarget(seed(), { level: 'subzone', id: 'town-main' }, 5, 5))).toBe('Part of it would land on a taken cell.');
  });

  it('refuses a subzone with no placed room, and an unplaced-only one', () => {
    const map = seed();
    map.continents[0].areas[1].subzones[0].rooms = [room('f9')];
    expect(refusal(moveTarget(map, { level: 'subzone', id: 'forest-main' }, 0, 0))).toBe('This part has no placed rooms to move.');
  });

  it('may land on a cell inside its own old extent (a block does not collide with itself)', () => {
    const out = moved(moveTarget(seed(), { level: 'subzone', id: 'town-main' }, 1, 0));
    expect(at(out, 't1')).toEqual({ x: 1, y: 0, z: 0 });
    expect(at(out, 't2')).toEqual({ x: 2, y: 0, z: 0 });
  });
});

describe('positions: diff, restore, seed', () => {
  it('lists what a move changed as the values the map had, and putting them back gives the original map (E11)', () => {
    const map = seed();
    const after = moved(moveTarget(moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 10, 20)), { level: 'area', id: 'town' }, 0, 0));
    const changed = diffPositions(map, after);
    expect(Object.keys(changed.rooms).sort()).toEqual(['t1', 't2', 't3', 't4']);
    expect(changed.rooms.t1).toEqual({ x: 0, y: 0, z: 0 });
    expect(changed.areas).toEqual({ town: { x: 2, y: 3, w: 4, h: 2 } });
    expect(changed.continents).toEqual({});
    expect(restorePositions(after, changed)).toEqual(map);
  });

  it('says a thing that had nothing had nothing, and restores it to nothing', () => {
    const map = seed();
    const after = moved(moveTarget(moved(moveTarget(map, { level: 'room', id: 't5' }, 4, 4)), { level: 'continent', id: 'c1' }, 1, 1));
    const changed = diffPositions(map, after);
    expect(changed.rooms).toEqual({ t5: null });
    expect(changed.continents).toEqual({ c1: null });
    const back = restorePositions(after, changed);
    expect(at(back, 't5')).toBeUndefined();
    expect(back.continents[0].placement).toBeUndefined();
    expect(back.continents[0].placement === undefined && 'placement' in back.continents[0]).toBe(false);
  });

  it('is empty for equal maps and ignores things the other map does not have', () => {
    const map = seed();
    expect(isEmptySnapshot(diffPositions(map, map))).toBe(true);
    const smaller = seed();
    smaller.continents[0].areas.pop();
    smaller.continents.pop();
    expect(isEmptySnapshot(diffPositions(map, smaller))).toBe(true);
    expect(isEmptySnapshot(emptySnapshot())).toBe(true);
  });

  it('keeps the first value a thing had when two snapshots meet, and never replaces it', () => {
    const first = { continents: {}, areas: { town: { x: 1, y: 1 } }, rooms: { t1: { x: 0, y: 0, z: 0 } } };
    const later = { continents: { c2: null }, areas: { town: { x: 9, y: 9 } }, rooms: { t1: { x: 5, y: 5, z: 0 }, t2: null } };
    expect(mergeSeed(first, later)).toEqual({ continents: { c2: null }, areas: { town: { x: 1, y: 1 } }, rooms: { t1: { x: 0, y: 0, z: 0 }, t2: null } });
    expect(roomIdsOf(mergeSeed(first, later)).sort()).toEqual(['t1', 't2']);
  });

  it('finds the part of the seed that belongs to one thing, and for a subzone every room of it', () => {
    const map = seed();
    const snapshot = {
      continents: { c2: { x: 1, y: 1 } },
      areas: { town: { x: 2, y: 3 } },
      rooms: { t1: { x: 0, y: 0, z: 0 }, t2: { x: 1, y: 0, z: 0 }, y1: { x: 5, y: 5, z: 0 } },
    };
    expect(seedOfTarget(map, snapshot, { level: 'continent', id: 'c2' })).toEqual({ continents: { c2: { x: 1, y: 1 } }, areas: {}, rooms: {} });
    expect(seedOfTarget(map, snapshot, { level: 'area', id: 'town' }).areas).toEqual({ town: { x: 2, y: 3 } });
    expect(seedOfTarget(map, snapshot, { level: 'room', id: 'y1' }).rooms).toEqual({ y1: { x: 5, y: 5, z: 0 } });
    expect(Object.keys(seedOfTarget(map, snapshot, { level: 'subzone', id: 'town-main' }).rooms).sort()).toEqual(['t1', 't2']);
    expect(isEmptySnapshot(seedOfTarget(map, snapshot, { level: 'continent', id: 'c1' }))).toBe(true);
    expect(isEmptySnapshot(seedOfTarget(map, snapshot, { level: 'area', id: 'forest' }))).toBe(true);
    expect(isEmptySnapshot(seedOfTarget(map, snapshot, { level: 'room', id: 'f1' }))).toBe(true);
    expect(isEmptySnapshot(seedOfTarget(map, snapshot, { level: 'subzone', id: 'forest-main' }))).toBe(true);
  });

  it('rebuilds the seed map from the arranged map and the first values', () => {
    const map = seed();
    const arranged = moved(moveTarget(moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 10, 20)), { level: 'continent', id: 'c2' }, 0, 0));
    expect(seedOf(arranged, diffPositions(map, arranged))).toEqual(map);
  });
});

describe('land: where a drop settles in each mode (E13)', () => {
  it('snap is the nearest whole cell and free is the nearest hundredth, never -0', () => {
    expect([land(2.4, 'snap'), land(2.5, 'snap'), land(-0.2, 'snap')]).toEqual([2, 3, 0]);
    expect(Object.is(land(-0.2, 'snap'), -0)).toBe(false);
    expect([land(2.4, 'free'), land(1.005, 'free'), land(0.1 + 0.2, 'free'), land(-3.456, 'free')]).toEqual([2.4, 1, 0.3, -3.46]);
    expect(Object.is(land(-0.001, 'free'), -0)).toBe(false);
  });
});

describe('moveTarget in free mode: every level lands on hundredths and keeps its size, floor and the rest', () => {
  it('moves an area and a continent to a decimal corner and keeps their size, where snap rounds the same corner', () => {
    const area = moved(moveTarget(seed(), { level: 'area', id: 'town' }, 6.25, 4.5, 'free'));
    expect(area.continents[0].areas[0].placement).toEqual({ x: 6.25, y: 4.5, w: 4, h: 2 });
    expect(moved(moveTarget(seed(), { level: 'area', id: 'town' }, 6.25, 4.5)).continents[0].areas[0].placement).toEqual({ x: 6, y: 5, w: 4, h: 2 });
    const continent = moved(moveTarget(seed(), { level: 'continent', id: 'c2' }, -0.75, 1.1, 'free'));
    expect(continent.continents[1].placement).toEqual({ x: -0.75, y: 1.1 });
  });

  it('moves a room to a decimal position on its own floor, and gives an unplaced room its first position', () => {
    const map = seed();
    expect(at(moved(moveTarget(map, { level: 'room', id: 't1' }, 3.25, 4.5, 'free')), 't1')).toEqual({ x: 3.25, y: 4.5, z: 0 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 't4' }, 3.25, 4.5, 'free')), 't4')).toEqual({ x: 3.25, y: 4.5, z: -1 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 't5' }, 0.1 + 0.2, 7.005, 'free')), 't5')).toEqual({ x: 0.3, y: 7.01 });
  });

  it('moves a block so its top-left corner is on the decimal cell, every room keeping its offset to the others', () => {
    const out = moved(moveTarget(seed(), { level: 'subzone', id: 'town-main' }, 10.3, 20.7, 'free'));
    expect(at(out, 't1')).toEqual({ x: 10.3, y: 20.7, z: 0 });
    expect(at(out, 't2')).toEqual({ x: 11.3, y: 20.7, z: 0 });
    expect(at(out, 't3')).toEqual({ x: 10.3, y: 21.7, z: 0 });
    expect(at(out, 't4')).toEqual({ x: 10.3, y: 21.7, z: -1 });
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('moves a block with rooms between cells by an exact offset, with no float noise left in the positions', () => {
    const map = seed();
    map.continents[0].areas[0].subzones[0].rooms[1] = room('t2', 1.14, 0);
    const out = moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 0.14, 5, 'free'));
    expect(at(out, 't1')).toEqual({ x: 0.14, y: 5, z: 0 });
    expect(at(out, 't2')).toEqual({ x: 1.28, y: 5, z: 0 });
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('refuses a position outside the grid the map can hold, and one that rounds out of it (E5)', () => {
    const edge = LIMITS.maxCoord;
    expect(moved(moveTarget(seed(), { level: 'room', id: 't1' }, edge - 0.25, 0.5, 'free')).continents[0].areas[0].subzones[0].rooms[0].coords).toEqual({ x: edge - 0.25, y: 0.5, z: 0 });
    for (const [x, y] of [[edge + 0.01, 0], [0, -edge - 0.5], [Number.NaN, 0], [0, Infinity]]) {
      expect(refusal(moveTarget(seed(), { level: 'room', id: 't1' }, x, y, 'free'))).toBe('That is outside the grid the map can hold.');
    }
  });
});

describe('moveTarget keeps rooms half a cell apart on a floor (E5, E6)', () => {
  it('refuses a drop within half a cell of another room, in both axes, and allows exactly half a cell', () => {
    const map = seed(); // t2 is at (1, 0)
    const room1 = (x: number, y: number, mode: 'snap' | 'free' = 'free') => moveTarget(map, { level: 'room', id: 't1' }, x, y, mode);
    expect(refusal(room1(1.4, 0.4))).toBe('That is within half a cell of another room.');
    expect(refusal(room1(0.6, -0.49))).toBe('That is within half a cell of another room.');
    expect(refusal(room1(1, 0))).toBe('That cell is taken.');
    expect(at(moved(room1(1.5, 0)), 't1')).toEqual({ x: 1.5, y: 0, z: 0 });
    expect(at(moved(room1(0.5, 0)), 't1')).toEqual({ x: 0.5, y: 0, z: 0 });
    expect(at(moved(room1(1.4, 0.5)), 't1')).toEqual({ x: 1.4, y: 0.5, z: 0 });
  });

  it('compares the landed value: a drop at 1.495 lands at 1.5 and is allowed, one at 1.494 lands at 1.49 and is refused', () => {
    const map = seed();
    expect(at(moved(moveTarget(map, { level: 'room', id: 't1' }, 1.505, 0, 'free')), 't1')).toEqual({ x: 1.51, y: 0, z: 0 });
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 1.494, 0, 'free'))).toBe('That is within half a cell of another room.');
  });

  it('counts a room between cells when a whole-cell drop lands near it, and ignores another floor and another area', () => {
    const map = seed();
    map.continents[0].areas[0].subzones[1].rooms.push(room('y2', 7.25, 7.25));
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 7, 7))).toBe('That is within half a cell of another room.');
    expect(at(moved(moveTarget(map, { level: 'room', id: 't4' }, 7, 7)), 't4')).toEqual({ x: 7, y: 7, z: -1 });
    expect(at(moved(moveTarget(map, { level: 'room', id: 'f1' }, 7, 7)), 'f1')).toEqual({ x: 7, y: 7, z: 0 });
  });

  it('refuses the whole block when one of its rooms would land within half a cell of a room outside it, and moves nothing (E6)', () => {
    const map = seed(); // y1 at (5, 5); the block t1 (0,0) t2 (1,0) t3 (0,1) lands with its corner on the cell
    expect(refusal(moveTarget(map, { level: 'subzone', id: 'town-main' }, 4.6, 5.3, 'free'))).toBe('Part of it would land within half a cell of another room.');
    expect(refusal(moveTarget(map, { level: 'subzone', id: 'town-main' }, 5, 5, 'free'))).toBe('Part of it would land on a taken cell.');
    expect(at(moved(moveTarget(map, { level: 'subzone', id: 'town-main' }, 4, 5.5, 'free')), 't1')).toEqual({ x: 4, y: 5.5, z: 0 });
  });

  it('counts a room whose position has no floor as being on floor 0', () => {
    const map = seed();
    map.continents[0].areas[0].subzones[0].rooms[4].coords = { x: 3, y: 4 } as Room['coords']; // t5, placed with no z
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 3, 4))).toBe('That cell is taken.');
    expect(refusal(moveTarget(map, { level: 'room', id: 't1' }, 3.25, 4.25, 'free'))).toBe('That is within half a cell of another room.');
    expect(at(moved(moveTarget(map, { level: 'room', id: 't4' }, 3, 4)), 't4')).toEqual({ x: 3, y: 4, z: -1 });
  });

  it('still lets a room that stays where it is alone, even when the seed has rooms closer than half a cell', () => {
    const map = seed();
    map.continents[0].areas[0].subzones[1].rooms.push(room('y2', 0.2, 0.2));
    expect(moved(moveTarget(map, { level: 'room', id: 't1' }, 0, 0, 'free'))).toEqual(map);
  });
});

