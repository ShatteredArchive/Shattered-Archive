import fs from 'node:fs';
import path from 'node:path';

import {
  applyMapLayout,
  layoutFromMaps,
  makeMapLayoutText,
  parseMapLayout,
  type ApplyMapLayoutResult,
  type MapLayout,
} from './mapLayout.js';
import { roundPosition } from './positions.js';
import { cloneJson, LIMITS, type MapFile, type Room } from './schema.js';
import { area, link, room, subzone } from './testing/fixtures.js';
import { validateMapFile } from './validate.js';

const golden = fs.readFileSync(path.join(process.cwd(), 'src/map-layout.golden.json'), 'utf8');

/**
 * c1 (no placement) holds town (placed 0,0 size 2x1) and forest (not placed); c2 is empty.
 * town-main: t1 (0,0)  t2 (1,0)  t3 (0,1)  t4 (1,1)  t5 (0,1, floor -1)  t6 (no position)
 * forest-main: f1 (0,0)
 */
function seed(): MapFile {
  const at = (x: number, y: number, z = 0) => ({ coords: { x, y, z } });
  return {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'One',
        areas: [
          area(
            'town',
            [
              subzone('town-main', [
                room('t1', 'One', { ...at(0, 0), exits: { E: 'l1' } }),
                room('t2', 'Two', { ...at(1, 0), exits: { W: 'l2' } }),
                room('t3', 'Three', at(0, 1)),
                room('t4', 'Four', at(1, 1)),
                room('t5', 'Five', at(0, 1, -1)),
                room('t6', 'Six'),
                room('t7', 'Seven', { ...at(9, 9), aliasOf: 't1' }),
              ]),
            ],
            { x: 0, y: 0, w: 2, h: 1 },
          ),
          area('forest', [subzone('forest-main', [room('f1', 'Trees', at(0, 0))])]),
        ],
      },
      { id: 'c2', name: 'Two', areas: [] },
    ],
    links: [link('l1', 't1', 'E', 't2'), link('l2', 't2', 'W', 't1')],
  };
}

const parsed = (text: string): MapLayout => {
  const result = parseMapLayout(text);
  if (!result.ok) throw new Error(result.error);
  return result.layout;
};
const applied = (map: MapFile, layout: MapLayout): Extract<ApplyMapLayoutResult, { ok: true }> => {
  const result = applyMapLayout(map, layout);
  if (!result.ok) throw new Error(result.errors.join('; '));
  return result;
};
const roomsOf = (map: MapFile): Room[] => map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const cellOf = (map: MapFile, id: string) => roomsOf(map).find((r) => r.id === id)?.coords;
const empty = (): MapLayout => ({ world: 'sandbox', continents: [], areas: [], subzones: [], rooms: [] });
const withEntry = (patch: Record<string, unknown>) => JSON.stringify({ format: 'shattered-map-layout', version: 1, world: 'dsl', ...patch });

describe('the golden file', () => {
  it('parses to the entries it holds', () => {
    expect(parsed(golden)).toEqual({
      world: 'sandbox',
      continents: [
        { id: 'c1', x: 2, y: -1, w: 6, h: 3 },
        { id: 'c2', x: 0, y: 0 },
      ],
      areas: [
        { id: 'forest', x: 9, y: 9 },
        { id: 'town', x: 5, y: 5, w: 3, h: 2 },
      ],
      subzones: [{ id: 'town-main', x: 10, y: 20 }],
      rooms: [{ id: 't2', x: 30, y: 30 }],
    });
  });

  it('is exactly the text the writer makes, and the writer sorts by id and ends with a newline', () => {
    expect(makeMapLayoutText(parsed(golden))).toBe(golden);
    const shuffled: MapLayout = { ...empty(), rooms: [{ id: 'b', x: 2, y: 0 }, { id: 'a', x: 1, y: 0 }] };
    const text = makeMapLayoutText(shuffled);
    expect(text.indexOf('"a"')).toBeLessThan(text.indexOf('"b"'));
    expect(text.endsWith('\n')).toBe(true);
    expect(parsed(text)).toEqual({ ...shuffled, rooms: [...shuffled.rooms].reverse() });
  });

  it('writes empty sections as empty lists, keeps free positions, and refuses a position with more than two decimals', () => {
    expect(makeMapLayoutText(empty())).toContain('"rooms": []');
    expect(makeMapLayoutText({ ...empty(), rooms: [{ id: 'a', x: 0.5, y: -2.25 }] })).toContain('{ "id": "a", "x": 0.5, "y": -2.25 }');
    expect(() => makeMapLayoutText({ ...empty(), rooms: [{ id: 'a', x: 0.505, y: 0 }] })).toThrow(/not at a position/);
  });
});

