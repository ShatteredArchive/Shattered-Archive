import { clearStaged, restoreStaged, sessionIsDirty, type MapSession } from './map-session.js';

const session = (over: Partial<MapSession> = {}): MapSession => ({
  file: 'tiny.are',
  layoutChoice: 'mine',
  editMode: true,
  tool: 'move',
  snap: true,
  selectedVnum: 100,
  ops: [],
  posOps: [],
  frame: { view: { x: 10, y: 20, w: 300, h: 200 }, origin: { x: -1, y: 0 } },
  ...over,
});

describe('sessionIsDirty', () => {
  it('is false with no session and with nothing staged', () => {
    expect(sessionIsDirty(null)).toBe(false);
    expect(sessionIsDirty(session())).toBe(false);
  });

  it('is true with a staged exit change or a staged room move', () => {
    expect(sessionIsDirty(session({ ops: [{ op: 'addRoom', vnum: 102 }] }))).toBe(true);
    expect(sessionIsDirty(session({ posOps: [{ op: 'place', vnum: 100, x: 1, y: 1 }] }))).toBe(true);
  });
});

describe('clearStaged', () => {
  it('drops the staged work and edit mode but keeps the place on the map', () => {
    const s = session({ ops: [{ op: 'addRoom', vnum: 102 }], posOps: [{ op: 'place', vnum: 102, x: 0, y: 1 }] });
    const out = clearStaged(s);
    expect(out).toEqual({ ...s, editMode: false, ops: [], posOps: [] });
    expect(out.frame).toBe(s.frame);
    expect(s.ops).toHaveLength(1); // the input is not changed
  });
});

describe('restoreStaged', () => {
  it('keeps everything that names rooms still in the area', () => {
    const s = session({
      ops: [
        { op: 'addExit', from: 100, door: 1, to: 101, twoWay: true, locks: 0, key: 0 },
        { op: 'removeExit', from: 101, door: 3, alsoReverse: false },
      ],
      posOps: [{ op: 'place', vnum: 101, x: 2, y: 2 }],
    });
    expect(restoreStaged(s, [100, 101])).toEqual({ ops: s.ops, posOps: s.posOps, selectedVnum: 100, dropped: 0 });
  });

  it('counts a staged new room as present, with its move, its exits and its selection', () => {
    const s = session({
      selectedVnum: 102,
      ops: [
        { op: 'addRoom', vnum: 102 },
        { op: 'addExit', from: 100, door: 1, to: 102, twoWay: true, locks: 0, key: 0 },
      ],
      posOps: [{ op: 'place', vnum: 102, x: 0, y: 1 }],
    });
    const out = restoreStaged(s, [100]);
    expect(out.ops).toHaveLength(2);
    expect(out.posOps).toHaveLength(1);
    expect(out.selectedVnum).toBe(102);
    expect(out.dropped).toBe(0);
  });

  it('drops the exit changes and moves of a room that was deleted meanwhile, and the selection', () => {
    const s = session({
      ops: [
        { op: 'addExit', from: 100, door: 1, to: 101, twoWay: true, locks: 0, key: 0 },
        { op: 'updateExit', from: 101, door: 3, locks: 0, key: 0 },
        { op: 'removeExit', from: 100, door: 2, alsoReverse: false },
      ],
      posOps: [
        { op: 'place', vnum: 101, x: 2, y: 2 },
        { op: 'place', vnum: 100, x: 0, y: 3 },
      ],
      selectedVnum: 101,
    });
    const out = restoreStaged(s, [100]);
    expect(out.ops).toEqual([{ op: 'removeExit', from: 100, door: 2, alsoReverse: false }]);
    expect(out.posOps).toEqual([{ op: 'place', vnum: 100, x: 0, y: 3 }]);
    expect(out.selectedVnum).toBeNull();
    expect(out.dropped).toBe(3);
  });

  it('keeps no selection when none was made', () => {
    expect(restoreStaged(session({ selectedVnum: null }), [100]).selectedVnum).toBeNull();
  });
});
