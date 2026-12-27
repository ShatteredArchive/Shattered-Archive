import { cloneJson, LIMITS, roundPosition, tooClose, type AreaPlacement, type Coords, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';

/**
 * Arranging the audited map: moving a continent on the world, an area on its continent, a subzone's block of rooms or a single room, on whole cells
 * (`snap`, the default) or, when the host allows free placement, on any position of two decimals (`free`); rooms of one floor stay half a cell apart.
 * Pure functions over a map; the store (store.ts) decides what to log and what can be undone. Nothing here adds or removes a room, link, area or
 * subzone: only `placement` of continents and areas and `coords.x` / `coords.y` of rooms change, and a room's floor is kept.
 *
 * The seed (the layout before the first move) is not a second copy of the map. Each thing that was moved keeps the value it had before its first
 * move in a `PositionSnapshot`, so Reset needs no file, the snapshot survives a reload at the size of what was moved, and the seed map itself can be
 * rebuilt for the layout file (`seedOf`). Absent and `null` are one value here: "no placement" / "no position".
 */

export type ArrangeLevel = 'continent' | 'area' | 'subzone' | 'room';

export interface ArrangeTarget {
  level: ArrangeLevel;
  id: string;
}

export type MoveOutcome = { ok: true; map: MapFile } | { ok: false; reason: string };

/** Values by id; `null` means the thing had no placement (or no position). */
export interface PositionSnapshot {
  continents: Record<string, AreaPlacement | null>;
  areas: Record<string, AreaPlacement | null>;
  rooms: Record<string, Coords | null>;
}

export const emptySnapshot = (): PositionSnapshot => ({ continents: {}, areas: {}, rooms: {} });

export const isEmptySnapshot = (s: PositionSnapshot): boolean =>
  Object.keys(s.continents).length + Object.keys(s.areas).length + Object.keys(s.rooms).length === 0;

/** How a drop lands: on the nearest whole cell, or on the nearest hundredth of a cell (free placement). */
export type LandMode = 'snap' | 'free';

/** Whole cells: a drag lands on the nearest one. */
export const snap = (value: number): number => Math.round(value);

/** Where a value lands in a mode; never `-0`. */
export const land = (value: number, mode: LandMode): number => (mode === 'free' ? roundPosition(value) : snap(value) + 0);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const live = (rooms: readonly Room[]): Room[] => rooms.filter((r) => r.aliasOf === undefined);
const inGrid = (n: number): boolean => Number.isFinite(n) && Math.abs(n) <= LIMITS.maxCoord;
const refuse = (reason: string): MoveOutcome => ({ ok: false, reason });

/** `x`, `y` landed in the mode, or a refusal when they are outside the grid the map can hold. */
function cellOf(x: number, y: number, mode: LandMode): { x: number; y: number } | string {
  const cell = { x: land(x, mode), y: land(y, mode) };
  return inGrid(cell.x) && inGrid(cell.y) ? cell : 'That is outside the grid the map can hold.';
}

/** The key of a room's cell on its floor. */
const key = (c: Coords): string => `${c.x},${c.y},${c.z ?? 0}`;

/** The width and height of the box the placed areas span, or nothing when none is placed. */
function spanOfAreas(areas: readonly { placement: { x: number; y: number; w?: number; h?: number } | null }[]): { w?: number; h?: number } {
  const placed = areas.flatMap((a) => (a.placement ? [a.placement] : []));
  if (placed.length === 0) return {};
  const w = Math.max(...placed.map((p) => p.x + (p.w ?? 1))) - Math.min(...placed.map((p) => p.x));
  const h = Math.max(...placed.map((p) => p.y + (p.h ?? 1))) - Math.min(...placed.map((p) => p.y));
  return { w, h };
}

/**
 * Moves one thing to a cell and returns the new map (the input is not changed). A continent or an area takes the cell as its corner and keeps its
 * size; a subzone's block (its live rooms that have a position) moves so that its top-left corner is on the cell; a room goes to the cell on its own
 * floor. A room, or part of a block, that would land within half a cell of another live room of the area on that floor (the same cell included) is
 * refused (POINTER-05): the seed has overlaps of its own, but a move never makes a new one. A box (continent or area) is never refused for overlap.
 */
export function moveTarget(map: MapFile, target: ArrangeTarget, x: number, y: number, mode: LandMode = 'snap'): MoveOutcome {
  const cell = cellOf(x, y, mode);
  if (typeof cell === 'string') return refuse(cell);
  const out = cloneJson(map);
  if (target.level === 'continent' || target.level === 'area') {
    const owner =
      target.level === 'continent'
        ? out.continents.find((c) => c.id === target.id)
        : out.continents.flatMap((c) => c.areas).find((a) => a.id === target.id);
    if (!owner) return refuse(`There is no ${target.level} ${target.id} in the map.`);
    // a continent that has no place yet gets a first box as large as the box its placed areas span (the world picture draws a box, not a dot)
    const first = !owner.placement && 'areas' in owner ? spanOfAreas(owner.areas) : {};
    owner.placement = { ...first, ...(owner.placement ?? {}), ...cell };
    return { ok: true, map: out };
  }
  for (const continent of out.continents)
    for (const area of continent.areas) {
      const subzone = target.level === 'subzone' ? area.subzones.find((s) => s.id === target.id) : undefined;
      const room = target.level === 'room' ? area.subzones.flatMap((s) => live(s.rooms)).find((r) => r.id === target.id) : undefined;
      if (!subzone && !room) continue;
      const members = subzone ? live(subzone.rooms).filter((r) => r.coords !== undefined) : [room as Room];
      if (members.length === 0) return refuse('This part has no placed rooms to move.');
      const placed = members.filter((r) => r.coords !== undefined);
      const dx = subzone ? roundPosition(cell.x - Math.min(...placed.map((r) => (r.coords as Coords).x))) : 0;
      const dy = subzone ? roundPosition(cell.y - Math.min(...placed.map((r) => (r.coords as Coords).y))) : 0;
      const moving = new Set(members.map((r) => r.id));
      const others = area.subzones.flatMap((s) => live(s.rooms)).filter((r) => r.coords !== undefined && !moving.has(r.id)).map((r) => r.coords as Coords);
      const near = (c: Coords): Coords | undefined => others.find((o) => (o.z ?? 0) === (c.z ?? 0) && tooClose(o, c));
      for (const r of members) {
        const at = r.coords as Coords | undefined;
        const next: Coords = subzone
          ? { ...(at as Coords), x: roundPosition((at as Coords).x + dx), y: roundPosition((at as Coords).y + dy) }
          : { ...at, x: cell.x, y: cell.y };
        // a room that stays where it is is never refused: the seed has overlaps of its own
        const crowd = at === undefined || key(next) !== key(at) ? near(next) : undefined;
        if (crowd) {
          const same = key(crowd) === key(next);
          if (subzone) return refuse(same ? 'Part of it would land on a taken cell.' : 'Part of it would land within half a cell of another room.');
          return refuse(same ? 'That cell is taken.' : 'That is within half a cell of another room.');
        }
        r.coords = next;
      }
      return { ok: true, map: out };
    }
  return refuse(`There is no ${target.level} ${target.id} in the map.`);
}

/** What changed between two maps with the same things in them, as the values `before` had: the way back for a move. */
export function diffPositions(before: MapFile, after: MapFile): PositionSnapshot {
  const out = emptySnapshot();
  const now = {
    continents: new Map(after.continents.map((c) => [c.id, c.placement] as const)),
    areas: new Map(after.continents.flatMap((c) => c.areas).map((a) => [a.id, a.placement] as const)),
    rooms: new Map(after.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms))).map((r) => [r.id, r.coords] as const)),
  };
  for (const c of before.continents) {
    if (now.continents.has(c.id) && !same(c.placement, now.continents.get(c.id))) out.continents[c.id] = c.placement ?? null;
    for (const a of c.areas) {
      if (now.areas.has(a.id) && !same(a.placement, now.areas.get(a.id))) out.areas[a.id] = a.placement;
      for (const s of a.subzones)
        for (const r of s.rooms) if (now.rooms.has(r.id) && !same(r.coords, now.rooms.get(r.id))) out.rooms[r.id] = r.coords ?? null;
    }
  }
  return out;
}