describe('parseMapLayout refuses, naming the section and the id', () => {
  const refused = (text: string): string => {
    const result = parseMapLayout(text);
    return result.ok ? '' : result.error;
  };

  it.each([
    ['text that is not JSON', 'nope', /not valid JSON/],
    ['a Builder room layout', JSON.stringify({ format: 'shattered-room-layout', version: 1, area: 'a.are', rooms: [] }), /not a shattered-map-layout file/],
    ['an array', '[]', /not a shattered-map-layout file/],
    ['no version', JSON.stringify({ format: 'shattered-map-layout', world: 'dsl' }), /no valid version/],
    ['a newer version', JSON.stringify({ format: 'shattered-map-layout', version: 2, world: 'dsl' }), /version 2, newer than the version 1/],
    ['an unknown top-level field', withEntry({ extra: 1 }), /unknown field "extra"/],
    ['no world', JSON.stringify({ format: 'shattered-map-layout', version: 1 }), /world must be one of dsl, sandbox/],
    ['another world', withEntry({ world: 'mars' }), /world must be one of/],
    ['a section that is not a list', withEntry({ rooms: {} }), /rooms must be a list/],
    ['an entry that is not an object', withEntry({ rooms: [3] }), /rooms: an entry must be an object/],
    ['an unknown field in an entry', withEntry({ rooms: [{ id: 'a', x: 0, y: 0, z: 1 }] }), /rooms: unknown field "z"/],
    ['a size on a room', withEntry({ rooms: [{ id: 'a', x: 0, y: 0, w: 2 }] }), /rooms: unknown field "w"/],
    ['an id that is not an id', withEntry({ areas: [{ id: '../x', x: 0, y: 0 }] }), /areas: an entry has no valid id/],
    ['no id', withEntry({ areas: [{ x: 0, y: 0 }] }), /areas: an entry has no valid id/],
    ['a position with three decimals', withEntry({ rooms: [{ id: 'a', x: 0.505, y: 0 }] }), /rooms: a: x must have at most two decimals/],
    ['a position that is a string', withEntry({ rooms: [{ id: 'a', x: 0, y: '1' }] }), /rooms: a: y must be a number/],
    ['a cell out of range', withEntry({ subzones: [{ id: 'a', x: LIMITS.maxCoord + 1, y: 0 }] }), /subzones: a: x is outside ±100000/],
    ['a size of zero', withEntry({ continents: [{ id: 'a', x: 0, y: 0, h: 0 }] }), /continents: a: h must be a number from 1 to 100000 with at most two decimals/],
    ['a size with three decimals', withEntry({ areas: [{ id: 'a', x: 0, y: 0, w: 1.505 }] }), /areas: a: w must be a number from 1 to 100000 with at most two decimals/],
    ['the same room twice', withEntry({ rooms: [{ id: 'a', x: 0, y: 0 }, { id: 'a', x: 1, y: 1 }] }), /rooms: a appears twice/],
    ['too many continents', withEntry({ continents: Array.from({ length: LIMITS.maxContinents + 1 }, (_, i) => ({ id: `c${i}`, x: 0, y: 0 })) }), /continents holds at most 16 entries/],
  ])('%s', (_name, text, message) => {
    expect(refused(text)).toMatch(message);
  });

  it('accepts a file with only the header, and the same id in two different sections', () => {
    expect(parsed(withEntry({}))).toEqual({ world: 'dsl', continents: [], areas: [], subzones: [], rooms: [] });
    expect(parseMapLayout(withEntry({ areas: [{ id: 'a', x: 0, y: 0 }], rooms: [{ id: 'a', x: 0, y: 0 }] })).ok).toBe(true);
  });
});

