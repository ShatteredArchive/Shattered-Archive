import type { AreaLayout, LayoutEdge, PlacedPortal, PlacedRoom } from './layout.js';

/**
 * AI-ANNOTATION
 * @ai-summary Pure rules for where a room is drawn on the area map once positions can come from
 *   layers: resolveLayout puts a personal position over a shared one over the BFS seed that
 *   layoutArea computes, dropCheck judges a drag-and-drop (occupied, overlap, bounds, same place),
 *   toWholeCells rounds free positions to whole cells for the shared layer, normalizePositions is
 *   the one reader of a stored positions object.
 * @ai-public Position, RoomPositions, ResolvedLayout, GRID, resolveLayout, dropCheck, roundPosition, dropReasonText,
 *   nearestFreeCell, toWholeCells, normalizePositions, MAX_CELL, MAX_LAYOUT_ROOMS
 * @ai-notes The layers are an overlay on the map only: the .are file never holds a position. A
 *   resolved layout is NOT normalised to a (0,0) origin (layoutArea's is), so moving a room left
 *   of the others does not shift every other room on screen (POINTER-04). The limits here are the
 *   same numbers as the server's map-layout-store and shattered-maps-core's builderLayout
 *   (HANDOFF-01): change them together.
 */

export interface Position {
  x: number;
  y: number;
}

/** Room number to position. Shared layers hold whole cells, personal ones at most two decimals. */
export type RoomPositions = Record<number, Position>;

/** Cell and box sizes of the map, in SVG units (MapPage draws a room box NODE_W by NODE_H inside a CELL_W by CELL_H cell). */
export const GRID = { cellW: 170, cellH: 100, nodeW: 140, nodeH: 56, pad: 40 } as const;

/** Largest cell coordinate either way (the neutral map's `maxCoord`). */
export const MAX_CELL = 100_000;
/** Most rooms one layout holds. */
export const MAX_LAYOUT_ROOMS = 5000;

/** Two boxes overlap when their centres are closer than this in cell units. */
const OVERLAP_X = GRID.nodeW / GRID.cellW;
const OVERLAP_Y = GRID.nodeH / GRID.cellH;
const EPS = 1e-9;

export interface ResolvedLayout extends AreaLayout {
  /** Smallest x and y of any room or portal; the drawing's origin when it frames the whole map. */
  minX: number;
  minY: number;
}

export type DropReason = 'same' | 'occupied' | 'overlap' | 'bounds';

export type DropCheck = { ok: true; position: Position } | { ok: false; reason: DropReason };

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Where a drop at `at` lands: the nearest whole cell when snapping, else the spot at two decimals. */
export function roundPosition(at: Position, mode: 'snap' | 'free'): Position {
  return mode === 'snap' ? { x: Math.round(at.x), y: Math.round(at.y) } : { x: round2(at.x), y: round2(at.y) };
}
const cellKey = (x: number, y: number): string => `${x},${y}`;
const near = (a: Position, b: Position): boolean => Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
const boxesOverlap = (a: Position, b: Position): boolean =>
  Math.abs(a.x - b.x) < OVERLAP_X - EPS && Math.abs(a.y - b.y) < OVERLAP_Y - EPS;

/** Bucketed set of placed boxes, so "does this spot fit" looks at nine buckets, not at every room. */
class Occupancy {
  private readonly buckets = new Map<string, Position[]>();

  add(p: Position): void {
    const key = cellKey(Math.floor(p.x), Math.floor(p.y));
    const list = this.buckets.get(key);
    if (list) list.push(p);
    else this.buckets.set(key, [p]);
  }

  /** Every placed box that overlaps a box at `p`. */
  hits(p: Position): Position[] {
    const bx = Math.floor(p.x);
    const by = Math.floor(p.y);
    const out: Position[] = [];
    for (let x = bx - 1; x <= bx + 1; x++)
      for (let y = by - 1; y <= by + 1; y++)
        for (const other of this.buckets.get(cellKey(x, y)) ?? []) if (boxesOverlap(p, other)) out.push(other);
    return out;
  }

  fits(p: Position): boolean {
    return this.hits(p).length === 0;
  }

  /** First whole cell around `from` (the cell itself first, then ring by ring, rows then columns) where a box fits. */
  nearestFree(from: Position): Position {
    const cx = Math.round(from.x);
    const cy = Math.round(from.y);
    // A layout holds at most MAX_LAYOUT_ROOMS boxes, so a free cell turns up within a few dozen rings.
    for (let r = 0; ; r++) {
      for (let y = Math.max(cy - r, -MAX_CELL); y <= Math.min(cy + r, MAX_CELL); y++) {
        for (let x = Math.max(cx - r, -MAX_CELL); x <= Math.min(cx + r, MAX_CELL); x++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
          if (this.fits({ x, y })) return { x, y };
        }
      }
    }
  }
}

