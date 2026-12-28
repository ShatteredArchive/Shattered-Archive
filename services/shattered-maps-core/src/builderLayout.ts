import { cloneJson, type Coords, type MapFile, type Room } from './schema.js';

/**
 * The Builder's room layout file (`shattered-room-layout`, version 1): one Builder area's room positions as whole cells, written by the
 * MUD Builder's map and read here, so a layout drawn there reaches the world map. `applyBuilderLayout` sets the `coords` of the live rooms
 * the file names, matching on the game's room number (`vnum`), never creating or removing a room. `layoutFileFromMap` is the way back: an
 * area of a map written as the same kind of file.
 *
 * Two readers, one format (HANDOFF-01): the Builder has its own hand-written reader (apps/mud-builder-client features/map/layout-file.ts)
 * and `builder-layout.golden.json` is the same text in both packages. Both readers' tests parse it, and a test here compares the two
 * copies, so a limit or a message changed on one side fails the other's test.
 */

export const BUILDER_LAYOUT_FORMAT = 'shattered-room-layout';
export const BUILDER_LAYOUT_VERSION = 1;
/** The largest cell a layout may name, and the most rooms one file holds (the same limits as the Builder's reader). */
export const MAX_LAYOUT_CELL = 100_000;
export const MAX_LAYOUT_ROOMS = 5000;

export interface BuilderLayout {
  /** The Builder area file the positions belong to, e.g. `tiny.are`. */
  area: string;
  /** Room number -> cell. */
  positions: Record<number, { x: number; y: number }>;
}

export type ParseBuilderLayoutResult = { ok: true; layout: BuilderLayout } | { ok: false; error: string };

const AREA_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads layout file text. Never throws: a refusal says what is wrong and nothing is applied. */
export function parseBuilderLayout(text: string): ParseBuilderLayoutResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'the file is not valid JSON' };
  }
  if (!isRecord(raw) || raw.format !== BUILDER_LAYOUT_FORMAT)
    return { ok: false, error: `not a ${BUILDER_LAYOUT_FORMAT} file` };
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1)
    return { ok: false, error: 'the file has no valid version' };
  if (raw.version > BUILDER_LAYOUT_VERSION)
    return {
      ok: false,
      error: `the file is version ${raw.version}, newer than the version ${BUILDER_LAYOUT_VERSION} this tool reads`,
    };
  const unknown = Object.keys(raw).find((k) => !['format', 'version', 'area', 'rooms'].includes(k));
  if (unknown !== undefined) return { ok: false, error: `unknown field ${JSON.stringify(unknown)}` };
  if (typeof raw.area !== 'string' || !AREA_NAME.test(raw.area))
    return { ok: false, error: 'the area name is missing or not a file name' };
  if (!Array.isArray(raw.rooms)) return { ok: false, error: 'rooms must be a list' };
  if (raw.rooms.length > MAX_LAYOUT_ROOMS)
    return { ok: false, error: `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms` };
  const positions: BuilderLayout['positions'] = {};
  for (const entry of raw.rooms as unknown[]) {
    if (!isRecord(entry)) return { ok: false, error: 'every room must be { vnum, x, y }' };
    const extra = Object.keys(entry).find((k) => k !== 'vnum' && k !== 'x' && k !== 'y');
    if (extra !== undefined) return { ok: false, error: `unknown field ${JSON.stringify(extra)} in a room` };
    const { vnum, x, y } = entry;
    if (typeof vnum !== 'number' || !Number.isInteger(vnum) || vnum < 0 || vnum > 999_999_999)
      return { ok: false, error: `${JSON.stringify(vnum)} is not a room number` };
    if (vnum in positions) return { ok: false, error: `room ${vnum} appears twice` };
    for (const [axis, n] of [
      ['x', x],
      ['y', y],
    ] as const) {
      if (typeof n !== 'number' || !Number.isInteger(n))
        return { ok: false, error: `room ${vnum}: ${axis} must be a whole number` };
      if (Math.abs(n) > MAX_LAYOUT_CELL)
        return { ok: false, error: `room ${vnum}: ${axis} is outside ±${MAX_LAYOUT_CELL}` };
    }
    positions[vnum] = { x: x as number, y: y as number };
  }
  return { ok: true, layout: { area: raw.area, positions } };
}

