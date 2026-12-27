import fs from 'fs';
import os from 'os';
import path from 'path';

import {
  LayoutConflictError,
  MAX_CELL,
  MAX_LAYOUT_ROOMS,
  MapLayoutStore,
  normalizePositions,
} from './map-layout-store.js';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const VALID = new Set([100, 101, 205]);

describe('MapLayoutStore', () => {
  let dir: string;
  let store: MapLayoutStore;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mud-builder-maplayout-'));
    store = new MapLayoutStore(dir, true, () => NOW);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads no layout when none was saved', () => {
    expect(store.readShared('tiny.are')).toBeNull();
    expect(store.readPersonal('abc123', 'tiny.are')).toBeNull();
  });

  it('saves a shared layout at revision 1 and raises the revision on every save', () => {
    const first = store.writeShared('tiny.are', null, { '100': { x: 0, y: 0 } });
    expect(first).toEqual({ rev: 1, updatedAt: NOW.toISOString(), positions: { '100': { x: 0, y: 0 } } });
    const second = store.writeShared('tiny.are', 1, { '100': { x: 2, y: 3 } });
    expect(second.rev).toBe(2);
    expect(store.readShared('tiny.are')).toEqual(second);
    expect(fs.readdirSync(path.join(dir, 'maplayout', 'shared'))).toEqual(['tiny.are.json']);
  });

  it('refuses a save whose baseRev is not the current revision, naming the current one', () => {
    store.writeShared('tiny.are', null, {});
    store.writeShared('tiny.are', 1, {});
    expect(() => store.writeShared('tiny.are', 1, {})).toThrow(LayoutConflictError);
    try {
      store.writeShared('tiny.are', 1, {});
    } catch (e) {
      expect((e as LayoutConflictError).currentRev).toBe(2);
      expect((e as LayoutConflictError).status).toBe(409);
    }
    expect(() => store.writeShared('tiny.are', null, {})).toThrow(LayoutConflictError);
    expect(store.readShared('tiny.are')?.rev).toBe(2);
  });

  it('refuses a save that names a revision when no layout exists', () => {
    try {
      store.writeShared('tiny.are', 3, {});
      throw new Error('should have refused');
    } catch (e) {
      expect(e).toBeInstanceOf(LayoutConflictError);
      expect((e as LayoutConflictError).currentRev).toBeNull();
    }
  });

  it('reads a damaged or malformed file as no layout', () => {
    fs.mkdirSync(path.join(dir, 'maplayout', 'shared'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'maplayout', 'shared', 'tiny.are.json'), '{not json');
    expect(store.readShared('tiny.are')).toBeNull();
    fs.writeFileSync(
      path.join(dir, 'maplayout', 'shared', 'tiny.are.json'),
      JSON.stringify({ rev: 1.5, updatedAt: 'x', positions: {} }),
    );
    expect(store.readShared('tiny.are')).toBeNull();
  });

  it('keeps one personal layout per account and area, apart from the shared one', () => {
    store.writeShared('tiny.are', null, { '100': { x: 0, y: 0 } });
    store.writePersonal('acct1', 'tiny.are', null, { '100': { x: 1.25, y: 0 } });
    store.writePersonal('acct2', 'tiny.are', null, { '100': { x: 7, y: 7 } });
    expect(store.readPersonal('acct1', 'tiny.are')?.positions).toEqual({ '100': { x: 1.25, y: 0 } });
    expect(store.readPersonal('acct2', 'tiny.are')?.positions).toEqual({ '100': { x: 7, y: 7 } });
    expect(store.readPersonal('acct1', 'other.are')).toBeNull();
    expect(store.readShared('tiny.are')?.positions).toEqual({ '100': { x: 0, y: 0 } });
  });

  it('deletes a personal layout, and says whether there was one', () => {
    store.writePersonal('acct1', 'tiny.are', null, {});
    expect(store.deletePersonal('acct1', 'tiny.are')).toBe(true);
    expect(store.readPersonal('acct1', 'tiny.are')).toBeNull();
    expect(store.deletePersonal('acct1', 'tiny.are')).toBe(false);
  });

  it('lets a delete fail loudly when the file cannot be removed for another reason', () => {
    fs.mkdirSync(path.join(dir, 'maplayout', 'personal', 'acct1', 'tiny.are.json'), { recursive: true });
    expect(() => store.deletePersonal('acct1', 'tiny.are')).toThrow();
  });

  it('refuses every write when disk writes are off, and still reads', () => {
    const readOnly = new MapLayoutStore(dir, false);
    expect(() => readOnly.writeShared('tiny.are', null, {})).toThrow(expect.objectContaining({ status: 403 }));
    expect(() => readOnly.writePersonal('acct1', 'tiny.are', null, {})).toThrow(
      expect.objectContaining({ status: 403 }),
    );
    expect(() => readOnly.deletePersonal('acct1', 'tiny.are')).toThrow(expect.objectContaining({ status: 403 }));
    store.writeShared('tiny.are', null, { '100': { x: 1, y: 1 } });
    expect(readOnly.readShared('tiny.are')?.rev).toBe(1);
  });

  it('refuses a file name or account that could leave the folder', () => {
    expect(() => store.readShared('../evil.are')).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => store.readShared('evil.txt')).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => store.readPersonal('../acct', 'tiny.are')).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => store.writePersonal('a/b', 'tiny.are', null, {})).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe('normalizePositions', () => {
  const opts = (whole: boolean) => ({ whole, validVnums: VALID });

  it('keeps the positions of the area rooms and drops the others', () => {
    expect(normalizePositions({ '100': { x: 0, y: 0 }, '999': { x: 5, y: 5 } }, opts(true))).toEqual({
      '100': { x: 0, y: 0 },
    });
  });

  it('wants whole numbers for the shared layer and at most two decimals for a personal one', () => {
    expect(() => normalizePositions({ '100': { x: 0.5, y: 0 } }, opts(true))).toThrow(
      'room 100: x must be a whole number',
    );
    expect(normalizePositions({ '100': { x: 0.25, y: -3.5 } }, opts(false))).toEqual({ '100': { x: 0.25, y: -3.5 } });
    expect(() => normalizePositions({ '100': { x: 0.255, y: 0 } }, opts(false))).toThrow(
      'room 100: x must be a number with at most two decimals',
    );
  });

  it('refuses a refused room even when its number is not in the area (the shape is checked first)', () => {
    expect(() => normalizePositions({ '999': { x: 'a', y: 0 } }, opts(true))).toThrow('room 999: x must be a number');
  });

  it('refuses every other malformed shape with its own message', () => {
    expect(() => normalizePositions([], opts(true))).toThrow('"positions" must be an object keyed by room number');
    expect(() => normalizePositions(undefined, opts(true))).toThrow('"positions" must be an object');
    expect(() => normalizePositions({ abc: { x: 0, y: 0 } }, opts(true))).toThrow('"abc" is not a room number');
    expect(() => normalizePositions({ '100': 3 }, opts(true))).toThrow('room 100: position must be { x, y }');
    expect(() => normalizePositions({ '100': { x: 0, y: 0, z: 0 } }, opts(true))).toThrow(
      'room 100: only x and y are allowed',
    );
    expect(() => normalizePositions({ '100': { x: Infinity, y: 0 } }, opts(true))).toThrow(
      'room 100: x must be a number',
    );
    expect(() => normalizePositions({ '100': { x: 0, y: MAX_CELL + 1 } }, opts(true))).toThrow(
      `room 100: y is outside ±${MAX_CELL}`,
    );
  });

  it('refuses more rooms than a layout may hold', () => {
    const many: Record<string, { x: number; y: number }> = {};
    for (let i = 0; i <= MAX_LAYOUT_ROOMS; i++) many[String(i)] = { x: i, y: 0 };
    expect(() => normalizePositions(many, opts(true))).toThrow(`a layout holds at most ${MAX_LAYOUT_ROOMS} rooms`);
  });
});
