import fs from 'node:fs';
import path from 'node:path';

import { isPosition } from '@shatteredarchive/shattered-maps-core';

import { ApiError } from './errors.js';
import { clone, edited, sampleArranged, sampleLog, sampleMap } from './testing/map-fixture.js';
import { READ_LIMITS, emptyLog, emptySnapshot, firstFractionalPosition, readArranged, readLog, readMap, readSaveBody } from './validators.js';

const golden = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'working-copy.golden.json'), 'utf8'));
const goldenFree = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'working-copy.golden-free.json'), 'utf8'));

/** The code and status of what a reader refuses with. */
function refusal(run: () => unknown): { status: number; code: string; message: string } {
  try {
    run();
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    const err = e as ApiError;
    return { status: err.status, code: err.code, message: err.message };
  }
  throw new Error('was not refused');
}

describe('the golden fixture (HANDOFF-01: the Mapper reads this same file)', () => {
  it('is read whole by the strict readers, unchanged', () => {
    const body = readSaveBody({ baseRevision: 3, map: golden.map, log: golden.log, arranged: golden.arranged });
    expect(body.baseRevision).toBe(3);
    expect(body.log).toEqual(golden.log);
    expect(body.arranged).toEqual(golden.arranged);
    expect(body.map.continents[0].areas[0].subzones[0].rooms.map((r) => r.id)).toEqual(['r-gate', 'r-barn']);
  });
});

describe('readLog', () => {
  it('reads a log and keeps the optional edits', () => {
    expect(readLog(golden.log).decisions[1].edits).toEqual(['door']);
    expect(readLog(emptyLog())).toEqual(emptyLog());
  });

  it.each([
    ['not an object', 'text'],
    ['an array', []],
    ['a higher version', { version: 2, decisions: [] }],
    ['no version', { decisions: [] }],
    ['decisions not a list', { version: 1, decisions: {} }],
  ])('refuses %s', (_name, log) => {
    expect(refusal(() => readLog(log))).toMatchObject({ status: 422, code: 'invalid-log' });
  });

  const base = { kind: 'room', id: 'r1', status: 'accepted', at: '2026-12-01', note: '' };
  it.each([
    ['a non-object decision', 5],
    ['a kind that is neither room nor link', { ...base, kind: 'area' }],
    ['an empty id', { ...base, id: '' }],
    ['an id over the cap', { ...base, id: 'x'.repeat(READ_LIMITS.id + 1) }],
    ['a numeric id', { ...base, id: 7 }],
    ['an unknown status', { ...base, status: 'maybe' }],
    ['a missing status', { ...base, status: undefined }],
    ['a date text over the cap', { ...base, at: 'x'.repeat(READ_LIMITS.at + 1) }],
    ['a note that is not text', { ...base, note: null }],
    ['a note over the cap', { ...base, note: 'x'.repeat(READ_LIMITS.note + 1) }],
    ['edits that are not a list', { ...base, edits: 'door' }],
    ['edits with a non-text name', { ...base, edits: [1] }],
    ['too many edits', { ...base, edits: Array.from({ length: READ_LIMITS.edits + 1 }, () => 'a') }],
    ['an edit name over the cap', { ...base, edits: ['x'.repeat(READ_LIMITS.editName + 1)] }],
  ])('refuses a log with %s', (_name, decision) => {
    const out = refusal(() => readLog({ version: 1, decisions: [base, decision] }));
    expect(out).toMatchObject({ status: 422, code: 'invalid-log' });
    expect(out.message).toContain('decisions[1]');
  });

  it('refuses more decisions than the cap, without reading them one by one', () => {
    const many = Array.from({ length: READ_LIMITS.decisions + 1 }, () => null);
    expect(refusal(() => readLog({ version: 1, decisions: many })).message).toContain('more than');
  });
});