describe('applyMapLayout', () => {
  it('moves every level, keeps floors, sizes and the rooms nothing names, and says what it did', () => {
    const map = seed();
    const { map: out, report } = applied(map, parsed(golden));
    expect(out.continents[0].placement).toEqual({ x: 2, y: -1, w: 6, h: 3 });
    expect(out.continents[1].placement).toEqual({ x: 0, y: 0 });
    expect(out.continents[0].areas[0].placement).toEqual({ x: 5, y: 5, w: 3, h: 2 });
    expect(out.continents[0].areas[1].placement).toEqual({ x: 9, y: 9 });
    // the block (t1, t3, t4, t5) moves by (10, 20); t2 is named, so it goes where the file says; t6 has no position; the merged-away t7 stays put
    expect(cellOf(out, 't1')).toEqual({ x: 10, y: 20, z: 0 });
    expect(cellOf(out, 't3')).toEqual({ x: 10, y: 21, z: 0 });
    expect(cellOf(out, 't4')).toEqual({ x: 11, y: 21, z: 0 });
    expect(cellOf(out, 't5')).toEqual({ x: 10, y: 21, z: -1 });
    expect(cellOf(out, 't2')).toEqual({ x: 30, y: 30, z: 0 });
    expect(cellOf(out, 't6')).toBeUndefined();
    expect(cellOf(out, 't7')).toEqual({ x: 9, y: 9, z: 0 });
    expect(cellOf(out, 'f1')).toEqual({ x: 0, y: 0, z: 0 });
    expect(report.named).toEqual({ continents: 2, areas: 2, subzones: 1, rooms: 1 });
    expect(report.moved).toEqual({ continents: 2, areas: 2, subzones: 1, rooms: 1 });
    expect(report.unchanged).toEqual({ continents: 0, areas: 0, subzones: 0, rooms: 0 });
    expect(report.roomsShifted).toBe(4);
    expect(report.unplacedRooms).toBe(1);
  });

  it('does not change the map it is given, and adds or removes no room, link, area or subzone (E19)', () => {
    const map = seed();
    const before = JSON.stringify(map);
    const { map: out } = applied(map, parsed(golden));
    expect(JSON.stringify(map)).toBe(before);
    expect(roomsOf(out).map((r) => r.id)).toEqual(roomsOf(map).map((r) => r.id));
    expect(out.links).toEqual(map.links);
    expect(out.continents.map((c) => c.areas.map((a) => a.subzones.map((s) => s.id)))).toEqual(
      map.continents.map((c) => c.areas.map((a) => a.subzones.map((s) => s.id))),
    );
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('gives the same map the second time as the first, and says nothing moved (E1)', () => {
    const once = applied(seed(), parsed(golden));
    const twice = applied(once.map, parsed(golden));
    expect(twice.map).toEqual(once.map);
    expect(twice.report.moved).toEqual({ continents: 0, areas: 0, subzones: 0, rooms: 0 });
    expect(twice.report.unchanged).toEqual({ continents: 2, areas: 2, subzones: 1, rooms: 1 });
    expect(twice.report.roomsShifted).toBe(0);
  });

  it('changes nothing for a file with no entries (E12)', () => {
    const map = seed();
    const { map: out, report } = applied(map, empty());
    expect(out).toEqual(map);
    expect(report.moved).toEqual({ continents: 0, areas: 0, subzones: 0, rooms: 0 });
    expect(report.collisions).toEqual([]);
  });

  it('refuses the whole layout when it names something the map has not, and lists every such id (E1)', () => {
    const layout: MapLayout = {
      world: 'sandbox',
      continents: [{ id: 'gone-c', x: 0, y: 0 }],
      areas: [{ id: 'gone-a', x: 0, y: 0 }, { id: 'town', x: 7, y: 7 }],
      subzones: [{ id: 'gone-s', x: 0, y: 0 }],
      rooms: [{ id: 'gone-r', x: 0, y: 0 }, { id: 't7', x: 0, y: 0 }],
    };
    const result = applyMapLayout(seed(), layout);
    expect(result).toEqual({
      ok: false,
      errors: [
        'continent gone-c is not in the map',
        'area gone-a is not in the map',
        'subzone gone-s is not in the map',
        'room gone-r is not in the map',
        'room t7 is not in the map',
      ],
    });
  });

  it('refuses a subzone whose placed rooms are all named on their own (E15), and caps the list of errors at 20', () => {
    const everyRoom = ['t1', 't2', 't3', 't4', 't5'].map((id, i) => ({ id, x: i, y: 0 }));
    expect(applyMapLayout(seed(), { ...empty(), subzones: [{ id: 'town-main', x: 0, y: 0 }], rooms: everyRoom })).toEqual({
      ok: false,
      errors: ['subzone town-main has no placed room left to move'],
    });
    const many: MapLayout = { ...empty(), rooms: Array.from({ length: 30 }, (_, i) => ({ id: `none${i}`, x: 0, y: 0 })) };
    const result = applyMapLayout(seed(), many);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors).toHaveLength(20);
  });

  it('keeps the size a box has unless the entry gives one, and gives an unplaced box its first place (E11, E16)', () => {
    const map = seed();
    const { map: out } = applied(map, {
      ...empty(),
      areas: [{ id: 'town', x: 3, y: 4 }, { id: 'forest', x: 1, y: 1, w: 5, h: 5 }],
      continents: [{ id: 'c1', x: 8, y: 8, h: 2 }],
    });
    expect(out.continents[0].areas[0].placement).toEqual({ x: 3, y: 4, w: 2, h: 1 });
    expect(out.continents[0].areas[1].placement).toEqual({ x: 1, y: 1, w: 5, h: 5 });
    expect(out.continents[0].placement).toEqual({ x: 8, y: 8, h: 2 });
  });

  it('counts a box that is already there as unchanged, with or without a size', () => {
    expect(applied(seed(), { ...empty(), areas: [{ id: 'town', x: 0, y: 0 }] }).report.unchanged.areas).toBe(1);
    expect(applied(seed(), { ...empty(), areas: [{ id: 'town', x: 0, y: 0, w: 2, h: 1 }] }).report.unchanged.areas).toBe(1);
    expect(applied(seed(), { ...empty(), areas: [{ id: 'town', x: 0, y: 0, w: 3 }] }).report.moved.areas).toBe(1);
  });

  it('gives a named room that had no position its first one, on floor 0 unless it had one', () => {
    const { map: out } = applied(seed(), { ...empty(), rooms: [{ id: 't6', x: 4, y: 4 }, { id: 't5', x: 6, y: 6 }] });
    expect(cellOf(out, 't6')).toEqual({ x: 4, y: 4 });
    expect(cellOf(out, 't5')).toEqual({ x: 6, y: 6, z: -1 });
  });

  it('warns when a moved room lands on a cell of its area and floor that another room has, and only for moved rooms', () => {
    const { report } = applied(seed(), { ...empty(), rooms: [{ id: 't1', x: 1, y: 0 }] });
    expect(report.collisions).toEqual([{ area: 'town', x: 1, y: 0, z: 0, rooms: 2 }]);
    // the seed's own overlap (t3 and t5 share a cell on different floors: no collision) and an untouched pair are not reported
    expect(applied(seed(), { ...empty(), rooms: [{ id: 'f1', x: 5, y: 5 }] }).report.collisions).toEqual([]);
    const overlapping = seed();
    overlapping.continents[0].areas[0].subzones[0].rooms.push(room('t8', 'Eight', { coords: { x: 1, y: 1, z: 0 } }));
    expect(applied(overlapping, { ...empty(), rooms: [{ id: 'f1', x: 5, y: 5 }] }).report.collisions).toEqual([]);
  });

  it('puts the warnings of two areas in a stable order', () => {
    const map = seed();
    map.continents[0].areas[1].subzones[0].rooms.push(room('f2', 'More', { coords: { x: 1, y: 0, z: 0 } }));
    const { report } = applied(map, { ...empty(), rooms: [{ id: 'f1', x: 1, y: 0 }, { id: 't1', x: 1, y: 0 }, { id: 't3', x: 1, y: 1 }] });
    expect(report.collisions.map((c) => `${c.area}:${c.x},${c.y}`)).toEqual(['forest:1,0', 'town:1,0', 'town:1,1']);
    const floors = seed();
    floors.continents[0].areas[0].subzones[0].rooms.push(room('t9', 'Nine', { coords: { x: 3, y: 3, z: -1 } }));
    expect(applied(floors, { ...empty(), rooms: [{ id: 't5', x: 3, y: 3 }, { id: 't1', x: 1, y: 0 }] }).report.collisions.map((c) => `${c.z}:${c.x},${c.y}`)).toEqual(['-1:3,3', '0:1,0']);
    const sameCell = seed();
    sameCell.continents[0].areas[0].subzones[0].rooms.push(room('ta', 'A', { coords: { x: 8, y: 2, z: 0 } }), room('tb', 'B', { coords: { x: 7, y: 3, z: 0 } }));
    expect(
      applied(sameCell, { ...empty(), rooms: [{ id: 't1', x: 8, y: 2 }, { id: 't3', x: 7, y: 3 }, { id: 't4', x: 7, y: 2 }, { id: 't2', x: 7, y: 2 }] }).report.collisions.map((c) => `${c.y},${c.x}`),
    ).toEqual(['2,7', '2,8', '3,7']);
  });
});

describe('layoutFromMaps', () => {
  const rewritten = (change: (map: MapFile) => void): MapFile => {
    const map = cloneJson(seed());
    change(map);
    return map;
  };
  const back = (edited: MapFile): MapLayout => layoutFromMaps(seed(), edited, 'sandbox').layout;

  it('turns the seed into the edited map again, and the golden changes come out as the golden entries', () => {
    const edited = applied(seed(), parsed(golden)).map;
    const { layout, rounded, skipped } = layoutFromMaps(seed(), edited, 'sandbox');
    expect(layout).toEqual(parsed(golden));
    expect(rounded).toBe(0);
    expect(skipped).toBe(0);
    expect(applied(seed(), layout).map).toEqual(edited);
  });

  it('writes nothing for a map nobody changed', () => {
    expect(back(seed())).toEqual(empty());
  });

  it('names a single moved room and no block', () => {
    const edited = rewritten((m) => {
      m.continents[0].areas[0].subzones[0].rooms[3].coords = { x: 5, y: 5, z: 0 };
    });
    expect(back(edited)).toEqual({ ...empty(), rooms: [{ id: 't4', x: 5, y: 5 }] });
    expect(applied(seed(), back(edited)).map).toEqual(edited);
  });

  it('makes a block when two or more rooms moved the same step, and names the rooms that did not go with it', () => {
    const edited = rewritten((m) => {
      const rooms = m.continents[0].areas[0].subzones[0].rooms;
      for (const id of ['t1', 't2', 't3']) {
        const r = rooms.find((x) => x.id === id) as Room;
        r.coords = { ...(r.coords as { x: number; y: number }), x: (r.coords as { x: number }).x + 4, y: (r.coords as { y: number }).y + 1 };
      }
    });
    const layout = back(edited);
    // t4 and t5 did not move: they are named at their own cells, so the block (t1, t2, t3) is the rest
    expect(layout.subzones).toEqual([{ id: 'town-main', x: 4, y: 1 }]);
    expect(layout.rooms).toEqual([{ id: 't4', x: 1, y: 1 }, { id: 't5', x: 0, y: 1 }]);
    expect(applied(seed(), layout).map).toEqual(edited);
  });

  it('lets a room that was moved after its block go where it went', () => {
    const edited = applied(seed(), { ...empty(), subzones: [{ id: 'town-main', x: 3, y: 3 }] }).map;
    edited.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 0, y: 0, z: 0 };
    const layout = back(edited);
    expect(layout.rooms).toEqual([{ id: 't1', x: 0, y: 0 }]);
    expect(applied(seed(), layout).map).toEqual(edited);
  });

  it('carries a room that is gone from the edited map with the block, as apply will', () => {
    const edited = applied(seed(), { ...empty(), subzones: [{ id: 'town-main', x: 5, y: 0 }] }).map;
    const gone = edited.continents[0].areas[0].subzones[0].rooms;
    gone.splice(gone.findIndex((r) => r.id === 't3'), 1);
    gone.push(room('extra', 'Added', { coords: { x: 0, y: 0, z: 0 } }));
    const layout = back(edited);
    expect(layout.subzones).toEqual([{ id: 'town-main', x: 5, y: 0 }]);
    expect(layout.rooms).toEqual([]);
    const again = applied(seed(), layout).map;
    expect(cellOf(again, 't1')).toEqual(cellOf(edited, 't1'));
    expect(cellOf(again, 't4')).toEqual(cellOf(edited, 't4'));
  });

  it('chooses the same block step every time two steps are equally common: the smaller one', () => {
    const edited = rewritten((m) => {
      const rooms = m.continents[0].areas[0].subzones[0].rooms;
      const by = (id: string, dx: number, dy: number) => {
        const r = rooms.find((x) => x.id === id) as Room;
        r.coords = { ...(r.coords as { x: number; y: number }), x: (r.coords as { x: number }).x + dx, y: (r.coords as { y: number }).y + dy };
      };
      by('t1', 3, 0);
      by('t2', 3, 0);
      by('t3', 3, 1);
      by('t4', 3, 1);
    });
    const layout = back(edited);
    // steps (3,0) and (3,1) occur twice each: (3,0) is chosen, so t3 and t4 are named where they went
    expect(layout.rooms).toEqual([{ id: 't3', x: 3, y: 2 }, { id: 't4', x: 4, y: 2 }, { id: 't5', x: 0, y: 1 }]);
    expect(layout.subzones).toEqual([{ id: 'town-main', x: 3, y: 0 }]);
    expect(applied(seed(), layout).map).toEqual(edited);
    const wider = rewritten((m) => {
      const rooms = m.continents[0].areas[0].subzones[0].rooms;
      for (const [id, dx] of [['t1', 1], ['t2', 1], ['t3', 2], ['t4', 2]] as const) (rooms.find((x) => x.id === id) as Room).coords!.x += dx;
    });
    expect(back(wider).subzones).toEqual([{ id: 'town-main', x: 1, y: 0 }]);
  });

  it('treats a room with no floor as floor 0 when it counts a change of floor', () => {
    const flat = seed();
    delete (flat.continents[0].areas[0].subzones[0].rooms[0].coords as { z?: number }).z;
    const edited = cloneJson(flat);
    (edited.continents[0].areas[0].subzones[0].rooms[1].coords as { z?: number }).z = 0;
    (edited.continents[0].areas[0].subzones[0].rooms[0].coords as { z?: number }).z = 0;
    delete (edited.continents[0].areas[0].subzones[0].rooms[2].coords as { z?: number }).z;
    expect(layoutFromMaps(flat, edited, 'sandbox').skipped).toBe(0);
    (edited.continents[0].areas[0].subzones[0].rooms[0].coords as { z?: number }).z = 1;
    expect(layoutFromMaps(flat, edited, 'sandbox').skipped).toBe(1);
  });

  it('names a room that was placed in the edited map and had no position in the seed', () => {
    const edited = rewritten((m) => {
      (m.continents[0].areas[0].subzones[0].rooms[5] as Room).coords = { x: 2, y: 2, z: 0 };
    });
    expect(back(edited).rooms).toEqual([{ id: 't6', x: 2, y: 2 }]);
  });

  it('keeps free positions to the hundredth and counts only what it had to round', () => {
    const edited = rewritten((m) => {
      m.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 0.4, y: 3.456, z: 0 };
      m.continents[0].areas[0].placement = { x: 1.2, y: 0, w: 2, h: 1 };
    });
    const { layout, rounded } = layoutFromMaps(seed(), edited, 'dsl');
    expect(layout.world).toBe('dsl');
    expect(layout.rooms).toEqual([{ id: 't1', x: 0.4, y: 3.46 }]);
    expect(layout.areas).toEqual([{ id: 'town', x: 1.2, y: 0, w: 2, h: 1 }]);
    expect(rounded).toBe(1);
  });

  it('counts a box as rounded when only one of its four numbers had more than two decimals', () => {
    for (const [placement, expected] of [
      [{ x: 1.234, y: 0, w: 2, h: 1 }, { x: 1.23, y: 0, w: 2, h: 1 }],
      [{ x: 1, y: 0.126, w: 2, h: 1 }, { x: 1, y: 0.13, w: 2, h: 1 }],
      [{ x: 1, y: 0, w: 2.005, h: 1 }, { x: 1, y: 0, w: 2.01, h: 1 }],
      [{ x: 1, y: 0, w: 2, h: 1.994 }, { x: 1, y: 0, w: 2, h: 1.99 }],
    ] as const) {
      const edited = rewritten((m) => {
        m.continents[0].areas[0].placement = { ...placement };
      });
      const { layout, rounded } = layoutFromMaps(seed(), edited, 'dsl');
      expect(layout.areas).toEqual([{ id: 'town', ...expected }]);
      expect(rounded).toBe(1);
    }
  });

  it('puts a layout with free positions on the seed and gets the same positions back, even for a block that moved by a fraction', () => {
    const edited = rewritten((m) => {
      for (const r of m.continents[0].areas[0].subzones[0].rooms) if (r.coords && r.aliasOf === undefined) r.coords = { ...r.coords, x: roundPosition(r.coords.x + 0.1), y: roundPosition(r.coords.y + 0.2) };
    });
    const { layout } = layoutFromMaps(seed(), edited, 'dsl');
    expect(layout.subzones.length).toBe(1);
    const applied = applyMapLayout(seed(), layout);
    expect(applied.ok).toBe(true);
    if (applied.ok) expect(applied.map.continents[0].areas[0].subzones[0].rooms.map((r) => r.coords)).toEqual(edited.continents[0].areas[0].subzones[0].rooms.map((r) => r.coords));
  });

  it('counts what a file cannot hold: a placement taken away and a room that changed floor', () => {
    const edited = rewritten((m) => {
      m.continents[0].areas[0].placement = null;
      m.continents[0].placement = null;
      m.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 0, y: 0, z: 2 };
    });
    const { layout, skipped } = layoutFromMaps(seed(), edited, 'sandbox');
    expect(skipped).toBe(2); // the area's placement; the room's floor (the continent never had one)
    expect(layout).toEqual(empty());
  });

  it('writes a continent placement that was given, and ignores a continent, area or room the seed does not have', () => {
    const edited = rewritten((m) => {
      m.continents[0].placement = { x: 1, y: 2, w: 3, h: 4 };
      m.continents.push({ id: 'c9', name: 'New', placement: { x: 0, y: 0 }, areas: [area('a9', [subzone('s9', [room('r9', 'New', { coords: { x: 1, y: 1 } })])], { x: 0, y: 0 })] });
      m.continents[0].areas[0].subzones.push(subzone('s8', [room('r8', 'New', { coords: { x: 2, y: 2 } })]));
    });
    expect(back(edited)).toEqual({ ...empty(), continents: [{ id: 'c1', x: 1, y: 2, w: 3, h: 4 }] });
  });
});
