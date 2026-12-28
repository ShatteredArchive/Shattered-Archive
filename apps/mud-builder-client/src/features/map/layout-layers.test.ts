import type { AreaMapRoom } from '../../api/client.js';
import { layoutArea } from './layout.js';
import {
  MAX_CELL,
  MAX_LAYOUT_ROOMS,
  dropCheck,
  dropReasonText,
  roundPosition,
  nearestFreeCell,
  normalizePositions,
  resolveLayout,
  toWholeCells,
} from './layout-layers.js';

const room = (vnum: number, exits: AreaMapRoom['exits'] = []): AreaMapRoom => ({
  vnum,
  name: `Room ${vnum}`,
  sectorType: 0,
  exits,
});
const exit = (door: number, toVnum: number, external?: { file: string; name: string }) => ({
  door,
  toVnum,
  locks: 0,
  ...(external ? { external } : {}),
});

/** 100 -east-> 101, and back. BFS puts 100 at (0,0) and 101 at (1,0). */
const pair = () => layoutArea([room(100, [exit(1, 101)]), room(101, [exit(3, 100)])]);
const at = (layout: { rooms: { vnum: number; x: number; y: number }[] }, vnum: number) => {
  const r = layout.rooms.find((x) => x.vnum === vnum);
  return r ? { x: r.x, y: r.y } : undefined;
};

