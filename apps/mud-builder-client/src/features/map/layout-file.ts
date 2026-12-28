import { MAX_CELL, MAX_LAYOUT_ROOMS, type RoomPositions } from './layout-layers.js';

/**
 * AI-ANNOTATION
 * @ai-summary The layout file the Builder exports and imports (`shattered-room-layout`, version 1):
 *   one area's room positions as whole cells, the hand-off to the Mapper and the world-map pipeline.
 * @ai-public LAYOUT_FORMAT, LAYOUT_VERSION, LayoutFile, parseLayoutFile, makeLayoutFile
 * @ai-notes Read in two places with separate hand-written readers: here and in
 *   shattered-maps-core's builderLayout (HANDOFF-01). layout-file.golden.json is the same text in both
 *   packages and both readers' tests parse it, so a limit changed on one side fails the other's test.
 *   Strict: an unknown field, a fraction, a duplicate room number or a higher version is refused.
 */

export const LAYOUT_FORMAT = 'shattered-room-layout';
export const LAYOUT_VERSION = 1;

export interface LayoutFile {
  /** The area file the positions belong to, e.g. `tiny.are`. */
  area: string;
  positions: RoomPositions;
}

export type ParseLayoutResult = { ok: true; layout: LayoutFile } | { ok: false; error: string };

const AREA_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads layout file text. Never throws: a refusal says what is wrong and nothing is applied. */
export function parseLayoutFile(text: string): ParseLayoutResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'the file is not valid JSON' };
  }
  if (!isRecord(raw) || raw.format !== LAYOUT_FORMAT) return { ok: false, error: `not a ${LAYOUT_FORMAT} file` };
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1)
    return { ok: false, error: 'the file has no valid version' };
  if (raw.version > LAYOUT_VERSION)
    return {
      ok: false,
      error: `the file is version ${raw.version}, newer than the version ${LAYOUT_VERSION} this tool reads`,
    };
  const unknown = Object.keys(raw).find((k) => !['format', 'version', 'area', 'rooms'].includes(k));
  if (unknown !== undefined) return { ok: false, error: `unknown field ${JSON.stringify(unknown)}` };
  if (typeof raw.area !== 'string' || !AREA_NAME.test(raw.area))
    return { ok: false, error: 'the area name is missing or not a file name' };
  if (!Array.isArray(raw.rooms)) return { ok: false, error: 'rooms must be a list' };
  if (raw.rooms.length > MAX_LAYOUT_ROOMS)
    return { ok: false, error: `a layout holds at most ${MAX_LAYOUT_ROOMS} rooms` };
  const positions: RoomPositions = {};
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
      if (Math.abs(n) > MAX_CELL) return { ok: false, error: `room ${vnum}: ${axis} is outside ±${MAX_CELL}` };
    }
    positions[vnum] = { x: x as number, y: y as number };
  }
  return { ok: true, layout: { area: raw.area, positions } };
}

/** The file text for an area's whole-cell positions: rooms in room-number order, fixed layout, trailing newline. */
export function makeLayoutFile(area: string, positions: RoomPositions): string {
  const rows = Object.keys(positions)
    .map(Number)
    .sort((a, b) => a - b)
    .map((vnum) => {
      const { x, y } = positions[vnum];
      if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error(`room ${vnum} is not on a whole cell`);
      return `    { "vnum": ${vnum}, "x": ${x}, "y": ${y} }`;
    });
  const rooms = rows.length === 0 ? '[]' : `[\n${rows.join(',\n')}\n  ]`;
  return `{\n  "format": ${JSON.stringify(LAYOUT_FORMAT)},\n  "version": ${LAYOUT_VERSION},\n  "area": ${JSON.stringify(area)},\n  "rooms": ${rooms}\n}\n`;
}
