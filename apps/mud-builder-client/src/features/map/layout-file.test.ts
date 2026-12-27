import fs from 'fs';
import path from 'path';

import { LAYOUT_FORMAT, makeLayoutFile, parseLayoutFile } from './layout-file.js';
import { MAX_CELL, MAX_LAYOUT_ROOMS } from './layout-layers.js';

/** The same text is kept in shattered-maps-core (HANDOFF-01); both readers' tests parse it. */
const golden = fs
  .readFileSync(path.join(process.cwd(), 'src/features/map/layout-file.golden.json'), 'utf8')
  .replace(/\r\n/g, '\n');

const file = (over: Record<string, unknown>) =>
  JSON.stringify({ format: LAYOUT_FORMAT, version: 1, area: 'tiny.are', rooms: [{ vnum: 1, x: 0, y: 0 }], ...over });

describe('parseLayoutFile', () => {
  it('reads the golden fixture to the exact model', () => {
    expect(parseLayoutFile(golden)).toEqual({
      ok: true,
      layout: { area: 'tiny.are', positions: { 100: { x: 0, y: 0 }, 101: { x: 1, y: 0 }, 205: { x: -2, y: 3 } } },
    });
  });

  it('writes the golden fixture back byte for byte', () => {
    const parsed = parseLayoutFile(golden);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(makeLayoutFile(parsed.layout.area, parsed.layout.positions)).toBe(golden);
  });

  it.each([
    ['not JSON', 'not json', 'the file is not valid JSON'],
    ['a list', '[]', `not a ${LAYOUT_FORMAT} file`],
    ['another format', file({ format: 'something-else' }), `not a ${LAYOUT_FORMAT} file`],
    ['no version', file({ version: undefined }), 'the file has no valid version'],
    ['a fractional version', file({ version: 1.5 }), 'the file has no valid version'],
    ['a higher version', file({ version: 2 }), 'the file is version 2, newer than the version 1 this tool reads'],
    ['an unknown top field', file({ extra: 1 }), 'unknown field "extra"'],
    ['a bad area name', file({ area: '../x.are' }), 'the area name is missing or not a file name'],
    ['rooms not a list', file({ rooms: {} }), 'rooms must be a list'],
    ['a room that is not an object', file({ rooms: [3] }), 'every room must be { vnum, x, y }'],
    ['an unknown room field', file({ rooms: [{ vnum: 1, x: 0, y: 0, z: 1 }] }), 'unknown field "z" in a room'],
    ['a negative room number', file({ rooms: [{ vnum: -1, x: 0, y: 0 }] }), '-1 is not a room number'],
    ['a fraction', file({ rooms: [{ vnum: 1, x: 0.5, y: 0 }] }), 'room 1: x must be a whole number'],
    ['a missing y', file({ rooms: [{ vnum: 1, x: 0 }] }), 'room 1: y must be a whole number'],
    [
      'a coordinate past the limit',
      file({ rooms: [{ vnum: 1, x: 0, y: MAX_CELL + 1 }] }),
      `room 1: y is outside ±${MAX_CELL}`,
    ],
    [
      'a duplicate room',
      file({
        rooms: [
          { vnum: 1, x: 0, y: 0 },
          { vnum: 1, x: 1, y: 1 },
        ],
      }),
      'room 1 appears twice',
    ],
  ])('refuses %s', (_name, text, error) => {
    expect(parseLayoutFile(text)).toEqual({ ok: false, error });
  });

  it('refuses more rooms than a layout may hold', () => {
    const rooms = Array.from({ length: MAX_LAYOUT_ROOMS + 1 }, (_, i) => ({ vnum: i, x: i, y: 0 }));
    expect(parseLayoutFile(file({ rooms }))).toEqual({
      ok: false,
      error: `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms`,
    });
  });

  it('accepts an empty room list and the limit values', () => {
    expect(parseLayoutFile(file({ rooms: [] }))).toEqual({ ok: true, layout: { area: 'tiny.are', positions: {} } });
    expect(parseLayoutFile(file({ rooms: [{ vnum: 1, x: MAX_CELL, y: -MAX_CELL }] })).ok).toBe(true);
  });
});

describe('makeLayoutFile', () => {
  it('sorts rooms by number and writes an empty list compactly', () => {
    expect(makeLayoutFile('a.are', { 9: { x: 1, y: 1 }, 2: { x: 0, y: 0 } })).toContain(
      '{ "vnum": 2, "x": 0, "y": 0 },\n    { "vnum": 9, "x": 1, "y": 1 }',
    );
    expect(makeLayoutFile('a.are', {})).toBe(
      `{\n  "format": "${LAYOUT_FORMAT}",\n  "version": 1,\n  "area": "a.are",\n  "rooms": []\n}\n`,
    );
  });

  it('refuses a position that is not a whole cell', () => {
    expect(() => makeLayoutFile('a.are', { 4: { x: 0.5, y: 0 } })).toThrow('room 4 is not on a whole cell');
  });
});
