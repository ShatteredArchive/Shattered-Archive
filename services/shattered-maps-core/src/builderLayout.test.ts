import fs from 'node:fs';
import path from 'node:path';

import {
  applyBuilderLayout,
  layoutFileFromMap,
  makeBuilderLayoutText,
  MAX_LAYOUT_CELL,
  MAX_LAYOUT_ROOMS,
  parseBuilderLayout,
} from './builderLayout.js';
import type { Coords, MapFile, Room } from './schema.js';
import { validateMapFile } from './validate.js';

const golden = fs.readFileSync(path.join(process.cwd(), 'src/builder-layout.golden.json'), 'utf8');
const builderGolden = path.join(
  process.cwd(),
  '..',
  '..',
  'apps/mud-builder-client/src/features/map/layout-file.golden.json',
);

const room = (id: string, vnum?: number, coords?: Coords, extra: Partial<Room> = {}): Room => ({
  id,
  title: `Room ${id}`,
  exits: {},
  sources: [],
  ...(vnum !== undefined ? { vnum } : {}),
  ...(coords ? { coords } : {}),
  ...extra,
});

const mapOf = (areas: { id: string; rooms: Room[] }[]): MapFile => ({
  version: 1,
  continents: [
    {
      id: 'c1',
      name: 'C',
      areas: areas.map((a) => ({
        id: a.id,
        name: a.id,
        placement: null,
        subzones: [{ id: `${a.id}-s1`, name: 'S', kind: 'consistent', rooms: a.rooms }],
      })),
    },
  ],
  links: [],
});

const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ format: 'shattered-room-layout', version: 1, area: 'tiny.are', rooms: [], ...over });

describe('the golden fixture (HANDOFF-01)', () => {
  it('is the same text as the Builder keeps, so a limit changed on one side fails on the other', () => {
    expect(fs.readFileSync(builderGolden, 'utf8')).toBe(golden);
  });

  it('parses to the three rooms the Builder writes', () => {
    const parsed = parseBuilderLayout(golden);
    expect(parsed).toEqual({
      ok: true,
      layout: { area: 'tiny.are', positions: { 100: { x: 0, y: 0 }, 101: { x: 1, y: 0 }, 205: { x: -2, y: 3 } } },
    });
  });

  it('is exactly what makeBuilderLayoutText writes for those positions', () => {
    const parsed = parseBuilderLayout(golden);
    expect(parsed.ok && makeBuilderLayoutText(parsed.layout.area, parsed.layout.positions)).toBe(golden);
  });
});

describe('parseBuilderLayout refuses what the Builder refuses, with the same words', () => {
  const tooMany = Array.from({ length: MAX_LAYOUT_ROOMS + 1 }, (_, i) => ({ vnum: i, x: i, y: 0 }));
  it.each([
    ['text that is not JSON', 'not json', 'the file is not valid JSON'],
    ['JSON that is not an object', '[1]', 'not a shattered-room-layout file'],
    ['another format name', file({ format: 'other' }), 'not a shattered-room-layout file'],
    ['no version', file({ version: undefined }), 'the file has no valid version'],
    ['a fractional version', file({ version: 1.5 }), 'the file has no valid version'],
    ['a newer version', file({ version: 2 }), 'the file is version 2, newer than the version 1 this tool reads'],
    ['an unknown top-level field', file({ extra: 1 }), 'unknown field "extra"'],
    ['an area that is not a file name', file({ area: '../x' }), 'the area name is missing or not a file name'],
    ['rooms that are not a list', file({ rooms: {} }), 'rooms must be a list'],
    ['more rooms than a file holds', file({ rooms: tooMany }), `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms`],
    ['a room that is not an object', file({ rooms: [3] }), 'every room must be { vnum, x, y }'],
    ['an unknown field in a room', file({ rooms: [{ vnum: 1, x: 0, y: 0, z: 0 }] }), 'unknown field "z" in a room'],
    ['a room number that is a string', file({ rooms: [{ vnum: '1', x: 0, y: 0 }] }), '"1" is not a room number'],
    ['a negative room number', file({ rooms: [{ vnum: -1, x: 0, y: 0 }] }), '-1 is not a room number'],
    [
      'a room listed twice',
      file({
        rooms: [
          { vnum: 1, x: 0, y: 0 },
          { vnum: 1, x: 1, y: 1 },
        ],
      }),
      'room 1 appears twice',
    ],
    ['a fraction', file({ rooms: [{ vnum: 1, x: 0.5, y: 0 }] }), 'room 1: x must be a whole number'],
    ['a cell that is not a number', file({ rooms: [{ vnum: 1, x: 0, y: 'a' }] }), 'room 1: y must be a whole number'],
    [
      'a cell beyond the limit',
      file({ rooms: [{ vnum: 1, x: MAX_LAYOUT_CELL + 1, y: 0 }] }),
      `room 1: x is outside ±${MAX_LAYOUT_CELL}`,
    ],
  ])('%s', (_name, text, error) => {
    expect(parseBuilderLayout(text)).toEqual({ ok: false, error });
  });

  it('accepts an empty layout and the largest cell', () => {
    expect(parseBuilderLayout(file())).toEqual({ ok: true, layout: { area: 'tiny.are', positions: {} } });
    const edge = parseBuilderLayout(file({ rooms: [{ vnum: 0, x: -MAX_LAYOUT_CELL, y: MAX_LAYOUT_CELL }] }));
    expect(edge.ok && edge.layout.positions[0]).toEqual({ x: -MAX_LAYOUT_CELL, y: MAX_LAYOUT_CELL });
  });
});