/**
 * The layout the map draws: each room at its personal position, else its shared one, else where the seed (layoutArea) put it. A seed room
 * whose spot a placed room now covers moves to the nearest free cell (lowest room number first); portal stubs keep their offset from
 * their room and are moved the same way. Edges follow their rooms. Not normalised to a (0,0) origin.
 */
export function resolveLayout(
  seed: AreaLayout,
  shared: RoomPositions | null,
  personal: RoomPositions | null,
): ResolvedLayout {
  const rooms = [...seed.rooms].sort((a, b) => a.vnum - b.vnum);
  const seedPos = new Map<number, Position>(rooms.map((r) => [r.vnum, { x: r.x, y: r.y }]));
  const pos = new Map<number, Position>();
  const occ = new Occupancy();

  const pinned = new Set<number>();
  for (const room of rooms) {
    const p = personal?.[room.vnum] ?? shared?.[room.vnum];
    if (!p) continue;
    pinned.add(room.vnum);
    pos.set(room.vnum, { x: p.x, y: p.y });
    occ.add({ x: p.x, y: p.y });
  }
  for (const room of rooms) {
    if (pinned.has(room.vnum)) continue;
    const want = seedPos.get(room.vnum) as Position;
    const at = occ.fits(want) ? want : occ.nearestFree(want);
    pos.set(room.vnum, { x: at.x, y: at.y });
    occ.add(at);
  }

  const portals: PlacedPortal[] = [...seed.portals]
    .sort((a, b) => (a.id < b.id ? -1 : 1)) // ids are unique
    .map((portal) => {
      // A stub always belongs to a room of the same seed (layoutArea makes it from that room's exit).
      const home = seedPos.get(portal.fromVnum) as Position;
      const now = pos.get(portal.fromVnum) as Position;
      const want = { x: now.x + (portal.x - home.x), y: now.y + (portal.y - home.y) };
      const at = occ.fits(want) ? want : occ.nearestFree(want);
      occ.add(at);
      return { ...portal, x: at.x, y: at.y };
    });

  const roomAtSeed = new Map<string, number>(seed.rooms.map((r) => [cellKey(r.x, r.y), r.vnum]));
  const portalAtSeed = new Map<string, string>(seed.portals.map((p) => [cellKey(p.x, p.y), p.id]));
  const portalById = new Map(portals.map((p) => [p.id, p]));
  const edges: LayoutEdge[] = seed.edges.map((edge) => {
    // An edge ends at the room or the stub that sat in its `to` cell in the seed; both always exist there.
    const from = pos.get(edge.fromVnum) as Position;
    const key = cellKey(edge.to[0], edge.to[1]);
    const roomVnum = edge.kind === 'external' ? undefined : roomAtSeed.get(key);
    const to = (
      roomVnum !== undefined ? pos.get(roomVnum) : portalById.get(portalAtSeed.get(key) as string)
    ) as Position;
    return { ...edge, from: [from.x, from.y], to: [to.x, to.y] };
  });

  const placedRooms: PlacedRoom[] = rooms.map((r) => {
    const p = pos.get(r.vnum) as Position;
    return { ...r, x: p.x, y: p.y };
  });

  const xs = [...placedRooms.map((r) => r.x), ...portals.map((p) => p.x)];
  const ys = [...placedRooms.map((r) => r.y), ...portals.map((p) => p.y)];
  const minX = xs.length > 0 ? Math.min(...xs) : 0;
  const minY = ys.length > 0 ? Math.min(...ys) : 0;
  return {
    rooms: placedRooms,
    portals,
    edges,
    minX,
    minY,
    width: xs.length > 0 ? Math.max(...xs) - minX + 1 : 0,
    height: ys.length > 0 ? Math.max(...ys) - minY + 1 : 0,
  };
}

/**
 * Judges dropping room `vnum` at `at`. In snap mode the drop goes to the nearest whole cell, in free mode to the spot at two decimals.
 * Refused when it is outside the map limit, where the room already is, or on top of another room or portal stub (POINTER-05).
 */
export function dropCheck(layout: AreaLayout, vnum: number, at: Position, mode: 'snap' | 'free'): DropCheck {
  if (!Number.isFinite(at.x) || !Number.isFinite(at.y)) return { ok: false, reason: 'bounds' };
  const target = roundPosition(at, mode);
  if (Math.abs(target.x) > MAX_CELL || Math.abs(target.y) > MAX_CELL) return { ok: false, reason: 'bounds' };
  const self = layout.rooms.find((r) => r.vnum === vnum);
  if (self && near(self, target)) return { ok: false, reason: 'same' };
  const occ = new Occupancy();
  for (const r of layout.rooms) if (r.vnum !== vnum) occ.add({ x: r.x, y: r.y });
  for (const p of layout.portals) occ.add({ x: p.x, y: p.y });
  const hits = occ.hits(target);
  if (hits.length === 0) return { ok: true, position: target };
  return { ok: false, reason: hits.some((h) => near(h, target)) ? 'occupied' : 'overlap' };
}

