import fs from 'node:fs';
import path from 'node:path';

import { applyPosOps, describePosOp, planLayoutImport, stagePlace, type PosOp } from './layout-edit.js';
import { makeLayoutFile } from './layout-file.js';

const place = (vnum: number, x: number, y: number): PosOp => ({ op: 'place', vnum, x, y });

describe('stagePlace', () => {
  it('appends a move', () => {
    expect(stagePlace([place(100, 1, 1)], place(101, 2, 2))).toEqual([place(100, 1, 1), place(101, 2, 2)]);
  });

  it('replaces the earlier staged move of the same room, keeping the others in order', () => {
    const ops = [place(100, 1, 1), place(101, 2, 2)];
    expect(stagePlace(ops, place(100, 5, 5))).toEqual([place(101, 2, 2), place(100, 5, 5)]);
    expect(ops).toEqual([place(100, 1, 1), place(101, 2, 2)]); // the input list is not changed
  });
});

describe('applyPosOps', () => {
  it('lays the moves over the saved positions without changing them', () => {
    const base = { 100: { x: 0, y: 0 }, 101: { x: 1, y: 0 } };
    const out = applyPosOps(base, [place(100, 3, -2), place(205, 0.5, 0.25)]);
    expect(out).toEqual({ 100: { x: 3, y: -2 }, 101: { x: 1, y: 0 }, 205: { x: 0.5, y: 0.25 } });
    expect(base).toEqual({ 100: { x: 0, y: 0 }, 101: { x: 1, y: 0 } });
  });

  it('starts from nothing when no layer was saved, and returns the saved positions as they are with no ops', () => {
    expect(applyPosOps(null, [place(100, 1, 2)])).toEqual({ 100: { x: 1, y: 2 } });
    expect(applyPosOps(null, [])).toEqual({});
    expect(applyPosOps({ 100: { x: 4, y: 4 } }, [])).toEqual({ 100: { x: 4, y: 4 } });
  });

  it('a later op for the same room wins', () => {
    expect(applyPosOps(null, [place(100, 1, 1), place(100, 2, 2)])).toEqual({ 100: { x: 2, y: 2 } });
  });
});

describe('describePosOp', () => {
  it('names the room and its new cell', () => {
    expect(describePosOp(place(100, 3, -2), () => 'The Test Room')).toBe('Move #100 The Test Room to (3, -2)');
    expect(describePosOp(place(101, 0.5, 1.25), () => 'Back Room')).toBe('Move #101 Back Room to (0.5, 1.25)');
  });

  it('leaves the name out for a room that is not known', () => {
    expect(describePosOp(place(999, 1, 1), () => undefined)).toBe('Move #999 to (1, 1)');
  });
});

describe('planLayoutImport', () => {
  const golden = fs
    .readFileSync(path.join(process.cwd(), 'src/features/map/layout-file.golden.json'), 'utf8')
    .replace(/\r\n/g, '\n');
  const here = [100, 101, 102];
  const now = { 100: { x: 0, y: 0 }, 101: { x: 5, y: 5 }, 102: { x: 2, y: 2 } };
  const file = (rooms: { vnum: number; x: number; y: number }[], area = 'tiny.are') =>
    makeLayoutFile(area, Object.fromEntries(rooms.map((r) => [r.vnum, { x: r.x, y: r.y }])));

  it('plans a move for each room of the area that the file places somewhere else, and lists the rest as skipped', () => {
    // golden: 100 at (0,0), 101 at (1,0), 205 at (-2,3); the area has 100, 101 and 102
    const plan = planLayoutImport(golden, 'tiny.are', here, now);
    expect(plan).toEqual({
      ok: true,
      ops: [{ op: 'place', vnum: 101, x: 1, y: 0 }],
      matched: 2,
      skipped: [205],
      moved: 0,
    });
  });

  it('plans nothing for a file that agrees with the map, and still counts the matches', () => {
    const plan = planLayoutImport(
      file([
        { vnum: 100, x: 0, y: 0 },
        { vnum: 102, x: 2, y: 2 },
      ]),
      'tiny.are',
      here,
      now,
    );
    expect(plan).toEqual({ ok: true, ops: [], matched: 2, skipped: [], moved: 0 });
  });

  it('lists the skipped rooms in number order', () => {
    const plan = planLayoutImport(
      file([
        { vnum: 300, x: 0, y: 5 },
        { vnum: 100, x: 0, y: 0 },
        { vnum: 205, x: 1, y: 5 },
      ]),
      'tiny.are',
      here,
      {},
    );
    expect(plan.ok && plan.skipped).toEqual([205, 300]);
  });

  it('plans every room when the map has no position for it yet', () => {
    const plan = planLayoutImport(file([{ vnum: 100, x: 3, y: 3 }]), 'tiny.are', here, {});
    expect(plan.ok && plan.ops).toEqual([{ op: 'place', vnum: 100, x: 3, y: 3 }]);
  });

  it('moves a room that shares a cell with another to the nearest free one, lowest number keeping the cell, and counts it', () => {
    const plan = planLayoutImport(
      file([
        { vnum: 100, x: 4, y: 4 },
        { vnum: 101, x: 4, y: 4 },
      ]),
      'tiny.are',
      here,
      now,
    );
    expect(plan).toEqual({
      ok: true,
      ops: [
        { op: 'place', vnum: 100, x: 4, y: 4 },
        { op: 'place', vnum: 101, x: 3, y: 3 }, // the first free cell of the ring around (4, 4), rows first
      ],
      matched: 2,
      skipped: [],
      moved: 1,
    });
  });

  it('refuses a file for another area, naming both', () => {
    expect(planLayoutImport(file([{ vnum: 100, x: 0, y: 0 }], 'other.are'), 'tiny.are', here, now)).toEqual({
      ok: false,
      error: 'this layout is for other.are, not tiny.are',
    });
  });

  it.each([
    ['not JSON', '{nope', 'the file is not valid JSON'],
    [
      'another format',
      JSON.stringify({ format: 'x', version: 1, area: 'tiny.are', rooms: [] }),
      'not a shattered-room-layout file',
    ],
    [
      'a fraction',
      JSON.stringify({
        format: 'shattered-room-layout',
        version: 1,
        area: 'tiny.are',
        rooms: [{ vnum: 100, x: 0.5, y: 0 }],
      }),
      'room 100: x must be a whole number',
    ],
    [
      'a duplicate room',
      JSON.stringify({
        format: 'shattered-room-layout',
        version: 1,
        area: 'tiny.are',
        rooms: [
          { vnum: 100, x: 0, y: 0 },
          { vnum: 100, x: 1, y: 1 },
        ],
      }),
      'room 100 appears twice',
    ],
    [
      'a newer version',
      JSON.stringify({ format: 'shattered-room-layout', version: 2, area: 'tiny.are', rooms: [] }),
      'the file is version 2, newer than the version 1 this tool reads',
    ],
  ])("refuses %s with the reader's own message and plans nothing", (_name, text, error) => {
    expect(planLayoutImport(text, 'tiny.are', here, now)).toEqual({ ok: false, error });
  });
});