describe('makeBuilderLayoutText', () => {
  it('writes an empty list on one line', () => {
    expect(makeBuilderLayoutText('tiny.are', {})).toBe(
      '{\n  "format": "shattered-room-layout",\n  "version": 1,\n  "area": "tiny.are",\n  "rooms": []\n}\n',
    );
  });

  it('refuses a position that is not on a whole cell', () => {
    expect(() => makeBuilderLayoutText('tiny.are', { 5: { x: 0.5, y: 0 } })).toThrow('room 5 is not on a whole cell');
  });
});

describe('applyBuilderLayout', () => {
  const layout = () => {
    const parsed = parseBuilderLayout(golden);
    if (!parsed.ok) throw new Error('fixture');
    return parsed.layout;
  };
  const roomsOf = (map: MapFile) =>
    map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));

  it("places the rooms the file names, keeps a room's floor and every other room, and lists a number no room has", () => {
    const before = mapOf([
      {
        id: 'a1',
        rooms: [room('r100', 100, { x: 7, y: 7, z: 2 }), room('r101', 101), room('r999', 999, { x: 4, y: 4 })],
      },
    ]);
    const { map, report } = applyBuilderLayout(before, layout());
    const byId = Object.fromEntries(roomsOf(map).map((r) => [r.id, r.coords]));
    expect(byId).toEqual({ r100: { x: 0, y: 0, z: 2 }, r101: { x: 1, y: 0 }, r999: { x: 4, y: 4 } });
    expect(report).toEqual({
      area: 'tiny.are',
      named: 3,
      placed: 2,
      unchanged: 0,
      unmatched: [205],
      ambiguous: [],
      areas: ['a1'],
    });
    expect(validateMapFile(map).ok).toBe(true);
  });

  it('adds and removes no room, link or area, and leaves the input as it was', () => {
    const before = mapOf([{ id: 'a1', rooms: [room('r100', 100), room('r101', 101)] }]);
    const snapshot = JSON.stringify(before);
    const { map } = applyBuilderLayout(before, layout());
    expect(JSON.stringify(before)).toBe(snapshot);
    expect(roomsOf(map).map((r) => r.id)).toEqual(['r100', 'r101']);
    expect(map.links).toEqual([]);
    expect(map.continents[0].areas).toHaveLength(1);
  });

  it('counts a room already on its cell as unchanged and does not report its area', () => {
    const before = mapOf([{ id: 'a1', rooms: [room('r100', 100, { x: 0, y: 0 }), room('r101', 101, { x: 1, y: 0 })] }]);
    const { report } = applyBuilderLayout(before, layout());
    expect(report).toMatchObject({ placed: 0, unchanged: 2, unmatched: [205], areas: [] });
  });

  it('names every map area it placed a room in, once, in order', () => {
    const before = mapOf([
      { id: 'zeta', rooms: [room('z1', 205)] },
      { id: 'alpha', rooms: [room('a1', 100), room('a2', 101)] },
    ]);
    expect(applyBuilderLayout(before, layout()).report).toMatchObject({
      placed: 3,
      unmatched: [],
      areas: ['alpha', 'zeta'],
    });
  });

  it('skips a room number that two live rooms share, and ignores a merged-away room that kept the number', () => {
    const before = mapOf([
      {
        id: 'a1',
        rooms: [
          room('twin1', 100),
          room('twin2', 100),
          room('live', 101),
          room('gone', 101, undefined, { aliasOf: 'live' }),
          room('nonum'),
        ],
      },
    ]);
    const { map, report } = applyBuilderLayout(before, layout());
    expect(report).toMatchObject({ placed: 1, ambiguous: [100], unmatched: [205], areas: ['a1'] });
    const byId = Object.fromEntries(roomsOf(map).map((r) => [r.id, r.coords]));
    expect(byId).toEqual({
      twin1: undefined,
      twin2: undefined,
      live: { x: 1, y: 0 },
      gone: undefined,
      nonum: undefined,
    });
  });
});