/** The words shown when a drop is refused. */
export function dropReasonText(reason: DropReason): string {
  switch (reason) {
    case 'occupied':
      return 'That cell is taken.';
    case 'overlap':
      return 'That spot overlaps another room.';
    case 'bounds':
      return 'That is outside the map limit.';
    case 'same':
      return 'The room is already there.';
  }
}

/** The whole cell nearest to `near` where a room box fits among the rooms and stubs of `layout` (the room `ignoreVnum` is left out). */
export function nearestFreeCell(layout: AreaLayout, from: Position, ignoreVnum?: number): Position {
  const occ = new Occupancy();
  for (const r of layout.rooms) if (r.vnum !== ignoreVnum) occ.add({ x: r.x, y: r.y });
  for (const p of layout.portals) occ.add({ x: p.x, y: p.y });
  return occ.nearestFree(from);
}

/**
 * Rounds every position to a whole cell, for the shared layer. Rooms already on a whole cell keep it (the lowest room number when two
 * share one); the others take their rounded cell, or the nearest free one, lowest room number first. `rounded` counts the rooms that moved.
 */
export function toWholeCells(positions: RoomPositions): { positions: RoomPositions; rounded: number } {
  const vnums = Object.keys(positions)
    .map(Number)
    .sort((a, b) => a - b);
  const taken = new Set<string>();
  const out: RoomPositions = {};
  let rounded = 0;
  const free = (x: number, y: number): [number, number] => {
    for (let r = 0; ; r++)
      for (let yy = Math.max(y - r, -MAX_CELL); yy <= Math.min(y + r, MAX_CELL); yy++)
        for (let xx = Math.max(x - r, -MAX_CELL); xx <= Math.min(x + r, MAX_CELL); xx++) {
          if (Math.max(Math.abs(xx - x), Math.abs(yy - y)) !== r) continue;
          if (!taken.has(cellKey(xx, yy))) return [xx, yy];
        }
  };
  const place = (vnum: number, x: number, y: number): void => {
    const from = positions[vnum];
    const [cx, cy] = taken.has(cellKey(x, y)) ? free(x, y) : [x, y];
    taken.add(cellKey(cx, cy));
    out[vnum] = { x: cx, y: cy };
    if (!near(from, { x: cx, y: cy })) rounded += 1;
  };
  const whole = (n: number): boolean => Math.abs(n - Math.round(n)) < EPS;
  for (const v of vnums)
    if (whole(positions[v].x) && whole(positions[v].y))
      place(v, Math.round(positions[v].x), Math.round(positions[v].y));
  for (const v of vnums) if (!(v in out)) place(v, Math.round(positions[v].x), Math.round(positions[v].y));
  return { positions: out, rounded };
}

export type NormalizeResult = { ok: true; positions: RoomPositions; dropped: number[] } | { ok: false; error: string };

/**
 * The one reader of a stored positions object (`{ "<room number>": { x, y } }`): the Builder's own layers, an imported layout file and a
 * server answer all pass through it (SETTINGS-04). Whole numbers only when `whole` (the shared layer), else at most two decimals. A
 * room number that is not in `validVnums` is dropped and listed, never kept (CLOUDSYNC-03). Anything else wrong refuses the whole object.
 */
export function normalizePositions(
  input: unknown,
  opts: { whole: boolean; validVnums?: ReadonlySet<number> | null },
): NormalizeResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return { ok: false, error: 'positions must be an object keyed by room number' };
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_LAYOUT_ROOMS)
    return { ok: false, error: `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms` };
  const positions: RoomPositions = {};
  const dropped: number[] = [];
  for (const [key, value] of entries) {
    if (!/^\d{1,9}$/.test(key)) return { ok: false, error: `${JSON.stringify(key)} is not a room number` };
    const vnum = Number(key);
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return { ok: false, error: `room ${vnum}: position must be { x, y }` };
    const entry = value as Record<string, unknown>;
    if (Object.keys(entry).some((k) => k !== 'x' && k !== 'y'))
      return { ok: false, error: `room ${vnum}: only x and y are allowed` };
    for (const axis of ['x', 'y'] as const) {
      const n = entry[axis];
      if (typeof n !== 'number' || !Number.isFinite(n))
        return { ok: false, error: `room ${vnum}: ${axis} must be a number` };
      if (Math.abs(n) > MAX_CELL) return { ok: false, error: `room ${vnum}: ${axis} is outside ±${MAX_CELL}` };
      if (opts.whole ? !Number.isInteger(n) : Math.abs(n * 100 - Math.round(n * 100)) > 1e-6)
        return {
          ok: false,
          error: `room ${vnum}: ${axis} must be ${opts.whole ? 'a whole number' : 'a number with at most two decimals'}`,
        };
    }
    if (opts.validVnums && !opts.validVnums.has(vnum)) {
      dropped.push(vnum);
      continue;
    }
    positions[vnum] = { x: entry.x as number, y: entry.y as number };
  }
  return { ok: true, positions, dropped: dropped.sort((a, b) => a - b) };
}