/** The file text for positions: rooms in room-number order, a fixed layout, a trailing newline (the Builder writes the same text). */
export function makeBuilderLayoutText(area: string, positions: BuilderLayout['positions']): string {
  const rows = Object.keys(positions)
    .map(Number)
    .sort((a, b) => a - b)
    .map((vnum) => {
      const { x, y } = positions[vnum];
      if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error(`room ${vnum} is not on a whole cell`);
      return `    { "vnum": ${vnum}, "x": ${x}, "y": ${y} }`;
    });
  const rooms = rows.length === 0 ? '[]' : `[\n${rows.join(',\n')}\n  ]`;
  return `{\n  "format": ${JSON.stringify(BUILDER_LAYOUT_FORMAT)},\n  "version": ${BUILDER_LAYOUT_VERSION},\n  "area": ${JSON.stringify(area)},\n  "rooms": ${rooms}\n}\n`;
}

export interface ApplyLayoutReport {
  area: string;
  /** Rooms the file names. */
  named: number;
  /** Live rooms whose position was set or changed. */
  placed: number;
  /** Matched rooms that already stood on the named cell. */
  unchanged: number;
  /** Room numbers the file names that no live room of the map has. */
  unmatched: number[];
  /** Room numbers that more than one live room has: none of them is moved. */
  ambiguous: number[];
  /** Ids of the map areas that had a room placed. */
  areas: string[];
}

/**
 * Sets `coords.x` and `coords.y` of the live rooms the layout names, matched on `vnum`. A room's `z` (its floor) is kept, as is every room the
 * file does not name. A room number that matches no live room, or more than one, is listed and skipped. No room, link or area is added or
 * removed. The input map is not changed.
 */
export function applyBuilderLayout(map: MapFile, layout: BuilderLayout): { map: MapFile; report: ApplyLayoutReport } {
  const out = cloneJson(map);
  const byVnum = new Map<number, { room: Room; area: string }[]>();
  for (const continent of out.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) {
          if (room.aliasOf !== undefined || room.vnum === undefined) continue;
          const list = byVnum.get(room.vnum) ?? [];
          list.push({ room, area: area.id });
          byVnum.set(room.vnum, list);
        }
  const report: ApplyLayoutReport = {
    area: layout.area,
    named: 0,
    placed: 0,
    unchanged: 0,
    unmatched: [],
    ambiguous: [],
    areas: [],
  };
  const touched = new Set<string>();
  for (const key of Object.keys(layout.positions)
    .map(Number)
    .sort((a, b) => a - b)) {
    report.named += 1;
    const found = byVnum.get(key) ?? [];
    if (found.length === 0) {
      report.unmatched.push(key);
      continue;
    }
    if (found.length > 1) {
      report.ambiguous.push(key);
      continue;
    }
    const { room, area } = found[0];
    const { x, y } = layout.positions[key];
    if (room.coords !== undefined && room.coords.x === x && room.coords.y === y) {
      report.unchanged += 1;
      continue;
    }
    const coords: Coords = { x, y };
    if (room.coords?.z !== undefined) coords.z = room.coords.z;
    room.coords = coords;
    report.placed += 1;
    touched.add(area);
  }
  report.areas = [...touched].sort();
  return { map: out, report };
}

export interface LayoutFromMap {
  /** The file text, or null when the area has no room to write. */
  text: string | null;
  /** Rooms written. */
  rooms: number;
  /** Live rooms left out because they have no room number or no position yet, or a position the file cannot hold. */
  skipped: number;
  /** Rooms written on a rounded cell (the map's coordinates are not required to be whole). */
  rounded: number;
}

/** One area of a map as a layout file named `areaFile` (a Builder file name): the live rooms that have both a room number and a position. */
export function layoutFileFromMap(map: MapFile, areaId: string, areaFile: string): LayoutFromMap {
  if (!AREA_NAME.test(areaFile)) throw new Error(`${JSON.stringify(areaFile)} is not a file name`);
  const positions: BuilderLayout['positions'] = {};
  let skipped = 0;
  let rounded = 0;
  for (const continent of map.continents)
    for (const area of continent.areas) {
      if (area.id !== areaId) continue;
      for (const subzone of area.subzones)
        for (const room of subzone.rooms) {
          if (room.aliasOf !== undefined) continue;
          if (room.vnum === undefined || room.coords === undefined || room.vnum in positions) {
            skipped += 1;
            continue;
          }
          const x = Math.round(room.coords.x);
          const y = Math.round(room.coords.y);
          if (
            Math.abs(x) > MAX_LAYOUT_CELL ||
            Math.abs(y) > MAX_LAYOUT_CELL ||
            Object.keys(positions).length >= MAX_LAYOUT_ROOMS
          ) {
            skipped += 1;
            continue;
          }
          if (x !== room.coords.x || y !== room.coords.y) rounded += 1;
          positions[room.vnum] = { x, y };
        }
    }
  const rooms = Object.keys(positions).length;
  return { text: rooms === 0 ? null : makeBuilderLayoutText(areaFile, positions), rooms, skipped, rounded };
}