describe('layoutFileFromMap', () => {
  it("writes the live rooms that have a number and a position, in the Builder's exact text", () => {
    const map = mapOf([
      {
        id: 'a1',
        rooms: [
          room('r205', 205, { x: -2, y: 3 }),
          room('r100', 100, { x: 0, y: 0, z: 1 }),
          room('r101', 101, { x: 1, y: 0 }),
        ],
      },
    ]);
    const result = layoutFileFromMap(map, 'a1', 'tiny.are');
    expect(result).toEqual({ text: golden, rooms: 3, skipped: 0, rounded: 0 });
  });

  it('what it writes is read back by parseBuilderLayout and applies cleanly to the map it came from', () => {
    const map = mapOf([{ id: 'a1', rooms: [room('r100', 100, { x: 3, y: -4 }), room('r101', 101, { x: 4, y: -4 })] }]);
    const text = layoutFileFromMap(map, 'a1', 'tiny.are').text as string;
    const parsed = parseBuilderLayout(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(applyBuilderLayout(map, parsed.layout).report).toMatchObject({ placed: 0, unchanged: 2 });
  });

  it('leaves out rooms with no number or no position, merged-away rooms and a number it already wrote, and counts them', () => {
    const map = mapOf([
      {
        id: 'a1',
        rooms: [
          room('ok', 100, { x: 0, y: 0 }),
          room('nonum', undefined, { x: 1, y: 1 }),
          room('nopos', 101),
          room('dupe', 100, { x: 5, y: 5 }),
          room('gone', 102, { x: 2, y: 2 }, { aliasOf: 'ok' }),
        ],
      },
    ]);
    const result = layoutFileFromMap(map, 'a1', 'tiny.are');
    expect(result).toMatchObject({ rooms: 1, skipped: 3, rounded: 0 });
    expect(JSON.parse(result.text as string).rooms).toEqual([{ vnum: 100, x: 0, y: 0 }]);
  });

  it('rounds a position that is not whole and counts it, and skips one the file cannot hold', () => {
    const map = mapOf([
      {
        id: 'a1',
        rooms: [
          room('half', 100, { x: 0.4, y: 1.6 }),
          room('far', 101, { x: MAX_LAYOUT_CELL + 1, y: 0 }),
          room('far2', 102, { x: 0, y: -MAX_LAYOUT_CELL - 1 }),
        ],
      },
    ]);
    const result = layoutFileFromMap(map, 'a1', 'tiny.are');
    expect(result).toMatchObject({ rooms: 1, skipped: 2, rounded: 1 });
    expect(JSON.parse(result.text as string).rooms).toEqual([{ vnum: 100, x: 0, y: 2 }]);
  });

  it('stops at the most rooms a file holds', () => {
    const rooms = Array.from({ length: MAX_LAYOUT_ROOMS + 2 }, (_, i) => room(`r${i}`, i, { x: i, y: 0 }));
    const result = layoutFileFromMap(mapOf([{ id: 'a1', rooms }]), 'a1', 'big.are');
    expect(result).toMatchObject({ rooms: MAX_LAYOUT_ROOMS, skipped: 2 });
    expect(parseBuilderLayout(result.text as string).ok).toBe(true);
  });

  it('has no text for an area with nothing to write, an area the map lacks, and refuses a name that is not a file name', () => {
    const map = mapOf([{ id: 'a1', rooms: [room('nopos', 100)] }]);
    expect(layoutFileFromMap(map, 'a1', 'tiny.are')).toEqual({ text: null, rooms: 0, skipped: 1, rounded: 0 });
    expect(layoutFileFromMap(map, 'missing', 'tiny.are')).toEqual({ text: null, rooms: 0, skipped: 0, rounded: 0 });
    expect(() => layoutFileFromMap(map, 'a1', '../tiny.are')).toThrow('is not a file name');
  });

  it('writes only the area asked for', () => {
    const map = mapOf([
      { id: 'a1', rooms: [room('r100', 100, { x: 0, y: 0 })] },
      { id: 'a2', rooms: [room('r200', 200, { x: 9, y: 9 })] },
    ]);
    expect(JSON.parse(layoutFileFromMap(map, 'a2', 'two.are').text as string).rooms).toEqual([
      { vnum: 200, x: 9, y: 9 },
    ]);
  });
});