/** A copy of the map with the snapshot's values put back (a `null` is "none": no placement on a continent, no position on a room). */
export function restorePositions(map: MapFile, snapshot: PositionSnapshot): MapFile {
  const out = cloneJson(map);
  for (const continent of out.continents) {
    if (continent.id in snapshot.continents) {
      const value = snapshot.continents[continent.id];
      if (value === null) delete continent.placement;
      else continent.placement = value;
    }
    for (const area of continent.areas) {
      if (area.id in snapshot.areas) area.placement = snapshot.areas[area.id];
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) {
          if (!(room.id in snapshot.rooms)) continue;
          const value = snapshot.rooms[room.id];
          if (value === null) delete room.coords;
          else room.coords = value;
        }
    }
  }
  return out;
}

/** `into` with every entry of `more` it does not have yet: the first value a thing had is the seed, later moves never replace it. */
export function mergeSeed(into: PositionSnapshot, more: PositionSnapshot): PositionSnapshot {
  return {
    continents: { ...more.continents, ...into.continents },
    areas: { ...more.areas, ...into.areas },
    rooms: { ...more.rooms, ...into.rooms },
  };
}

/** The part of the seed snapshot that belongs to one thing: itself, or for a subzone every room of it. */
export function seedOfTarget(map: MapFile, seed: PositionSnapshot, target: ArrangeTarget): PositionSnapshot {
  const out = emptySnapshot();
  if (target.level === 'continent' && target.id in seed.continents) out.continents[target.id] = seed.continents[target.id];
  if (target.level === 'area' && target.id in seed.areas) out.areas[target.id] = seed.areas[target.id];
  if (target.level === 'room' && target.id in seed.rooms) out.rooms[target.id] = seed.rooms[target.id];
  if (target.level === 'subzone')
    for (const continent of map.continents)
      for (const area of continent.areas)
        for (const subzone of area.subzones)
          if (subzone.id === target.id) for (const room of subzone.rooms) if (room.id in seed.rooms) out.rooms[room.id] = seed.rooms[room.id];
  return out;
}

/** The seed map: the arranged map with every moved thing back where it started. */
export const seedOf = (arranged: MapFile, seed: PositionSnapshot): MapFile => restorePositions(arranged, seed);

/** The ids of the rooms a snapshot holds. */
export const roomIdsOf = (s: PositionSnapshot): string[] => Object.keys(s.rooms);