describe('readArranged', () => {
  it('reads the seed record, with nulls, and an empty one', () => {
    expect(readArranged({ continents: { c: null }, areas: { a: { x: 1, y: 2 } }, rooms: { r: { x: 0, y: -3, z: 1 } } })).toEqual({
      continents: { c: null },
      areas: { a: { x: 1, y: 2 } },
      rooms: { r: { x: 0, y: -3, z: 1 } },
    });
    expect(readArranged(emptySnapshot())).toEqual(emptySnapshot());
    expect(readArranged(sampleArranged())).toEqual(sampleArranged());
  });

  it.each([
    ['not an object', 'x'],
    ['no sections', {}],
    ['a section that is a list', { continents: [], areas: {}, rooms: {} }],
    ['a fraction where a whole number is required', { continents: {}, areas: { a: { x: 1.5, y: 0 } }, rooms: {} }],
    ['a room with no floor', { continents: {}, areas: {}, rooms: { r: { x: 1, y: 2 } } }],
    ['a position outside the grid', { continents: {}, areas: {}, rooms: { r: { x: 10 ** 9, y: 0, z: 0 } } }],
    ['a size outside the grid', { continents: {}, areas: { a: { x: 0, y: 0, w: 10 ** 9 } }, rooms: {} }],
    ['a height that is not a whole number', { continents: {}, areas: { a: { x: 0, y: 0, h: 'tall' } }, rooms: {} }],
    ['a value that is not a position', { continents: { c: 'here' }, areas: {}, rooms: {} }],
    ['an id over the cap', { continents: {}, areas: {}, rooms: { ['x'.repeat(READ_LIMITS.id + 1)]: null } }],
    ['an empty id', { continents: {}, areas: {}, rooms: { '': null } }],
  ])('refuses %s', (_name, arranged) => {
    expect(refusal(() => readArranged(arranged))).toMatchObject({ status: 422, code: 'invalid-arranged' });
  });

  it('refuses a __proto__ key, which would reach the prototype of the object built from it', () => {
    const arranged = JSON.parse('{"continents":{},"areas":{},"rooms":{"__proto__":{"x":1,"y":2,"z":0}}}');
    expect(refusal(() => readArranged(arranged))).toMatchObject({ code: 'invalid-arranged' });
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('refuses more entries than the cap', () => {
    const rooms: Record<string, null> = {};
    for (let i = 0; i <= READ_LIMITS.snapshotEntries; i++) rooms[`r${i}`] = null;
    expect(refusal(() => readArranged({ continents: {}, areas: {}, rooms })).message).toContain('more than');
  });
});

describe('readMap', () => {
  it('reads a valid map', () => {
    expect(readMap(sampleMap()).continents).toHaveLength(1);
  });

  it('refuses an invalid one with the first few reasons, and says how many more there are', () => {
    const broken = edited((m) => {
      m.continents[0].areas.forEach((a) => {
        (a as { name: unknown }).name = 7;
        a.subzones.forEach((s) => {
          (s as { name: unknown }).name = 7;
          s.rooms.forEach((r) => ((r as { title: unknown }).title = 7));
        });
      });
    });
    const out = refusal(() => readMap(broken));
    expect(out).toMatchObject({ status: 422, code: 'invalid-map' });
    expect(out.message).toContain('The map is not valid');
    expect(out.message).toContain('(and ');
  });

  it('refuses something that is not a map at all', () => {
    expect(refusal(() => readMap('hello'))).toMatchObject({ status: 422, code: 'invalid-map' });
  });
});

describe('readSaveBody', () => {
  const ok = () => ({ baseRevision: 0, map: sampleMap(), log: sampleLog(), arranged: sampleArranged() });

  it('reads a whole save', () => {
    const body = readSaveBody(ok());
    expect(body.baseRevision).toBe(0);
    expect(body.log).toEqual(sampleLog());
  });

  it.each([['text'], [null], [[1]]])('refuses a body that is %j', (body) => {
    expect(refusal(() => readSaveBody(body))).toMatchObject({ status: 400, code: 'bad-body' });
  });

  it('says a missing base revision is a client that never loaded (400 missing-base, GATE-02)', () => {
    const { baseRevision: _unused, ...rest } = ok();
    expect(refusal(() => readSaveBody(rest))).toMatchObject({ status: 400, code: 'missing-base' });
  });

  it.each([[-1], [1.5], ['3'], [null], [Number.NaN]])('refuses the base revision %j', (rev) => {
    expect(refusal(() => readSaveBody({ ...ok(), baseRevision: rev }))).toMatchObject({ status: 400, code: 'bad-base' });
  });

  it.each([['map'], ['log'], ['arranged']])('refuses a save with no %s', (field) => {
    const body = clone(ok()) as Record<string, unknown>;
    delete body[field];
    expect(refusal(() => readSaveBody(body))).toMatchObject({ status: 400, code: 'missing-field' });
  });

  it('checks the base before it reads anything heavy', () => {
    expect(refusal(() => readSaveBody({ map: 'not even a map' })).code).toBe('missing-base');
  });
});

describe('free placement: decimals in a save (E1, E2, E3, E12)', () => {
  const freeBody = () => ({ baseRevision: 3, map: goldenFree.map, log: goldenFree.log, arranged: goldenFree.arranged });

  it('reads the decimal golden fixture whole when the flag is on', () => {
    const body = readSaveBody(freeBody(), true);
    expect(body.map.continents[0].placement).toEqual({ x: -0.5, y: 0.25, w: 4.5, h: 3 });
    expect(body.map.continents[0].areas[0].subzones[0].rooms[1].coords).toEqual({ x: 1.5, y: 0.25, z: 0 });
    expect(body.arranged).toEqual(goldenFree.arranged);
  });

  it('refuses the same body with the flag off, naming the first position, and refuses it by default', () => {
    const off = refusal(() => readSaveBody(freeBody(), false));
    expect(off).toMatchObject({ status: 422, code: 'free-placement-off' });
    expect(off.message).toContain('map.continents[0].placement.x');
    expect(refusal(() => readSaveBody(freeBody())).code).toBe('free-placement-off');
  });

  it('still reads the whole-cell golden fixture unchanged with the flag on or off (E12)', () => {
    const body = { baseRevision: 3, map: golden.map, log: golden.log, arranged: golden.arranged };
    expect(readSaveBody(body, true)).toEqual(readSaveBody(body, false));
  });

  it('finds a decimal in each place a position lives: continent box, area box (each of x y w h), room coords', () => {
    expect(firstFractionalPosition(sampleMap())).toBeNull();
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      expect(firstFractionalPosition(edited((m) => { m.continents[0].placement![key] = 1.5; }))).toBe(`map.continents[0].placement.${key}`);
      expect(firstFractionalPosition(edited((m) => { m.continents[0].areas[0].placement![key] = 1.5; }))).toBe(`map.continents[0].areas[0].placement.${key}`);
    }
    expect(firstFractionalPosition(edited((m) => { m.continents[0].areas[0].subzones[0].rooms[1].coords!.y = 0.5; }))).toBe('map.continents[0].areas[0].subzones[0].rooms[1].coords');
    expect(firstFractionalPosition(edited((m) => { m.continents[0].areas[0].subzones[0].rooms[0].coords!.x = 0.25; }))).toBe('map.continents[0].areas[0].subzones[0].rooms[0].coords');
  });

  it('accepts a map with no continent box, no area box and a room with no coords', () => {
    const map = edited((m) => {
      delete m.continents[0].placement;
      m.continents[0].areas[0].placement = null;
      delete m.continents[0].areas[0].subzones[0].rooms[0].coords;
    });
    expect(firstFractionalPosition(map)).toBeNull();
  });

  it('keeps the seed record whole-cell when the flag is off, and lets it carry decimals when on', () => {
    const arranged = { continents: {}, areas: { a: { x: 0.5, y: 1, w: 2.25, h: 1 } }, rooms: { r: { x: 1.25, y: 0, z: 0 } } };
    expect(refusal(() => readArranged(arranged))).toMatchObject({ status: 422, code: 'invalid-arranged' });
    expect(readArranged(arranged, true)).toEqual(arranged);
  });

  it('keeps the floor whole even with the flag on', () => {
    expect(refusal(() => readArranged({ continents: {}, areas: {}, rooms: { r: { x: 0, y: 0, z: 0.5 } } }, true)).code).toBe('invalid-arranged');
  });

  it('agrees with the strict map reader and the shared rule about what a position is (E3)', () => {
    const values = [0, 1, -1, 0.5, 12.34, -99.99, 100000, 1.005, 0.1 + 0.2, 1e-7, 100001, Number.NaN];
    for (const value of values) {
      const arranged = { continents: {}, areas: {}, rooms: { r: { x: value, y: 0, z: 0 } } };
      const arrangedOk = (() => { try { readArranged(arranged, true); return true; } catch { return false; } })();
      const mapOk = (() => { try { readMap(edited((m) => { m.continents[0].areas[0].subzones[0].rooms[0].coords!.x = value; })); return true; } catch { return false; } })();
      expect({ value, arrangedOk, mapOk }).toEqual({ value, arrangedOk: isPosition(value), mapOk: isPosition(value) });
    }
  });
});
