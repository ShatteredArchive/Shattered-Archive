import { parseLayoutFile } from './layout-file.js';
import { toWholeCells, type RoomPositions } from './layout-layers.js';

/**
 * AI-ANNOTATION
 * @ai-summary Staged room moves of the map's Move tool: an immutable list of place ops replayed over the personal layer's saved
 *   positions (the same shape as exit-edit.ts for exit changes), so a tray can list and undo each one before anything is saved.
 * @ai-public PosOp, stagePlace, applyPosOps, describePosOp, planLayoutImport
 * @ai-notes Pure, no React. Only `place` exists: taking a room back to the shared or generated spot is "Reset my layout" (it
 *   deletes the whole personal layer), not a per-room op. Placing a room again replaces its earlier staged move.
 */

export interface PosOp {
  op: 'place';
  vnum: number;
  x: number;
  y: number;
}

/** Adds a move, dropping an earlier staged move of the same room (the last drop of a room is the one that counts). */
export function stagePlace(ops: readonly PosOp[], next: PosOp): PosOp[] {
  return [...ops.filter((o) => o.vnum !== next.vnum), next];
}

/** The saved positions with the staged moves applied; `base` is never changed. */
export function applyPosOps(base: RoomPositions | null, ops: readonly PosOp[]): RoomPositions {
  const out: RoomPositions = { ...(base ?? {}) };
  for (const o of ops) out[o.vnum] = { x: o.x, y: o.y };
  return out;
}

/** One tray line, e.g. `Move #100 The Test Room to (3, -2)`; the name is left out when the room is not known. */
export function describePosOp(op: PosOp, nameOf: (vnum: number) => string | undefined): string {
  const name = nameOf(op.vnum);
  return `Move #${op.vnum}${name ? ` ${name}` : ''} to (${op.x}, ${op.y})`;
}

/** What importing a layout file would do to the map being shown; see planLayoutImport. */
export type ImportPlan =
  | {
      ok: true;
      /** The moves to stage: rooms of this area whose position in the file differs from where they are now. */
      ops: PosOp[];
      /** Rooms of this area that the file places. */
      matched: number;
      /** Room numbers in the file that this area does not have (left out). */
      skipped: number[];
      /** Rooms that shared a cell in the file and were moved to the nearest free one. */
      moved: number;
    }
  | { ok: false; error: string };

/**
 * Reads a layout file against the area on screen (`file` is its file name, `vnums` its room numbers, `current` where its rooms are drawn
 * now) and plans the moves it stands for. Nothing is applied: the caller stages the ops into the personal layer for the builder to review.
 * A file for another area is refused (room numbers can collide by chance), and so is anything parseLayoutFile refuses.
 */
export function planLayoutImport(
  text: string,
  file: string,
  vnums: readonly number[],
  current: RoomPositions,
): ImportPlan {
  const parsed = parseLayoutFile(text);
  if (!parsed.ok) return parsed;
  if (parsed.layout.area !== file) return { ok: false, error: `this layout is for ${parsed.layout.area}, not ${file}` };
  const here = new Set(vnums);
  const wanted: RoomPositions = {};
  const skipped: number[] = [];
  for (const key of Object.keys(parsed.layout.positions).map(Number)) {
    if (here.has(key)) wanted[key] = parsed.layout.positions[key];
    else skipped.push(key);
  }
  const { positions, rounded } = toWholeCells(wanted);
  const ops: PosOp[] = Object.keys(positions)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((v) => positions[v].x !== current[v]?.x || positions[v].y !== current[v]?.y)
    .map((v) => ({ op: 'place', vnum: v, x: positions[v].x, y: positions[v].y }));
  return {
    ok: true,
    ops,
    matched: Object.keys(positions).length,
    skipped: skipped.sort((a, b) => a - b),
    moved: rounded,
  };
}
