import type { ExitOp } from './exit-edit.js';
import type { PosOp } from './layout-edit.js';
import type { LayoutChoice, MapTool } from './MapLayoutBar.js';

/**
 * AI-ANNOTATION
 * @ai-summary What the Map tab remembers while the builder is on another tab (a room opened for editing, the browser's back
 *   button): the area, the Layout choice, the pan and zoom, the selected room and the staged work. App keeps the latest one in a
 *   ref and hands it back when the Map mounts again.
 * @ai-public MapSession, MapFrame, sessionIsDirty, restoreStaged, clearStaged
 * @ai-notes Pure, no React. The staged work is replayed over the area as it is on disk NOW (the Rooms tab may have renamed or
 *   deleted rooms meanwhile), so `restoreStaged` drops what names a room that is gone and says how much it dropped.
 */

/** The SVG view box and the cell the drawing starts from; a view box is only meaningful against the origin it was made with. */
export interface MapFrame {
  view: { x: number; y: number; w: number; h: number };
  origin: { x: number; y: number };
}

export interface MapSession {
  file: string;
  layoutChoice: LayoutChoice;
  editMode: boolean;
  tool: MapTool;
  snap: boolean;
  selectedVnum: number | null;
  ops: ExitOp[];
  posOps: PosOp[];
  frame: MapFrame | null;
}

/** Whether leaving the map would lose staged exit changes or room moves. */
export function sessionIsDirty(session: MapSession | null): boolean {
  return !!session && (session.ops.length > 0 || session.posOps.length > 0);
}

/** The session with the staged work (and edit mode, which it belongs to) gone: what is kept after the builder agreed to discard. */
export function clearStaged(session: MapSession): MapSession {
  return { ...session, editMode: false, ops: [], posOps: [] };
}

export interface RestoredStaged {
  ops: ExitOp[];
  posOps: PosOp[];
  selectedVnum: number | null;
  /** How many staged items named a room that no longer exists. */
  dropped: number;
}

/**
 * What of the session can still be applied to the area as it is now. Rooms added by a staged `addRoom` count as present. An exit
 * op that names a missing room is dropped rather than replayed (it would only produce a warning), and so is a move of a missing
 * room; the selection is dropped when its room is gone and the view is left alone (E16).
 */
export function restoreStaged(session: MapSession, areaVnums: readonly number[]): RestoredStaged {
  const present = new Set<number>(areaVnums);
  for (const o of session.ops) if (o.op === 'addRoom') present.add(o.vnum);
  const opRooms = (o: ExitOp): number[] =>
    o.op === 'addRoom' ? [o.vnum] : o.op === 'addExit' ? [o.from, o.to] : [o.from];
  const ops = session.ops.filter((o) => opRooms(o).every((v) => present.has(v)));
  const posOps = session.posOps.filter((o) => present.has(o.vnum));
  const selectedVnum = session.selectedVnum !== null && present.has(session.selectedVnum) ? session.selectedVnum : null;
  return {
    ops,
    posOps,
    selectedVnum,
    dropped: session.ops.length - ops.length + (session.posOps.length - posOps.length),
  };
}