describe('resolveLayout', () => {
  it('draws the seed when there are no layers', () => {
    const seed = pair();
    const out = resolveLayout(seed, null, null);
    expect(out.rooms.map((r) => [r.vnum, r.x, r.y])).toEqual([
      [100, 0, 0],
      [101, 1, 0],
    ]);
    expect(out.edges.map((e) => [e.fromVnum, e.from, e.to])).toEqual(seed.edges.map((e) => [e.fromVnum, e.from, e.to]));
    expect([out.minX, out.minY, out.width, out.height]).toEqual([0, 0, 2, 1]);
  });

  it('puts a personal position over a shared one over the seed', () => {
    const out = resolveLayout(pair(), { 100: { x: 4, y: 4 }, 101: { x: 6, y: 6 } }, { 101: { x: 9, y: 2 } });
    expect(at(out, 100)).toEqual({ x: 4, y: 4 });
    expect(at(out, 101)).toEqual({ x: 9, y: 2 });
  });

  it('moves a seed room to the nearest free cell when a placed room covers its spot', () => {
    const out = resolveLayout(pair(), null, { 101: { x: 0, y: 0 } });
    expect(at(out, 101)).toEqual({ x: 0, y: 0 });
    expect(at(out, 100)).toEqual({ x: -1, y: -1 });
  });

  it('moves a seed room when a free-placed room only overlaps its box', () => {
    const out = resolveLayout(pair(), null, { 101: { x: 0.5, y: 0 } });
    expect(at(out, 101)).toEqual({ x: 0.5, y: 0 });
    expect(at(out, 100)).not.toEqual({ x: 0, y: 0 });
  });

  it('keeps two free-placed rooms that sit just clear of each other', () => {
    const out = resolveLayout(pair(), null, { 100: { x: 0, y: 0 }, 101: { x: 0.9, y: 0 } });
    expect(at(out, 100)).toEqual({ x: 0, y: 0 });
    expect(at(out, 101)).toEqual({ x: 0.9, y: 0 });
  });

  it('makes edges follow their rooms in both directions', () => {
    const out = resolveLayout(pair(), null, { 101: { x: 5, y: 2 } });
    const forward = out.edges.find((e) => e.fromVnum === 100);
    const back = out.edges.find((e) => e.fromVnum === 101);
    expect(forward?.from).toEqual([0, 0]);
    expect(forward?.to).toEqual([5, 2]);
    expect(back?.from).toEqual([5, 2]);
    expect(back?.to).toEqual([0, 0]);
  });

  it('does not shift other rooms when one is moved left of the origin', () => {
    const out = resolveLayout(pair(), null, { 101: { x: -3, y: -3 } });
    expect(at(out, 100)).toEqual({ x: 0, y: 0 });
    expect(at(out, 101)).toEqual({ x: -3, y: -3 });
    expect([out.minX, out.minY, out.width, out.height]).toEqual([-3, -3, 4, 4]);
  });

  it('keeps a portal stub at its offset from its room and points the edge at it', () => {
    const seed = layoutArea([
      room(100, [exit(1, 101), exit(0, 500, { file: 'far.are', name: 'Far room' })]),
      room(101, [exit(3, 100)]),
    ]);
    const portal = seed.portals[0];
    const home = at(seed, 100) as { x: number; y: number };
    const out = resolveLayout(seed, null, { 100: { x: 6, y: 6 } });
    expect(out.portals[0].x).toBe(6 + (portal.x - home.x));
    expect(out.portals[0].y).toBe(6 + (portal.y - home.y));
    const external = out.edges.find((e) => e.kind === 'external');
    expect(external?.from).toEqual([6, 6]);
    expect(external?.to).toEqual([out.portals[0].x, out.portals[0].y]);
  });

  it('places several portal stubs in a fixed order whatever order the exits were listed in', () => {
    const far = { file: 'far.are', name: 'Far' };
    const seed = layoutArea([room(100, [exit(2, 501, far), exit(0, 500, far)])]);
    const out = resolveLayout(seed, null, { 100: { x: 3, y: 3 } });
    expect(out.portals.map((p) => p.id)).toEqual(['100:0', '100:2']);
    expect(out.portals.map((p) => [p.x, p.y])).toEqual([
      [3, 2],
      [3, 4],
    ]);
  });

  it('moves a portal stub off a spot a placed room covers', () => {
    const seed = layoutArea([
      room(100, [exit(1, 101), exit(0, 500, { file: 'far.are', name: 'Far' })]),
      room(101, [exit(3, 100)]),
    ]);
    const out = resolveLayout(seed, null, { 100: { x: 4, y: 4 }, 101: { x: 4, y: 3 } });
    expect(out.portals[0]).toMatchObject({ x: 3, y: 2 });
    expect(out.edges.find((e) => e.kind === 'external')?.to).toEqual([3, 2]);
  });

  it('ignores a position for a room the area does not have', () => {
    const out = resolveLayout(pair(), { 999: { x: 7, y: 7 } }, null);
    expect(out.rooms.map((r) => r.vnum)).toEqual([100, 101]);
  });

  it('is empty for an empty seed', () => {
    const out = resolveLayout(layoutArea([]), null, null);
    expect([out.rooms.length, out.width, out.height, out.minX, out.minY]).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('dropCheck', () => {
  const layout = () => resolveLayout(pair(), null, null);

  it('snaps to the nearest whole cell in snap mode', () => {
    expect(dropCheck(layout(), 100, { x: 2.4, y: 1.6 }, 'snap')).toEqual({ ok: true, position: { x: 2, y: 2 } });
  });

  it('keeps the spot at two decimals in free mode', () => {
    expect(dropCheck(layout(), 100, { x: 0.904, y: 2.001 }, 'free')).toEqual({ ok: true, position: { x: 0.9, y: 2 } });
  });

  it('refuses a cell another room holds', () => {
    expect(dropCheck(layout(), 100, { x: 1.2, y: 0.1 }, 'snap')).toEqual({ ok: false, reason: 'occupied' });
  });

  it('refuses a free spot that overlaps a room box, and accepts one just clear of it', () => {
    expect(dropCheck(layout(), 100, { x: 1.5, y: 0 }, 'free')).toEqual({ ok: false, reason: 'overlap' });
    expect(dropCheck(layout(), 100, { x: 1.9, y: 0 }, 'free')).toEqual({ ok: true, position: { x: 1.9, y: 0 } });
  });

  it('refuses a portal stub cell too', () => {
    const seed = layoutArea([room(100, [exit(0, 500, { file: 'far.are', name: 'Far' })]), room(101)]);
    const l = resolveLayout(seed, null, null);
    const stub = l.portals[0];
    expect(dropCheck(l, 101, { x: stub.x, y: stub.y }, 'snap')).toEqual({ ok: false, reason: 'occupied' });
  });

  it('refuses the cell the room is already on, and stages nothing', () => {
    expect(dropCheck(layout(), 100, { x: 0.3, y: -0.2 }, 'snap')).toEqual({ ok: false, reason: 'same' });
  });

  it('refuses a drop outside the limit and a non-finite one', () => {
    expect(dropCheck(layout(), 100, { x: MAX_CELL + 1, y: 0 }, 'snap')).toEqual({ ok: false, reason: 'bounds' });
    expect(dropCheck(layout(), 100, { x: 0, y: -(MAX_CELL + 1) }, 'free')).toEqual({ ok: false, reason: 'bounds' });
    expect(dropCheck(layout(), 100, { x: NaN, y: 0 }, 'snap')).toEqual({ ok: false, reason: 'bounds' });
    expect(dropCheck(layout(), 100, { x: MAX_CELL, y: MAX_CELL }, 'snap')).toEqual({
      ok: true,
      position: { x: MAX_CELL, y: MAX_CELL },
    });
  });

  it('says why in words for every reason', () => {
    expect(dropReasonText('occupied')).toMatch(/taken/);
    expect(dropReasonText('overlap')).toMatch(/overlaps/);
    expect(dropReasonText('bounds')).toMatch(/limit/);
    expect(dropReasonText('same')).toMatch(/already/);
  });
});

describe('nearestFreeCell', () => {
  it('returns the cell itself when free and the first free ring cell when not', () => {
    const l = resolveLayout(pair(), null, null);
    expect(nearestFreeCell(l, { x: 5, y: 5 })).toEqual({ x: 5, y: 5 });
    expect(nearestFreeCell(l, { x: 0, y: 0 })).toEqual({ x: -1, y: -1 });
  });

  it('never answers a cell past the map limit', () => {
    const l = resolveLayout(pair(), null, { 100: { x: MAX_CELL, y: MAX_CELL } });
    const free = nearestFreeCell(l, { x: MAX_CELL, y: MAX_CELL });
    expect(Math.abs(free.x)).toBeLessThanOrEqual(MAX_CELL);
    expect(Math.abs(free.y)).toBeLessThanOrEqual(MAX_CELL);
    expect(free).toEqual({ x: MAX_CELL - 1, y: MAX_CELL - 1 });
  });

  it('leaves the ignored room out of the search', () => {
    const l = resolveLayout(pair(), null, null);
    expect(nearestFreeCell(l, { x: 0, y: 0 }, 100)).toEqual({ x: 0, y: 0 });
  });
});

describe('toWholeCells', () => {
  it('keeps whole-cell rooms where they are and moves a rounding room off a taken cell', () => {
    const out = toWholeCells({ 1: { x: 0, y: 0 }, 2: { x: 0.4, y: 0.2 }, 3: { x: 2, y: 0 } });
    expect(out.positions).toEqual({ 1: { x: 0, y: 0 }, 2: { x: -1, y: -1 }, 3: { x: 2, y: 0 } });
    expect(out.rounded).toBe(1);
  });

  it('lets the lower room number keep a cell two rooms round to', () => {
    const out = toWholeCells({ 5: { x: 3.2, y: 3 }, 6: { x: 2.8, y: 3 } });
    expect(out.positions[5]).toEqual({ x: 3, y: 3 });
    expect(out.positions[6]).toEqual({ x: 2, y: 2 });
    expect(out.rounded).toBe(2);
  });

  it('counts nothing when every position is already whole and apart', () => {
    expect(toWholeCells({ 1: { x: 0, y: 0 }, 2: { x: 1, y: 0 } })).toEqual({
      positions: { 1: { x: 0, y: 0 }, 2: { x: 1, y: 0 } },
      rounded: 0,
    });
  });

  it('keeps a moved room inside the map limit', () => {
    const out = toWholeCells({ 1: { x: MAX_CELL, y: MAX_CELL }, 2: { x: MAX_CELL, y: MAX_CELL } });
    expect(out.positions[2]).toEqual({ x: MAX_CELL - 1, y: MAX_CELL - 1 });
  });

  it('moves the later of two rooms on the same whole cell', () => {
    const out = toWholeCells({ 1: { x: 0, y: 0 }, 2: { x: 0, y: 0 } });
    expect(out.positions[1]).toEqual({ x: 0, y: 0 });
    expect(out.positions[2]).toEqual({ x: -1, y: -1 });
    expect(out.rounded).toBe(1);
  });
});

describe('normalizePositions', () => {
  it('accepts whole numbers for the shared layer and keeps the values', () => {
    const out = normalizePositions({ 100: { x: 1, y: -2 } }, { whole: true });
    expect(out).toEqual({ ok: true, positions: { 100: { x: 1, y: -2 } }, dropped: [] });
  });

  it('refuses a fraction for the shared layer and more than two decimals for a personal one', () => {
    expect(normalizePositions({ 100: { x: 1.5, y: 0 } }, { whole: true })).toEqual({
      ok: false,
      error: 'room 100: x must be a whole number',
    });
    expect(normalizePositions({ 100: { x: 1.5, y: 0.25 } }, { whole: false }).ok).toBe(true);
    expect(normalizePositions({ 100: { x: 1.505, y: 0 } }, { whole: false })).toEqual({
      ok: false,
      error: 'room 100: x must be a number with at most two decimals',
    });
  });

  it('drops and lists room numbers the area does not have', () => {
    const out = normalizePositions(
      { 100: { x: 0, y: 0 }, 7: { x: 1, y: 1 }, 3: { x: 2, y: 2 } },
      { whole: true, validVnums: new Set([100]) },
    );
    expect(out).toEqual({ ok: true, positions: { 100: { x: 0, y: 0 } }, dropped: [3, 7] });
  });

  it('refuses anything else wrong with a specific message', () => {
    expect(normalizePositions([], { whole: true })).toEqual({
      ok: false,
      error: 'positions must be an object keyed by room number',
    });
    expect(normalizePositions(null, { whole: true }).ok).toBe(false);
    expect(normalizePositions({ abc: { x: 0, y: 0 } }, { whole: true })).toEqual({
      ok: false,
      error: '"abc" is not a room number',
    });
    expect(normalizePositions({ 1: 'x' }, { whole: true })).toEqual({
      ok: false,
      error: 'room 1: position must be { x, y }',
    });
    expect(normalizePositions({ 1: { x: 0, y: 0, z: 1 } }, { whole: true })).toEqual({
      ok: false,
      error: 'room 1: only x and y are allowed',
    });
    expect(normalizePositions({ 1: { x: '0', y: 0 } }, { whole: true })).toEqual({
      ok: false,
      error: 'room 1: x must be a number',
    });
    expect(normalizePositions({ 1: { x: NaN, y: 0 } }, { whole: true })).toEqual({
      ok: false,
      error: 'room 1: x must be a number',
    });
    expect(normalizePositions({ 1: { x: 0, y: MAX_CELL + 1 } }, { whole: true })).toEqual({
      ok: false,
      error: `room 1: y is outside ±${MAX_CELL}`,
    });
  });

  it('refuses more rooms than a layout may hold', () => {
    const many: Record<string, { x: number; y: number }> = {};
    for (let i = 0; i <= MAX_LAYOUT_ROOMS; i++) many[String(i)] = { x: i, y: 0 };
    expect(normalizePositions(many, { whole: true })).toEqual({
      ok: false,
      error: `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms`,
    });
  });
});

describe('roundPosition', () => {
  it('snaps to the nearest whole cell, or keeps two decimals when free', () => {
    expect(roundPosition({ x: 1.49, y: -2.5 }, 'snap')).toEqual({ x: 1, y: -2 });
    expect(roundPosition({ x: 1.5, y: 0.51 }, 'snap')).toEqual({ x: 2, y: 1 });
    expect(roundPosition({ x: 1.234, y: 0.004 }, 'free')).toEqual({ x: 1.23, y: 0 });
    expect(roundPosition({ x: 0.5, y: 3 }, 'free')).toEqual({ x: 0.5, y: 3 });
  });
});
