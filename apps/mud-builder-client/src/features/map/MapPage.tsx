import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AreaFile, RoomExit, RoomsSection } from '@shatteredarchive/merc-area';

import { api, ApiError, type AreaListEntry, type AreaMapResponse, type ExternalRef, type LayerDoc, type PreviewResult } from '../../api/client.js';
import { ConflictPanel } from '../areas/workbench.js';
import PreviewPane from '../areas/PreviewPane.js';
import { LOCK_STATES } from '../../data/flags.js';
import { applyOps, areaToMapRooms, describeOp, inferDirection, type ExitOp } from './exit-edit.js';
import { DOOR_NAMES, layoutArea, type AreaLayout, type LayoutEdge, type PlacedRoom } from './layout.js';
import { nextFreeVnum } from '../areas/model-ops.js';
import { applyPosOps, describePosOp, planLayoutImport, stagePlace, type PosOp } from './layout-edit.js';
import { makeLayoutFile } from './layout-file.js';
import { restoreStaged, type MapFrame, type MapSession } from './map-session.js';
import {
  GRID,
  dropCheck,
  dropReasonText,
  nearestFreeCell,
  resolveLayout,
  roundPosition,
  toWholeCells,
  type Position,
  type RoomPositions,
} from './layout-layers.js';
import MapLayoutBar, { type LayoutChoice, type MapTool } from './MapLayoutBar.js';
import WorldMap from './WorldMap.js';
import { Toast, type ToastState } from '../shared/Toast.js';
import './map.css';

/**
 * AI-ANNOTATION
 * @ai-summary Map tab (Phase 12): SVG area map (rooms on a BFS grid, exits as
 *   edges, cross-area exits as portal stubs that jump to the neighbor's map)
 *   plus a world-level mode (WorldMap). Pan by drag, zoom by wheel. Clicking a
 *   room hands off to the Areas tab via the areaTarget lift. Phase 13: optional
 *   "Spawns" toolbar toggle overlays per-room boot-state mob counts (green
 *   top-left badge) from the read-only /spawn aggregate. Phase 14b: an opt-in
 *   "Edit exits" mode turns the same canvas into an exit editor — drag room to
 *   room to connect, click an edge to change/delete it, staged-changes tray,
 *   save through the existing preview/baseHash pipeline (see @ai-notes). Phase 14c: once
 *   a live snapshot exists (GET /api/state/live — populated by the Simulate pane's
 *   "Compare live"), the Spawns overlay gains a Boot/Live sub-toggle; Live swaps the same
 *   badge to live per-room mob totals, rendered in an amber variant so the mode reads at
 *   a glance. This tab only ever READS the snapshot — it never requests a refresh itself.
 * @ai-public MapPage (default)
 * @ai-notes View mode (default) is strictly read-only, driven by /api/map +
 *   /api/areas/:file/spawn. Phase 14b adds an opt-in "Edit exits" mode: fetches
 *   the full AreaFile via api.getArea and stages edits as an ExitOp list —
 *   exit-edit.ts replays the ops immutably (never mutates the fetched model),
 *   projected back through the SAME layoutArea via areaToMapRooms so the two
 *   modes share one renderer. Saving flows through the existing
 *   api.preview/api.save baseHash pipeline (AreasPage precedent) — no new
 *   server surface. Spawn overlay is force-disabled while editing (staged
 *   exits would make its counts misleading).
 */

const { cellW: CELL_W, cellH: CELL_H, nodeW: NODE_W, nodeH: NODE_H, pad: PAD } = GRID;
const PORTAL_W = 140;
const PORTAL_H = 44;
/** A press must travel this far (client px) before it becomes a drag: a click never moves a room. */
const MOVE_SLOP = 4;
const ARROW_STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};


interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function AreaMapSvg({
  file,
  layout,
  spawnCounts,
  spawnLive = false,
  editMode = false,
  tool = 'connect',
  snap = true,
  focusVnum = null,
  onOpenRoom,
  onOpenPortal,
  onCreateExit,
  resolveExit,
  onUpdateExit,
  onRemoveExit,
  onMoveRoom,
  onMoveRejected,
  isLinked,
  selectedVnum = null,
  centerCellRef,
  initialFrame = null,
  onFrameChange,
}: {
  file: string;
  /** A resolved layout is not shifted to a (0,0) origin: `minX`/`minY` say which cell the drawing starts from. */
  layout: AreaLayout & { minX?: number; minY?: number };
  spawnCounts?: Map<number, number>;
  /** Phase 14c: true when spawnCounts holds LIVE per-room totals rather than boot-state ones — swaps the badge to its amber variant. */
  spawnLive?: boolean;
  /** Phase 14b: enables drag-to-connect + keyboard connect; room click/onOpenRoom is suppressed while on. */
  editMode?: boolean;
  /** Edit mode only: 'connect' drags exits between rooms (the original behaviour), 'move' drags a room to a new spot. */
  tool?: MapTool;
  /** Move tool: a drop goes to the nearest whole cell (true) or stays where it is dropped (false). */
  snap?: boolean;
  /** 2026-07-26: a room to center the viewport on and highlight, e.g. from a blocked room-delete's "Go fix it on the Map" hand-off. */
  focusVnum?: number | null;
  onOpenRoom?: (ref: ExternalRef) => void;
  onOpenPortal: (file: string) => void;
  onCreateExit?: (from: number, door: number, to: number, twoWay: boolean, locks: number, key: number) => void;
  /** Full RoomExit record for an existing exit — feeds the edge popover's lock/key prefill. */
  resolveExit?: (from: number, door: number) => RoomExit | undefined;
  onUpdateExit?: (from: number, door: number, locks: number, key: number) => void;
  onRemoveExit?: (from: number, door: number, alsoReverse: boolean) => void;
  /** Move tool: a drop the layout accepted; `at` is already snapped or rounded. */
  onMoveRoom?: (vnum: number, at: Position) => void;
  /** Move tool: the words for a drop the layout refused. */
  onMoveRejected?: (text: string) => void;
  /** Whether an exit already joins these two rooms (either way): a drop next to a linked room does not offer a second link. */
  isLinked?: (a: number, b: number) => boolean;
  /** The room the builder just added or dropped: drawn with a ring. */
  selectedVnum?: number | null;
  /** Filled in with a function that returns the cell at the middle of what is on screen (where "+ Add room" puts a new room). */
  centerCellRef?: React.MutableRefObject<(() => Position) | null>;
  /** Where the view was when the builder left the map: the pan and zoom (and the cell they are measured from) come back. */
  initialFrame?: MapFrame | null;
  /** Reports the pan and zoom whenever they change, so the parent can hand them back after a visit to another tab. */
  onFrameChange?: (frame: MapFrame) => void;
}) {
  // The drawing starts from the cell that was the top-left when this map was framed (the parent remounts it per area and
  // layout choice). It does not follow the layout's live extent: a room dragged left of the others must not shift every
  // other room on screen (POINTER-04), so such a room is simply drawn at a negative coordinate.
  const [origin] = useState(() => initialFrame?.origin ?? { x: layout.minX ?? 0, y: layout.minY ?? 0 });
  const originX = origin.x;
  const originY = origin.y;
  const centerOf = (cell: [number, number]): [number, number] => [
    PAD + (cell[0] - originX) * CELL_W + NODE_W / 2,
    PAD + (cell[1] - originY) * CELL_H + NODE_H / 2,
  ];
  const fullW = PAD * 2 + Math.max(layout.width - 1, 0) * CELL_W + NODE_W;
  const fullH = PAD * 2 + Math.max(layout.height - 1, 0) * CELL_H + NODE_H;
  const [view, setView] = useState<ViewBox>(() => initialFrame?.view ?? { x: 0, y: 0, w: fullW, h: fullH });
  useEffect(() => {
    onFrameChange?.({ view, origin });
  }, [view, origin, onFrameChange]);
  // Set when a press became a drag, cleared by the next press: a double-click that is really the tail of a drag opens nothing (E19).
  const justDraggedRef = useRef(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; view: ViewBox } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Exit-drag (Phase 14b): `ghost` tracks the in-progress drag line (SVG coords),
  // `armedFrom` is the keyboard-connect equivalent (Enter on a room arms it, Enter on
  // a second room completes it — no pointer needed), `draft` is the confirm popover.
  const [ghost, setGhost] = useState<{ fromVnum: number; fromCell: [number, number]; x: number; y: number } | null>(
    null,
  );
  const [armedFrom, setArmedFrom] = useState<number | null>(null);
  const [draft, setDraft] = useState<{
    fromVnum: number;
    toVnum: number;
    door: number;
    twoWay: boolean;
    locks: number;
    keyVnum: number;
    anchor: { left: number; top: number };
  } | null>(null);

  // Edge popover (existing exit): editable for internal exits, read-only when the
  // exit's target isn't a local room but a cross-area portal (server-resolved via
  // `data`/resolveExternal — see areaToMapRooms). `twoWay` gates the "also remove
  // reverse" checkbox — only offered when the reverse slot genuinely points back here.
  const [edgeDraft, setEdgeDraft] = useState<{
    fromVnum: number;
    toVnum: number;
    door: number;
    external: boolean;
    twoWay: boolean;
    locks: number;
    keyVnum: number;
    alsoReverse: boolean;
    anchor: { left: number; top: number };
  } | null>(null);

  // Move tool (E19-E21): a press on a room only ARMS a move; the pointer is captured and a ghost box follows it once the
  // pointer is 4 px away, so a plain click never becomes a drag. `moveRef` is the armed press, `moveGhost` the preview.
  const moveRef = useRef<{ vnum: number; pointerId: number; startClient: [number, number]; startCell: Position; captured: boolean } | null>(null);
  const [moveGhost, setMoveGhost] = useState<{ x: number; y: number; ok: boolean } | null>(null);
  const dropMode = snap ? 'snap' : 'free';
  /** Abandons the armed or running move without dropping anything (Escape, a cancelled pointer). */
  const cancelMove = useCallback(() => {
    const move = moveRef.current;
    moveRef.current = null;
    setMoveGhost(null);
    if (move?.captured) svgRef.current?.releasePointerCapture?.(move.pointerId);
  }, []);

  useEffect(() => {
    if (!centerCellRef) return;
    centerCellRef.current = () => ({
      x: (view.x + view.w / 2 - PAD - NODE_W / 2) / CELL_W + originX,
      y: (view.y + view.h / 2 - PAD - NODE_H / 2) / CELL_H + originY,
    });
  });

  // Center the viewport on the focused room, once, whenever it (or the area) changes.
  useEffect(() => {
    if (focusVnum == null) return;
    const room = layout.rooms.find((r) => r.vnum === focusVnum);
    if (!room) return;
    const [cx, cy] = centerOf([room.x, room.y]);
    setView((v) => ({ x: cx - v.w / 2, y: cy - v.h / 2, w: v.w, h: v.h }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusVnum, file]);

  // Escape cancels whichever exit-connect step is in progress.
  useEffect(() => {
    if (!ghost && !draft && !edgeDraft && armedFrom === null && !moveGhost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setGhost(null);
      setDraft(null);
      setEdgeDraft(null);
      setArmedFrom(null);
      cancelMove();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ghost, draft, edgeDraft, armedFrom, moveGhost, cancelMove]);

  const onWheel = useCallback((e: React.WheelEvent<SVGSVGElement>) => {
    const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    setView((v) => {
      const w = Math.min(Math.max(v.w * factor, 200), fullW * 4);
      const h = (w / v.w) * v.h;
      return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
    });
  }, [fullW]);

  const clientToSvg = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return [view.x, view.y];
      return [view.x + ((clientX - rect.left) / rect.width) * view.w, view.y + ((clientY - rect.top) / rect.height) * view.h];
    },
    [view],
  );

  const openDraftFor = useCallback(
    (fromVnum: number, fromCell: [number, number], toVnum: number, toCell: [number, number], anchor: { left: number; top: number }) => {
      setEdgeDraft(null);
      setDraft({ fromVnum, toVnum, door: inferDirection(fromCell, toCell), twoWay: true, locks: 0, keyVnum: 0, anchor });
    },
    [],
  );

  const onEdgeActivate = useCallback(
    (edge: LayoutEdge, anchor: { left: number; top: number }) => {
      if (!editMode || edge.kind === 'warp') return;
      const exit = resolveExit?.(edge.fromVnum, edge.door);
      if (!exit) return; // editLayout is derived from the same model this resolves against — shouldn't miss
      setDraft(null);
      setEdgeDraft({
        fromVnum: edge.fromVnum,
        toVnum: exit.toVnum,
        door: edge.door,
        external: edge.kind === 'external',
        twoWay: edge.classification === 'two-way',
        locks: exit.locks,
        keyVnum: exit.key,
        alsoReverse: false,
        anchor,
      });
    },
    [editMode, resolveExit],
  );

  const startExitDrag = useCallback(
    (room: PlacedRoom, e: React.PointerEvent) => {
      e.stopPropagation();
      justDraggedRef.current = false;
      const [x, y] = clientToSvg(e.clientX, e.clientY);
      setGhost({ fromVnum: room.vnum, fromCell: [room.x, room.y], x, y });
    },
    [clientToSvg],
  );

  const finishExitDrag = useCallback(
    (room: PlacedRoom, e: React.PointerEvent) => {
      if (!ghost) return;
      e.stopPropagation();
      if (room.vnum !== ghost.fromVnum) {
        justDraggedRef.current = true;
        openDraftFor(ghost.fromVnum, ghost.fromCell, room.vnum, [room.x, room.y], { left: e.clientX, top: e.clientY });
      }
      setGhost(null);
    },
    [ghost, openDraftFor],
  );

  const startMove = useCallback(
    (room: PlacedRoom, e: React.PointerEvent) => {
      e.stopPropagation(); // the press is on a room: it must not start a pan
      justDraggedRef.current = false;
      moveRef.current = {
        vnum: room.vnum,
        pointerId: e.pointerId,
        startClient: [e.clientX, e.clientY],
        startCell: { x: room.x, y: room.y },
        captured: false,
      };
    },
    [],
  );

  /** Where the armed room would land at this pointer position. Reads the start from the ref, never from a state updater (POINTER-02). */
  const moveTarget = useCallback(
    (m: NonNullable<typeof moveRef.current>, clientX: number, clientY: number): Position => {
      const [sx, sy] = clientToSvg(clientX, clientY);
      const [ox, oy] = clientToSvg(m.startClient[0], m.startClient[1]);
      return { x: m.startCell.x + (sx - ox) / CELL_W, y: m.startCell.y + (sy - oy) / CELL_H };
    },
    [clientToSvg],
  );

  /**
   * After an accepted move: when another room is within one cell (eight directions) and no exit joins the two yet, opens the
   * existing exit popover from that neighbour to the moved room, with the direction inferred from where they now sit. Escape
   * (or Cancel) leaves the room unlinked.
   */
  const offerLink = useCallback(
    (vnum: number, at: Position, anchor: { left: number; top: number }) => {
      let best: PlacedRoom | null = null;
      let bestDist = Infinity;
      for (const other of layout.rooms) {
        if (other.vnum === vnum) continue;
        const dx = Math.abs(other.x - at.x);
        const dy = Math.abs(other.y - at.y);
        if (dx > 1 || dy > 1) continue;
        const dist = Math.hypot(dx, dy);
        // layout.rooms is in room-number order, so on a tie the lowest number keeps the link
        if (dist < bestDist) {
          best = other;
          bestDist = dist;
        }
      }
      if (!best || isLinked?.(best.vnum, vnum)) return;
      openDraftFor(best.vnum, [best.x, best.y], vnum, [at.x, at.y], anchor);
    },
    [layout.rooms, isLinked, openDraftFor],
  );

  /** Moves the room one cell with the keyboard through the same check as a drop. */
  const nudgeRoom = useCallback(
    (room: PlacedRoom, dx: number, dy: number, anchor: { left: number; top: number }) => {
      const check = dropCheck(layout, room.vnum, { x: room.x + dx, y: room.y + dy }, dropMode);
      if (check.ok) {
        onMoveRoom?.(room.vnum, check.position);
        offerLink(room.vnum, check.position, anchor);
      } else onMoveRejected?.(dropReasonText(check.reason));
    },
    [layout, dropMode, onMoveRoom, onMoveRejected, offerLink],
  );

  const onRoomKeyDown = useCallback(
    (room: PlacedRoom, e: React.KeyboardEvent<SVGGElement>) => {
      if (editMode && tool === 'move') {
        const step = ARROW_STEPS[e.key];
        if (!step) return;
        e.preventDefault();
        const box = e.currentTarget.getBoundingClientRect();
        nudgeRoom(room, step[0], step[1], { left: box.left, top: box.bottom });
        return;
      }
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (!editMode) {
        onOpenRoom?.({ kind: 'room', vnum: room.vnum, where: 'map', file, name: room.name });
        return;
      }
      e.preventDefault();
      if (armedFrom === null) {
        setArmedFrom(room.vnum);
        return;
      }
      if (armedFrom === room.vnum) {
        setArmedFrom(null);
        return;
      }
      const fromRoom = layout.rooms.find((r) => r.vnum === armedFrom);
      setArmedFrom(null);
      if (!fromRoom) return;
      const anchorRect = e.currentTarget.getBoundingClientRect();
      openDraftFor(fromRoom.vnum, [fromRoom.x, fromRoom.y], room.vnum, [room.x, room.y], {
        left: anchorRect.left,
        top: anchorRect.bottom,
      });
    },
    [editMode, tool, nudgeRoom, armedFrom, layout.rooms, file, onOpenRoom, openDraftFor],
  );

  const confirmDraft = useCallback(() => {
    if (!draft) return;
    onCreateExit?.(draft.fromVnum, draft.door, draft.toVnum, draft.twoWay, draft.locks, draft.keyVnum);
    setDraft(null);
  }, [draft, onCreateExit]);

  const confirmEdgeUpdate = useCallback(() => {
    if (!edgeDraft) return;
    onUpdateExit?.(edgeDraft.fromVnum, edgeDraft.door, edgeDraft.locks, edgeDraft.keyVnum);
    setEdgeDraft(null);
  }, [edgeDraft, onUpdateExit]);

  const confirmEdgeDelete = useCallback(() => {
    if (!edgeDraft) return;
    onRemoveExit?.(edgeDraft.fromVnum, edgeDraft.door, edgeDraft.alsoReverse);
    setEdgeDraft(null);
  }, [edgeDraft, onRemoveExit]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, view };
    },
    [view],
  );
  const onPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (ghost) {
        const [x, y] = clientToSvg(e.clientX, e.clientY);
        setGhost((g) => (g ? { ...g, x, y } : g));
        return;
      }
      const move = moveRef.current;
      if (move && move.pointerId === e.pointerId) {
        if (!move.captured) {
          if (Math.hypot(e.clientX - move.startClient[0], e.clientY - move.startClient[1]) < MOVE_SLOP) return;
          move.captured = true;
          svgRef.current?.setPointerCapture?.(e.pointerId);
        }
        const at = moveTarget(move, e.clientX, e.clientY);
        const check = dropCheck(layout, move.vnum, at, dropMode);
        const shown = check.ok ? check.position : roundPosition(at, dropMode);
        setMoveGhost({ x: shown.x, y: shown.y, ok: check.ok });
        return;
      }
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const clientW = svgRef.current?.clientWidth || 800;
      const scale = drag.view.w / clientW;
      setView({
        ...drag.view,
        x: drag.view.x - (e.clientX - drag.startX) * scale,
        y: drag.view.y - (e.clientY - drag.startY) * scale,
      });
    },
    [ghost, clientToSvg, moveTarget, layout, dropMode],
  );
  const onPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      dragRef.current = null;
      setGhost(null);
      const move = moveRef.current;
      moveRef.current = null;
      setMoveGhost(null);
      if (!move || !move.captured) return; // a press that never left the slop was a click, not a move
      svgRef.current?.releasePointerCapture?.(move.pointerId);
      justDraggedRef.current = true;
      const check = dropCheck(layout, move.vnum, moveTarget(move, e.clientX, e.clientY), dropMode);
      if (check.ok) {
        onMoveRoom?.(move.vnum, check.position);
        offerLink(move.vnum, check.position, { left: e.clientX, top: e.clientY });
      } else if (check.reason !== 'same') onMoveRejected?.(dropReasonText(check.reason));
    },
    [layout, moveTarget, dropMode, onMoveRoom, onMoveRejected, offerLink],
  );
  /** The pointer left the map: a press that never became a drag is forgotten (a captured pointer never "leaves"). */
  const onPointerLeave = useCallback(() => {
    dragRef.current = null;
    setGhost(null);
    if (!moveRef.current?.captured) moveRef.current = null;
  }, []);
  /** The browser took the pointer away (a touch scroll, say): nothing is dropped. */
  const onPointerCancel = useCallback(() => {
    dragRef.current = null;
    setGhost(null);
    cancelMove();
  }, [cancelMove]);

  return (
    <div className="mb-map-canvas">
    <svg
      ref={svgRef}
      className="mb-map-svg"
      role="img"
      aria-label={`Map of ${file}`}
      viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onPointerLeave={onPointerLeave}
    >
      <defs>
        <marker
          id="mb-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" className="mb-map-arrowhead" />
        </marker>
        <marker
          id="mb-arrow-warp"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" className="mb-map-arrowhead mb-map-arrowhead--warp" />
        </marker>
      </defs>
      {layout.edges.map((edge, i) => {
        const [x1, y1] = centerOf(edge.from);
        // Loop-back: the exit re-enters its own room — draw a self-loop ring.
        if (edge.classification === 'loop') {
          const clickable = editMode && edge.kind !== 'warp';
          return (
            <g
              key={`e${i}`}
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-label={clickable ? `edge #${edge.fromVnum} ${DOOR_NAMES[edge.door] ?? '?'}` : undefined}
              onClick={clickable ? (e) => onEdgeActivate(edge, { left: e.clientX, top: e.clientY }) : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      const r = e.currentTarget.getBoundingClientRect();
                      onEdgeActivate(edge, { left: r.left, top: r.bottom });
                    }
                  : undefined
              }
            >
              <circle
                className="mb-map-edge mb-map-edge--loop"
                cx={x1 + NODE_W / 2 - 6}
                cy={y1 - NODE_H / 2 + 6}
                r={10}
              >
                <title>{`#${edge.fromVnum} ${DOOR_NAMES[edge.door] ?? '?'}: loops back into the same room`}</title>
              </circle>
            </g>
          );
        }
        let [x2, y2] = centerOf(edge.to);
        const directed = edge.kind === 'warp' || edge.classification === 'one-way' || edge.classification === 'non-returning';
        if (directed) {
          // pull the tip out from under the target node so the arrowhead shows
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.hypot(dx, dy) || 1;
          const trim = Math.min(NODE_H / 2 + 6, len / 2);
          x2 -= (dx / len) * trim;
          y2 -= (dy / len) * trim;
        }
        const cls = [
          'mb-map-edge',
          edge.kind === 'external' ? 'mb-map-edge--external' : '',
          edge.kind === 'warp' ? 'mb-map-edge--warp' : '',
          edge.classification === 'one-way' ? 'mb-map-edge--oneway' : '',
          edge.classification === 'non-returning' ? 'mb-map-edge--nonreturning' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const title =
          edge.kind === 'warp'
            ? `#${edge.fromVnum}: script teleport`
            : edge.classification === 'one-way'
              ? `#${edge.fromVnum} ${DOOR_NAMES[edge.door] ?? '?'}: one-way (no exit back)`
              : edge.classification === 'non-returning'
                ? `#${edge.fromVnum} ${DOOR_NAMES[edge.door] ?? '?'}: non-returning (the way back leads elsewhere)`
                : undefined;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const clickable = editMode && edge.kind !== 'warp';
        return (
          <g
            key={`e${i}`}
            role={clickable ? 'button' : undefined}
            tabIndex={clickable ? 0 : undefined}
            aria-label={
              clickable
                ? `edge #${edge.fromVnum} ${DOOR_NAMES[edge.door] ?? '?'}${edge.kind === 'external' ? ' (cross-area)' : ''}`
                : undefined
            }
            onClick={clickable ? (e) => onEdgeActivate(edge, { left: e.clientX, top: e.clientY }) : undefined}
            onKeyDown={
              clickable
                ? (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    const r = e.currentTarget.getBoundingClientRect();
                    onEdgeActivate(edge, { left: r.left, top: r.bottom });
                  }
                : undefined
            }
          >
            <line
              className={cls}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              markerEnd={directed ? (edge.kind === 'warp' ? 'url(#mb-arrow-warp)' : 'url(#mb-arrow)') : undefined}
            >
              {title && <title>{title}</title>}
            </line>
            {clickable && (
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="transparent"
                strokeWidth={14}
                pointerEvents="stroke"
              />
            )}
            {(edge.locks ?? 0) > 0 && (
              <rect className="mb-map-door" x={mx - 5} y={my - 5} width={10} height={10}>
                <title>{`${DOOR_NAMES[edge.door] ?? '?'} from #${edge.fromVnum}: ${LOCK_STATES.find((l) => l.value === edge.locks)?.label ?? `door (locks ${edge.locks})`}`}</title>
              </rect>
            )}
          </g>
        );
      })}
      {ghost
        ? (() => {
            const [gx1, gy1] = centerOf(ghost.fromCell);
            return <line className="mb-map-edge mb-map-edge--ghost" x1={gx1} y1={gy1} x2={ghost.x} y2={ghost.y} />;
          })()
        : null}
      {layout.rooms.map((room) => {
        const px = PAD + (room.x - originX) * CELL_W;
        const py = PAD + (room.y - originY) * CELL_H;
        const spawnCount = spawnCounts?.get(room.vnum) ?? 0;
        const armed = editMode && armedFrom === room.vnum;
        const focused = focusVnum != null && room.vnum === focusVnum;
        const roomClass = [
          'mb-map-room',
          armed ? 'mb-map-room--armed' : '',
          focused ? 'mb-map-room--focused' : '',
          room.vnum === selectedVnum ? 'mb-map-room--selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <g
            key={room.vnum}
            className={roomClass}
            role="button"
            tabIndex={0}
            aria-label={`room #${room.vnum} ${room.name}`}
            onPointerDown={editMode ? (e) => (tool === 'move' ? startMove(room, e) : startExitDrag(room, e)) : undefined}
            onPointerUp={editMode && tool === 'connect' ? (e) => finishExitDrag(room, e) : undefined}
            onClick={() => {
              if (editMode) return;
              onOpenRoom?.({ kind: 'room', vnum: room.vnum, where: 'map', file, name: room.name });
            }}
            onDoubleClick={
              editMode
                ? () => {
                    if (justDraggedRef.current) return;
                    onOpenRoom?.({ kind: 'room', vnum: room.vnum, where: 'map', file, name: room.name });
                  }
                : undefined
            }
            onKeyDown={(e) => onRoomKeyDown(room, e)}
          >
            <title>
              {editMode
                ? `#${room.vnum} ${room.name} — drag to another room to connect an exit, or press Enter. Double-click to edit the room`
                : `#${room.vnum} ${room.name} — click to edit in Areas`}
            </title>
            <rect x={px} y={py} width={NODE_W} height={NODE_H} rx={6} />
            <text x={px + NODE_W / 2} y={py + 22} className="mb-map-room-vnum">
              #{room.vnum}
            </text>
            <text x={px + NODE_W / 2} y={py + 42} className="mb-map-room-name">
              {truncate(room.name, 20)}
            </text>
            {/* Spawn badge sits top-LEFT — the 12b self-loop ring owns the top-right corner. */}
            {spawnCount > 0 && (
              <g className={spawnLive ? 'mb-map-spawn-badge mb-map-spawn-badge--live' : 'mb-map-spawn-badge'}>
                <title>
                  {spawnLive
                    ? `${spawnCount} mob${spawnCount === 1 ? '' : 's'} here right now (live) — see Resets ▸ Simulate`
                    : `${spawnCount} mob${spawnCount === 1 ? '' : 's'} spawn${spawnCount === 1 ? 's' : ''} here at boot — see Resets ▸ Simulate`}
                </title>
                <circle cx={px + 4} cy={py + 4} r={9} />
                <text x={px + 4} y={py + 7.5}>
                  {spawnCount}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {moveGhost ? (
        <rect
          role="img"
          aria-label={moveGhost.ok ? 'drop here' : 'cannot drop here'}
          className={moveGhost.ok ? 'mb-map-move-ghost' : 'mb-map-move-ghost mb-map-move-ghost--bad'}
          x={PAD + (moveGhost.x - originX) * CELL_W}
          y={PAD + (moveGhost.y - originY) * CELL_H}
          width={NODE_W}
          height={NODE_H}
          rx={6}
        />
      ) : null}
      {layout.portals.map((portal) => {
        const px = PAD + (portal.x - originX) * CELL_W + (NODE_W - PORTAL_W) / 2;
        const py = PAD + (portal.y - originY) * CELL_H + (NODE_H - PORTAL_H) / 2;
        return (
          <g
            key={portal.id}
            className="mb-map-portal"
            role="button"
            tabIndex={0}
            aria-label={`portal to ${portal.file} — ${portal.name}`}
            onClick={() => onOpenPortal(portal.file)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') onOpenPortal(portal.file);
            }}
          >
            <title>{`${DOOR_NAMES[portal.door] ?? '?'} to #${portal.toVnum} ${portal.name} (${portal.file}) — click to map that area`}</title>
            <rect x={px} y={py} width={PORTAL_W} height={PORTAL_H} rx={12} />
            <text x={px + PORTAL_W / 2} y={py + 18} className="mb-map-portal-file">
              {truncate(portal.file, 20)}
            </text>
            <text x={px + PORTAL_W / 2} y={py + 34} className="mb-map-portal-name">
              {truncate(portal.name, 20)}
            </text>
          </g>
        );
      })}
    </svg>
    {draft && (
      <div
        className="mb-map-create-popover"
        style={{ left: draft.anchor.left, top: draft.anchor.top }}
        role="dialog"
        aria-label="Create exit"
      >
        <div className="mb-map-popover-header">
          #{draft.fromVnum} → #{draft.toVnum}
        </div>
        <label className="mb-field">
          <span>Direction</span>
          <select
            aria-label="Exit direction"
            value={draft.door}
            onChange={(e) => setDraft((d) => (d ? { ...d, door: Number(e.target.value) } : d))}
          >
            {DOOR_NAMES.map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="mb-flag">
          <input
            type="checkbox"
            checked={draft.twoWay}
            onChange={(e) => setDraft((d) => (d ? { ...d, twoWay: e.target.checked } : d))}
          />
          Two-way
        </label>
        <label className="mb-field">
          <span>Lock state</span>
          <select
            aria-label="Lock state"
            value={draft.locks}
            onChange={(e) => setDraft((d) => (d ? { ...d, locks: Number(e.target.value) } : d))}
          >
            {LOCK_STATES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="mb-field">
          <span>Key vnum</span>
          <input
            type="number"
            aria-label="Key vnum"
            value={draft.keyVnum}
            onChange={(e) => setDraft((d) => (d ? { ...d, keyVnum: Number(e.target.value) } : d))}
          />
        </label>
        <div className="mb-map-popover-actions">
          <button type="button" onClick={confirmDraft}>
            Create
          </button>
          <button type="button" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      </div>
    )}
    {edgeDraft && (
      <div
        className="mb-map-edge-popover"
        style={{ left: edgeDraft.anchor.left, top: edgeDraft.anchor.top }}
        role="dialog"
        aria-label="Edit exit"
      >
        <div className="mb-map-popover-header">
          #{edgeDraft.fromVnum} {DOOR_NAMES[edgeDraft.door] ?? '?'} → #{edgeDraft.toVnum}
        </div>
        {edgeDraft.external ? (
          <>
            <p className="mb-muted">Cross-area — edit from that area's file.</p>
            <div className="mb-map-popover-actions">
              <button type="button" onClick={() => setEdgeDraft(null)}>
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <label className="mb-field">
              <span>Lock state</span>
              <select
                aria-label="Edit lock state"
                value={edgeDraft.locks}
                onChange={(e) => setEdgeDraft((d) => (d ? { ...d, locks: Number(e.target.value) } : d))}
              >
                {LOCK_STATES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="mb-field">
              <span>Key vnum</span>
              <input
                type="number"
                aria-label="Edit key vnum"
                value={edgeDraft.keyVnum}
                onChange={(e) => setEdgeDraft((d) => (d ? { ...d, keyVnum: Number(e.target.value) } : d))}
              />
            </label>
            <div className="mb-map-popover-actions">
              <button type="button" onClick={confirmEdgeUpdate}>
                Update
              </button>
            </div>
            <hr className="mb-map-popover-divider" />
            {edgeDraft.twoWay && (
              <label className="mb-flag">
                <input
                  type="checkbox"
                  checked={edgeDraft.alsoReverse}
                  onChange={(e) => setEdgeDraft((d) => (d ? { ...d, alsoReverse: e.target.checked } : d))}
                />
                Also remove reverse exit
              </label>
            )}
            <div className="mb-map-popover-actions">
              <button type="button" className="mb-danger" onClick={confirmEdgeDelete}>
                Delete
              </button>
              <button type="button" onClick={() => setEdgeDraft(null)}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    )}
    </div>
  );
}

export default function MapPage({
  onOpenRoom,
  initialFocus,
  loadSession,
  onSessionChange,
}: {
  onOpenRoom?: (ref: ExternalRef) => void;
  /** Where the builder left this tab (area, Layout, view, selection, staged work): the map comes back to it. Ignored when `initialFocus` is set. */
  loadSession?: () => MapSession | null;
  /** Called with the latest state of the map whenever it changes, and just before a room is opened for editing. */
  onSessionChange?: (session: MapSession) => void;
  /** 2026-07-26: opens this area and centers/highlights this room — e.g. a blocked room-delete's "Go fix it on the Map" hand-off. */
  initialFocus?: { file: string; vnum: number } | null;
} = {}) {
  const [startSession] = useState<MapSession | null>(() => (initialFocus ? null : (loadSession?.() ?? null)));
  // The staged work waits here until the area has loaded and can say which rooms still exist; it is used once.
  const stagedRestore = useRef<MapSession | null>(startSession);
  const [frameSeed, setFrameSeed] = useState<MapSession | null>(startSession);
  const frameRef = useRef<{ key: string; frame: MapFrame } | null>(null);
  const [areas, setAreas] = useState<AreaListEntry[]>([]);
  const [mode, setMode] = useState<'area' | 'world'>('area');
  const [file, setFile] = useState<string | null>(startSession?.file ?? null);
  const [data, setData] = useState<AreaMapResponse | null>(null);
  const [layout, setLayout] = useState<AreaLayout | null>(null);
  // The saved layers over the generated seed (`layout`): shared (everyone's core layout) and personal (this builder's own).
  // `personal === undefined` means the caller has none to read (`personalReason` says why); `null` means none saved yet.
  const [layers, setLayers] = useState<{
    file: string;
    shared: LayerDoc | null;
    personal: LayerDoc | null | undefined;
    personalReason: string | null;
    loadError: string | null;
  } | null>(null);
  const [layoutChoice, setLayoutChoice] = useState<LayoutChoice>(startSession?.layoutChoice ?? 'mine');
  // Move tool: staged room moves (replayed over the personal layer), the tool, snap, and whether the server takes writes at all.
  const [tool, setTool] = useState<MapTool>(startSession?.tool ?? 'connect');
  const [snap, setSnap] = useState(startSession?.snap ?? true);
  const [posOps, setPosOps] = useState<PosOp[]>([]);
  const [savingLayout, setSavingLayout] = useState(false);
  const [savingShared, setSavingShared] = useState(false);
  const [writesOff, setWritesOff] = useState(false);
  const [selectedVnum, setSelectedVnum] = useState<number | null>(startSession?.selectedVnum ?? null);
  const centerCellRef = useRef<(() => Position) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showSpawns, setShowSpawns] = useState(false);
  const [spawnCounts, setSpawnCounts] = useState<Map<number, number> | null>(null);
  const [spawnError, setSpawnError] = useState<string | null>(null);
  // Boot/Live sub-toggle (Phase 14c). The Live radio only appears once a live snapshot is
  // actually available — this tab never triggers a refresh itself (that's the Simulate
  // pane's job); it just shows whatever GET /api/state/live already has, if anything.
  const [spawnSource, setSpawnSource] = useState<'boot' | 'live'>('boot');
  const [liveSpawnCounts, setLiveSpawnCounts] = useState<Map<number, number> | null>(null);
  const [liveSpawnAgeMs, setLiveSpawnAgeMs] = useState<number | null>(null);

  // Edit mode (Phase 14b).
  const [editMode, setEditMode] = useState(startSession?.editMode ?? false);
  const [baseArea, setBaseArea] = useState<AreaFile | null>(null);
  const [baseHash, setBaseHash] = useState<string | undefined>(undefined);
  const [areaLoading, setAreaLoading] = useState(false);
  const [ops, setOps] = useState<ExitOp[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const spawnsActive = showSpawns && !editMode;

  // The remembered pan and zoom belong to one area and Layout choice: once either changes they are not offered again.
  if (frameSeed && (frameSeed.file !== file || frameSeed.layoutChoice !== layoutChoice)) setFrameSeed(null);

  const ok = (text: string) => setToast({ kind: 'ok', text });
  const err = (text: string) => setToast({ kind: 'err', text });

  useEffect(() => {
    if (!initialFocus) return;
    setMode('area');
    setFile(initialFocus.file);
     
  }, [initialFocus]);

  useEffect(() => {
    let live = true;
    api
      .listAreas()
      .then((res) => {
        if (!live) return;
        setAreas(res.areas);
        setFile((f) => f ?? res.areas[0]?.file ?? null);
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!file || mode !== 'area') return;
    let live = true;
    setLoading(true);
    setError(null);
    api
      .areaMap(file)
      .then((res) => {
        if (!live) return;
        setData(res);
        setLayout(layoutArea(res.rooms));
      })
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [file, mode]);

  // Whether the server writes at all (MUD_WRITE_ENABLED): with writes off both Saves are disabled with a reason (E12). A failed
  // probe changes nothing: the save itself still answers 403 if writes are off.
  useEffect(() => {
    let live = true;
    api
      .capabilities()
      .then((caps) => live && setWritesOff(!caps.writeEnabled))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // Saved layouts: fetched beside the map, aborted when the area changes or the tab unmounts. A failure only costs the
  // saved positions (the generated layout still draws), so it is a note in the layout bar, never the page error.
  useEffect(() => {
    if (!file || mode !== 'area') return;
    const ctl = new AbortController();
    setLayers(null);
    Promise.all([api.getLayout(file, ctl.signal), api.getPersonalLayout(file, ctl.signal)])
      .then(([shared, personal]) => {
        setLayers({
          file,
          shared: shared.shared,
          personal: personal.status === 'ok' ? personal.doc : undefined,
          personalReason: personal.status === 'ok' ? null : personal.reason,
          loadError: null,
        });
      })
      .catch((e) => {
        if (ctl.signal.aborted) return;
        setLayers({ file, shared: null, personal: undefined, personalReason: null, loadError: (e as Error).message });
      });
    return () => ctl.abort();
  }, [file, mode]);

  // Spawn overlay (Phase 13): only fetched while toggled on in area mode, so the
  // overlay costs nothing until a builder asks for it. Counts are boot-state mob
  // instances per room from the read-only /spawn aggregate.
  useEffect(() => {
    if (!file || mode !== 'area' || !spawnsActive) return;
    let live = true;
    setSpawnCounts(null);
    setSpawnError(null);
    api
      .spawn(file)
      .then((res) => {
        if (!live) return;
        const counts = new Map<number, number>();
        for (const room of res.rooms) {
          const total = room.mobs.reduce((sum, m) => sum + m.count, 0);
          if (total > 0) counts.set(room.room, total);
        }
        setSpawnCounts(counts);
      })
      .catch((e) => live && setSpawnError((e as Error).message));
    return () => {
      live = false;
    };
  }, [file, mode, spawnsActive]);

  // Live spawn overlay (Phase 14c): reads whatever GET /api/state/live already has, if
  // anything — this tab never itself requests a refresh (Simulate's "Compare live" does
  // that). A 404 ("no snapshot yet") just means the Boot/Live sub-toggle stays hidden;
  // any other failure degrades the same way, since Boot mode still works fine either way.
  useEffect(() => {
    if (!file || mode !== 'area' || !spawnsActive) {
      setLiveSpawnCounts(null);
      setLiveSpawnAgeMs(null);
      return;
    }
    let live = true;
    api
      .stateLive()
      .then((res) => {
        if (!live) return;
        const counts = new Map<number, number>();
        for (const room of res.snapshot.rooms) {
          const total = room.mobs.reduce((sum, [, count]) => sum + count, 0);
          if (total > 0) counts.set(room.vnum, total);
        }
        setLiveSpawnCounts(counts);
        setLiveSpawnAgeMs(res.ageMs);
      })
      .catch(() => {
        if (!live) return;
        setLiveSpawnCounts(null);
        setLiveSpawnAgeMs(null);
      });
    return () => {
      live = false;
    };
  }, [file, mode, spawnsActive]);

  // A live snapshot from a previous area shouldn't linger, mislabeled, under a new one.
  useEffect(() => {
    setSpawnSource('boot');
  }, [file]);

  const spawnSourceActive = spawnSource === 'live' && liveSpawnCounts !== null;
  const effectiveSpawnCounts = spawnSourceActive ? liveSpawnCounts : spawnCounts;

  // Fetches the FULL AreaFile (never the /api/map projection — it lacks non-exit
  // room fields and would destroy data if saved) whenever edit mode turns on or
  // the mapped area changes while editing. Also the reset point for staged ops:
  // every fetch here means the base model just changed, so ops from the PREVIOUS
  // base no longer apply.
  useEffect(() => {
    if (!file || mode !== 'area' || !editMode) {
      stagedRestore.current = null;
      setBaseArea(null);
      setBaseHash(undefined);
      setOps([]);
      setPosOps([]);
      return;
    }
    let live = true;
    setAreaLoading(true);
    api
      .getArea(file)
      .then((res) => {
        if (!live) return;
        setBaseArea(res.area);
        setBaseHash(res.baseHash);
        // Coming back from another tab: the staged work is replayed over the area as it is now (E16).
        const back = stagedRestore.current;
        stagedRestore.current = null;
        if (back && back.file === file) {
          const vnums = res.area.sections.flatMap((s) => (s.kind === 'rooms' ? s.rooms.map((r) => r.vnum) : []));
          const kept = restoreStaged(back, vnums);
          setOps(kept.ops);
          setPosOps(kept.posOps);
          if (back.selectedVnum !== null && kept.selectedVnum === null) setSelectedVnum(null);
          if (kept.dropped > 0) {
            err(`restored your staged changes; ${kept.dropped} named a room that no longer exists and ${kept.dropped === 1 ? 'was' : 'were'} dropped`);
          }
        } else {
          setOps([]);
          setPosOps([]);
        }
      })
      .catch((e) => live && setError((e as Error).message))
      .finally(() => live && setAreaLoading(false));
    return () => {
      live = false;
    };
  }, [file, mode, editMode]);

  /** The state of the map as the App should remember it, or null while no area is open. */
  const currentSession = useCallback(
    (over: Partial<MapSession> = {}): MapSession | null => {
      if (!file || mode !== 'area' || stagedRestore.current?.editMode) return null; // not while the staged work is still coming back
      const f = frameRef.current;
      return {
        file,
        layoutChoice,
        editMode,
        tool,
        snap,
        selectedVnum,
        ops,
        posOps,
        frame: f && f.key === `${file}|${layoutChoice}` ? f.frame : null,
        ...over,
      };
    },
    [file, mode, layoutChoice, editMode, tool, snap, selectedVnum, ops, posOps],
  );
  useEffect(() => {
    const s = currentSession();
    if (s) onSessionChange?.(s);
  }, [currentSession, onSessionChange]);
  const onFrameChange = useCallback(
    (frame: MapFrame) => {
      frameRef.current = { key: `${file}|${layoutChoice}`, frame };
      const s = currentSession();
      if (s) onSessionChange?.(s);
    },
    [file, layoutChoice, currentSession, onSessionChange],
  );
  /** Opening a room for editing leaves this tab: the state is handed over first, with the room as the selection. */
  const openRoom = useCallback(
    (ref: ExternalRef) => {
      setSelectedVnum(ref.vnum);
      const s = currentSession({ selectedVnum: ref.vnum });
      if (s) onSessionChange?.(s);
      onOpenRoom?.(ref);
    },
    [currentSession, onSessionChange, onOpenRoom],
  );

  const { area: editedArea, warnings: opWarnings } = useMemo(() => {
    if (!baseArea) return { area: null as AreaFile | null, warnings: [] as string[] };
    return applyOps(baseArea, ops);
  }, [baseArea, ops]);

  // The server already cross-area-resolved exits in the last /api/map fetch (`data`) —
  // reuse it as an oracle so edit mode can still show a portal stub + read-only popover
  // for an EXISTING external exit, while a newly staged one (not in `data`) stays
  // dangling (cross-area exit CREATION is out of scope for this phase).
  const resolveExternal = useCallback(
    (fromVnum: number, door: number, toVnum: number) => {
      const exit = data?.rooms.find((r) => r.vnum === fromVnum)?.exits.find((e) => e.door === door && e.toVnum === toVnum);
      return exit?.external;
    },
    [data],
  );

  // Which saved positions the Layout choice puts over the generated seed (never the layers of another area).
  const chosenLayers = useMemo((): { shared: RoomPositions | null; personal: RoomPositions | null } => {
    if (!layers || layers.file !== file || layers.loadError || layoutChoice === 'seed') return { shared: null, personal: null };
    return {
      shared: (layers.shared?.positions as RoomPositions | undefined) ?? null,
      personal:
        layoutChoice === 'mine' ? applyPosOps((layers.personal?.positions as RoomPositions | undefined) ?? null, posOps) : null,
    };
  }, [layers, file, layoutChoice, posOps]);

  // Moving needs the Mine layout and a personal layer to save into; the radio says why when it is off.
  const moveBlockedReason =
    layoutChoice !== 'mine'
      ? 'Switch the Layout to Mine to move rooms'
      : layers?.personal === undefined
        ? `Moving rooms needs a personal layout: ${layers?.personalReason ?? 'it could not be read'}`
        : null;
  const activeTool: MapTool = tool === 'move' && moveBlockedReason === null ? 'move' : 'connect';
  const writesOffReason = writesOff ? 'Disk writes are disabled on this server' : null;
  // New rooms live only in the staged exit changes until those are saved; the layout save would name rooms the file lacks.
  const newRoomsStaged = ops.some((o) => o.op === 'addRoom');
  const layoutSaveBlockedReason =
    writesOffReason ?? (newRoomsStaged ? 'Save the new rooms first: Save in the staged exit changes also saves their positions' : null);

  const seedEditLayout = useMemo(
    () => (editedArea ? layoutArea(areaToMapRooms(editedArea, resolveExternal)) : null),
    [editedArea, resolveExternal],
  );
  const editLayout = useMemo(
    () => (seedEditLayout ? resolveLayout(seedEditLayout, chosenLayers.shared, chosenLayers.personal) : null),
    [seedEditLayout, chosenLayers],
  );
  const viewLayout = useMemo(
    () => (layout ? resolveLayout(layout, chosenLayers.shared, chosenLayers.personal) : null),
    [layout, chosenLayers],
  );

  const activeLayout = editMode ? editLayout : viewLayout;

  const noRoomsToShare = !activeLayout || activeLayout.rooms.length === 0;
  // The shared layout names every room of the area, so each must be on disk: no staged exit changes (they may hold new rooms).
  const saveSharedBlockedReason =
    writesOffReason ??
    (layers?.loadError
      ? 'Saved layouts could not be read'
      : ops.length > 0
        ? 'Save or discard the staged exit changes first: the shared layout names rooms that must be on disk'
        : noRoomsToShare
          ? 'There are no rooms to place'
          : null);
  const exportBlockedReason = noRoomsToShare ? 'There are no rooms to export' : null;

  /** Whether any exit joins the two rooms, either way: a drop next to a room that is already linked offers no second link. */
  const isLinked = useCallback(
    (a: number, b: number) => {
      const rooms = editedArea?.sections.find((s): s is RoomsSection => s.kind === 'rooms')?.rooms ?? [];
      const exitsTo = (from: number, to: number) => rooms.find((r) => r.vnum === from)?.exits.some((e) => e.toVnum === to) ?? false;
      return exitsTo(a, b) || exitsTo(b, a);
    },
    [editedArea],
  );

  const resolveExit = useCallback(
    (from: number, door: number): RoomExit | undefined => {
      const section = editedArea?.sections.find((s): s is RoomsSection => s.kind === 'rooms');
      return section?.rooms.find((r) => r.vnum === from)?.exits.find((e) => e.door === door);
    },
    [editedArea],
  );

  /** Staged ops would silently vanish on any area/mode switch — confirm first. */
  const guardDiscard = useCallback(() => {
    if (ops.length === 0 && posOps.length === 0) return true;
    return window.confirm(
      ops.length === 0 ? 'Discard unsaved room moves?' : posOps.length === 0 ? 'Discard unsaved exit changes?' : 'Discard unsaved exit changes and room moves?',
    );
  }, [ops, posOps]);

  const toggleEditMode = useCallback(() => {
    if (editMode && !guardDiscard()) return;
    setEditMode((v) => !v);
  }, [editMode, guardDiscard]);

  const openPortal = useCallback(
    (target: string) => {
      if (!guardDiscard()) return;
      setFile(target);
    },
    [guardDiscard],
  );

  const onCreateExit = useCallback(
    (from: number, door: number, to: number, twoWay: boolean, locks: number, key: number) => {
      setOps((prev) => [...prev, { op: 'addExit', from, door, to, twoWay, locks, key }]);
    },
    [],
  );

  const onUpdateExit = useCallback((from: number, door: number, locks: number, key: number) => {
    setOps((prev) => [...prev, { op: 'updateExit', from, door, locks, key }]);
  }, []);

  const onRemoveExit = useCallback((from: number, door: number, alsoReverse: boolean) => {
    setOps((prev) => [...prev, { op: 'removeExit', from, door, alsoReverse }]);
  }, []);

  /** A staged move of a room that only exists as a staged addRoom must go with it (it has no room to be saved for). */
  const dropMovesOfRemovedRooms = useCallback((removed: ExitOp[]) => {
    const gone = new Set(removed.flatMap((o) => (o.op === 'addRoom' ? [o.vnum] : [])));
    if (gone.size > 0) setPosOps((prev) => prev.filter((o) => !gone.has(o.vnum)));
  }, []);

  const undoOp = useCallback(
    (index: number) => {
      dropMovesOfRemovedRooms(ops.filter((_, i) => i === index));
      setOps((prev) => prev.filter((_, i) => i !== index));
    },
    [ops, dropMovesOfRemovedRooms],
  );

  const onMoveRoom = useCallback((vnum: number, at: Position) => {
    setPosOps((prev) => stagePlace(prev, { op: 'place', vnum, x: at.x, y: at.y }));
    setSelectedVnum(vnum);
  }, []);
  const onMoveRejected = useCallback((text: string) => setToast({ kind: 'err', text }), []);

  const undoPosOp = useCallback((index: number) => {
    setPosOps((prev) => prev.filter((_, i) => i !== index));
  }, []);

  /** Saves the staged moves into the caller's personal layer, naming the revision that was loaded so a change elsewhere is a 409. */
  const savePositions = async (areaSaved?: string) => {
    if (!file || !layers || layers.personal === undefined || posOps.length === 0) return;
    setSavingLayout(true);
    try {
      const merged = applyPosOps((layers.personal?.positions as RoomPositions | undefined) ?? null, posOps);
      const res = await api.putPersonalLayout(file, layers.personal?.rev ?? null, merged);
      setLayers((l) => (l && l.file === file ? { ...l, personal: res.personal } : l));
      setPosOps([]);
      ok(areaSaved ? `${areaSaved} and your layout` : 'saved your layout');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Your personal layout changed elsewhere (another tab): load it, keep the staged moves over it, and ask for a second Save.
        const fresh = await api.getPersonalLayout(file).catch(() => null);
        if (fresh?.status === 'ok') setLayers((l) => (l && l.file === file ? { ...l, personal: fresh.doc } : l));
        err(
          `${areaSaved ? `${areaSaved}, but your` : 'your'} personal layout was changed somewhere else: it was reloaded and your staged moves are kept. Save again to apply them`,
        );
      } else {
        err(
          areaSaved
            ? `${areaSaved}, but saving your layout failed: ${(e as Error).message}. Your room moves are kept: use Save layout to retry`
            : `saving your layout failed: ${(e as Error).message}`,
        );
      }
    } finally {
      setSavingLayout(false);
    }
  };

  /** Deletes the personal layer, so the map falls back to the shared layout; staged moves go with it. */
  const resetMyLayout = async () => {
    if (!file) return;
    if (!window.confirm(`Delete your personal layout of ${file} and go back to the shared one?${posOps.length > 0 ? ' Your staged room moves are discarded too.' : ''}`)) return;
    try {
      await api.deletePersonalLayout(file);
      setLayers((l) => (l && l.file === file ? { ...l, personal: null } : l));
      setPosOps([]);
      ok('your personal layout was reset');
    } catch (e) {
      err(`reset failed: ${(e as Error).message}`);
    }
  };

  /** The positions of every room as drawn now (the Layout choice and any staged moves included). */
  const drawnPositions = (): RoomPositions =>
    Object.fromEntries((activeLayout?.rooms ?? []).map((r) => [r.vnum, { x: r.x, y: r.y }]));

  /** Saves the layout on screen as the shared one: whole cells, naming the revision that was loaded so a change elsewhere is a 409. */
  const saveToShared = async () => {
    if (!file || !layers) return;
    const { positions, rounded } = toWholeCells(drawnPositions());
    const asked = window.confirm(
      `Save the layout you see as the shared layout of ${file}? Everyone who opens this area gets it.${
        rounded > 0 ? ` ${rounded} free position${rounded === 1 ? '' : 's'} will be rounded to whole cells.` : ''
      }`,
    );
    if (!asked) return;
    setSavingShared(true);
    try {
      const res = await api.putSharedLayout(file, layers.shared?.rev ?? null, positions);
      setLayers((l) => (l && l.file === file ? { ...l, shared: res.shared } : l));
      ok(`saved the shared layout of ${file} (v${res.shared?.rev})`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        const fresh = await api.getLayout(file).catch(() => null);
        if (fresh) setLayers((l) => (l && l.file === file ? { ...l, shared: fresh.shared } : l));
        err('the shared layout was changed by someone else: it was reloaded and your work is kept. Save to shared again to replace it');
      } else {
        err(`saving the shared layout failed: ${(e as Error).message}`);
      }
    } finally {
      setSavingShared(false);
    }
  };

  /** Downloads the layout on screen as a layout file (whole cells), the hand-off to the Mapper. */
  const exportLayout = () => {
    const { positions, rounded } = toWholeCells(drawnPositions());
    const blob = new Blob([makeLayoutFile(file as string, positions)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(file as string).replace(/\.are$/, '')}.layout.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    const count = Object.keys(positions).length;
    ok(`exported ${count} room${count === 1 ? '' : 's'}${rounded > 0 ? ` (${rounded} free position${rounded === 1 ? '' : 's'} rounded to whole cells)` : ''}`);
  };

  /** Reads a layout file and stages what it says as moves in the personal layout: nothing is saved until the builder reviews and saves. */
  const importLayout = (picked: File) => {
    const reader = new FileReader();
    reader.onerror = () => err(`could not read ${picked.name}`);
    reader.onload = () => {
      const rooms = activeLayout?.rooms ?? [];
      const current: RoomPositions = Object.fromEntries(rooms.map((r) => [r.vnum, { x: r.x, y: r.y }]));
      const plan = planLayoutImport(
        typeof reader.result === 'string' ? reader.result : '',
        file as string,
        rooms.map((r) => r.vnum),
        current,
      );
      if (!plan.ok) {
        err(`could not import ${picked.name}: ${plan.error}`);
        return;
      }
      setPosOps((prev) => plan.ops.reduce(stagePlace, prev));
      const listed = plan.skipped.slice(0, 10).join(', ');
      ok(
        `imported ${picked.name}: ${plan.matched} room${plan.matched === 1 ? '' : 's'} placed (${plan.ops.length} moved)${
          plan.moved > 0 ? `, ${plan.moved} shared a cell and moved to a free one` : ''
        }${plan.skipped.length > 0 ? `; not in this area: ${listed}${plan.skipped.length > 10 ? ` and ${plan.skipped.length - 10} more` : ''}` : ''}. Review it, then Save layout`,
      );
    };
    reader.readAsText(picked);
  };

  const roomNameOf = (vnum: number): string | undefined =>
    editedArea?.sections.find((s): s is RoomsSection => s.kind === 'rooms')?.rooms.find((r) => r.vnum === vnum)?.name ??
    data?.rooms.find((r) => r.vnum === vnum)?.name;

  const addRoomBlockedReason = !editedArea ? 'The area is still loading' : conflict ? 'Resolve the save conflict first' : null;

  /** "+ Add room": stages a room with the next free number and, when moving is possible, a spot near the middle of the screen. */
  const addRoomOnMap = () => {
    if (!editedArea || !editLayout) return;
    const vnum = nextFreeVnum(editedArea);
    if (vnum === null) {
      err("This area has no free room number left in its range: widen the range on the Areas tab first");
      return;
    }
    setOps((prev) => [...prev, { op: 'addRoom', vnum }]);
    setSelectedVnum(vnum);
    if (moveBlockedReason !== null) {
      ok(`added room #${vnum}: it stays where the generated layout puts it (${moveBlockedReason})`);
      return;
    }
    const at = nearestFreeCell(editLayout, (centerCellRef.current as () => Position)());
    setPosOps((prev) => stagePlace(prev, { op: 'place', vnum, x: at.x, y: at.y }));
    setTool('move');
  };

  /** Pulls the canonical post-save state back in — both the edit-mode base model and the view-mode projection. */
  const refetchAfterSave = async (targetFile: string) => {
    const [freshArea, freshMap] = await Promise.all([api.getArea(targetFile), api.areaMap(targetFile)]);
    setBaseArea(freshArea.area);
    setBaseHash(freshArea.baseHash);
    setData(freshMap);
    setLayout(layoutArea(freshMap.rooms));
    return freshArea.area;
  };

  const doPreviewSave = async () => {
    if (!file || !editedArea) return;
    try {
      setPreview(await api.preview(file, editedArea));
    } catch (e) {
      err(`preview failed: ${(e as Error).message}`);
    }
  };

  const doSave = async () => {
    if (!file || !editedArea) return;
    setSaving(true);
    try {
      const r = await api.save(file, editedArea, baseHash);
      setOps([]);
      setPreview(null);
      setConflict(false);
      await refetchAfterSave(file);
      const saved = `saved ${file}${r.backupPath ? ' (backup written)' : ''}`;
      // The area is on disk now; its staged room moves follow into the personal layer (a failure there keeps them for a retry, E7).
      if (posOps.length > 0 && layers?.personal !== undefined) await savePositions(saved);
      else ok(saved);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        err(`someone else saved ${file} since you loaded it — resolve the conflict below`);
      } else {
        err(`save failed: ${(e as Error).message}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const conflictReload = async () => {
    if (!file) return;
    if (!window.confirm(`Discard YOUR staged exit changes to ${file} and reload what is on disk now?`)) return;
    setOps([]);
    setPreview(null);
    setConflict(false);
    const fresh = await refetchAfterSave(file);
    // Moves of rooms that only existed in the discarded changes have no room to be saved for now (E8).
    const present = new Set((fresh.sections.find((s): s is RoomsSection => s.kind === 'rooms')?.rooms ?? []).map((r) => r.vnum));
    const kept = posOps.filter((o) => present.has(o.vnum));
    setPosOps(kept);
    const dropped = posOps.length - kept.length;
    ok(
      `reloaded ${file} from disk — your staged exit changes were discarded${dropped > 0 ? `, and ${dropped} staged room move${dropped === 1 ? '' : 's'} of rooms that no longer exist` : ''}`,
    );
  };

  const conflictSaveAnyway = async () => {
    if (!file || !editedArea) return;
    if (!window.confirm(`Overwrite ${file} with YOUR version, discarding the other builder's save? A backup of theirs is taken first.`))
      return;
    try {
      const r = await api.save(file, editedArea); // no baseHash: unconditional
      setOps([]);
      setPreview(null);
      setConflict(false);
      await refetchAfterSave(file);
      const saved = `saved ${file} over the conflicting version${r.backupPath ? ' (their version is in the backup)' : ''}`;
      if (posOps.length > 0 && layers?.personal !== undefined) await savePositions(saved);
      else ok(saved);
    } catch (e) {
      err(`save failed: ${(e as Error).message}`);
    }
  };

  return (
    <div className="mb-map-page">
      <div className="mb-map-toolbar">
        <div className="mb-map-mode" role="group" aria-label="Map mode">
          <button
            type="button"
            className={mode === 'area' ? 'mb-map-mode-btn mb-map-mode-btn--active' : 'mb-map-mode-btn'}
            onClick={() => {
              if (!guardDiscard()) return;
              setMode('area');
            }}
          >
            Area
          </button>
          <button
            type="button"
            className={mode === 'world' ? 'mb-map-mode-btn mb-map-mode-btn--active' : 'mb-map-mode-btn'}
            onClick={() => {
              if (!guardDiscard()) return;
              setMode('world');
            }}
          >
            World
          </button>
        </div>
        {mode === 'area' ? (
          <label className="mb-map-picker">
            Area{' '}
            <select
              value={file ?? ''}
              onChange={(e) => {
                if (!guardDiscard()) return;
                setFile(e.target.value);
              }}
              aria-label="Area to map"
            >
              {areas.map((a) => (
                <option key={a.file} value={a.file}>
                  {a.name ? `${a.name} (${a.file})` : a.file}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {mode === 'area' && layers && layers.file === file ? (
          <MapLayoutBar
            choice={layoutChoice}
            onChoice={setLayoutChoice}
            layoutLocked={posOps.length > 0}
            sharedRev={layers.shared?.rev ?? null}
            personalRev={layers.personal === undefined ? undefined : (layers.personal?.rev ?? null)}
            personalReason={layers.personalReason}
            loadError={layers.loadError}
            exportBlockedReason={exportBlockedReason}
            onExport={exportLayout}
            edit={
              editMode
                ? {
                    tool: activeTool,
                    onTool: setTool,
                    moveBlockedReason,
                    snap,
                    onSnap: setSnap,
                    resetBlockedReason: writesOffReason,
                    addRoomBlockedReason,
                    onAddRoom: addRoomOnMap,
                    saveSharedBlockedReason: savingShared ? 'Saving…' : saveSharedBlockedReason,
                    onSaveShared: () => void saveToShared(),
                    importBlockedReason: moveBlockedReason,
                    onImport: importLayout,
                    onReset: () => void resetMyLayout(),
                  }
                : undefined
            }
          />
        ) : null}
        {mode === 'area' ? (
          <button
            type="button"
            className={editMode ? 'mb-map-mode-btn mb-map-mode-btn--active' : 'mb-map-mode-btn'}
            aria-pressed={editMode}
            onClick={toggleEditMode}
          >
            Edit exits
          </button>
        ) : null}
        {mode === 'area' ? (
          <label
            className="mb-map-spawn-toggle"
            title={editMode ? 'Disabled while editing exits — staged changes would make counts misleading' : undefined}
          >
            <input
              type="checkbox"
              checked={showSpawns}
              disabled={editMode}
              onChange={(e) => setShowSpawns(e.target.checked)}
            />{' '}
            Spawns
          </label>
        ) : null}
        {mode === 'area' && spawnsActive && liveSpawnCounts ? (
          <span className="mb-map-spawn-source" role="radiogroup" aria-label="Spawn data source">
            <label>
              <input type="radio" name="mb-spawn-source" checked={spawnSource === 'boot'} onChange={() => setSpawnSource('boot')} />
              Boot
            </label>
            <label>
              <input type="radio" name="mb-spawn-source" checked={spawnSource === 'live'} onChange={() => setSpawnSource('live')} />
              Live{liveSpawnAgeMs !== null ? ` (${Math.max(0, Math.round(liveSpawnAgeMs / 1000))}s ago)` : ''}
            </label>
          </span>
        ) : null}
        {editMode && opWarnings.length > 0 ? (
          <span className="mb-map-edit-warning" role="status">
            {opWarnings.length} warning{opWarnings.length === 1 ? '' : 's'}
          </span>
        ) : null}
        {mode === 'area' && data ? (
          <span className="mb-map-meta">
            {editMode && editLayout ? editLayout.rooms.length : data.rooms.length} rooms
            {layout && layout.portals.length > 0 ? ` · ${layout.portals.length} cross-area exits` : ''}
            {editMode
              ? activeTool === 'move'
                ? ' · move tool: drag a room to a new spot (or press an arrow key on a focused room), then Save layout'
                : ' · edit mode: drag a room onto another to add an exit, click an edge to change or remove it'
              : ' · drag to pan, wheel to zoom, click a room to edit'}
          </span>
        ) : null}
      </div>

      {error ? <p className="mb-map-error">{error}</p> : null}
      {mode === 'area' && showSpawns && spawnError ? (
        <p className="mb-map-error">Spawn overlay unavailable: {spawnError}</p>
      ) : null}

      {mode === 'area' ? (
        <div className="mb-map-legend" aria-label="Map legend">
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--edge" /> two-way
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--oneway" /> one-way →
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--nonreturning" /> non-returning →
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--loop" /> loops back
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--door" /> door / locked
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--warp" /> teleport (script)
          </span>
          <span>
            <i className="mb-legend-swatch mb-legend-swatch--external" /> cross-area
          </span>
          {showSpawns && spawnSourceActive ? (
            <span>
              <i className="mb-legend-swatch mb-legend-swatch--spawn-live" /> mobs live now (count)
            </span>
          ) : showSpawns ? (
            <span>
              <i className="mb-legend-swatch mb-legend-swatch--spawn" /> mobs at boot (count)
            </span>
          ) : null}
        </div>
      ) : null}

      {editMode && ops.length > 0 ? (
        <div className="mb-map-tray" aria-label="Staged exit changes">
          <div className="mb-map-tray-header">
            <span>{ops.length} staged change{ops.length === 1 ? '' : 's'}</span>
            <button
              type="button"
              onClick={() => {
                dropMovesOfRemovedRooms(ops);
                setOps([]);
              }}
            >
              Discard all
            </button>
            <button
              type="button"
              className="mb-map-tray-save"
              disabled={saving || conflict}
              aria-label={`Save (${ops.length})`}
              onClick={() => void doPreviewSave()}
            >
              Save ({ops.length})
            </button>
          </div>
          <ul className="mb-map-tray-list">
            {ops.map((op, i) => (
              <li key={i}>
                <span>{describeOp(op, baseArea ?? { sections: [] })}</span>
                <button type="button" aria-label={`Undo staged change ${i + 1}`} onClick={() => undoOp(i)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {editMode && posOps.length > 0 ? (
        <div className="mb-map-tray" aria-label="Staged room moves">
          <div className="mb-map-tray-header">
            <span>
              {posOps.length} staged room move{posOps.length === 1 ? '' : 's'}
            </span>
            <button type="button" onClick={() => setPosOps([])}>
              Discard moves
            </button>
            <button
              type="button"
              className="mb-map-tray-save"
              disabled={savingLayout || layoutSaveBlockedReason !== null}
              title={layoutSaveBlockedReason ?? undefined}
              aria-label={`Save layout (${posOps.length})`}
              onClick={() => void savePositions()}
            >
              Save layout ({posOps.length})
            </button>
          </div>
          <ul className="mb-map-tray-list">
            {posOps.map((op, i) => (
              <li key={op.vnum}>
                <span>{describePosOp(op, (vnum) => roomNameOf(vnum))}</span>
                <button type="button" aria-label={`Undo staged move ${i + 1}`} onClick={() => undoPosOp(i)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {editMode && conflict && file ? (
        <ConflictPanel file={file} onReload={() => void conflictReload()} onSaveAnyway={() => void conflictSaveAnyway()} />
      ) : editMode && preview ? (
        <div className="mb-map-save-confirm">
          <PreviewPane preview={preview} />
          <div className="mb-map-popover-actions">
            <button type="button" onClick={() => void doSave()} disabled={saving}>
              {saving ? 'Saving…' : 'Confirm save'}
            </button>
            <button type="button" onClick={() => setPreview(null)} disabled={saving}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {mode === 'world' ? (
        <WorldMap
          onOpenArea={(f) => {
            if (!guardDiscard()) return;
            setFile(f);
            setMode('area');
          }}
        />
      ) : (loading && !layout) || (layout && layers?.file !== file) ? (
        <p className="mb-map-loading">Loading map…</p>
      ) : editMode && areaLoading && !editLayout ? (
        <p className="mb-map-loading">Loading area for editing…</p>
      ) : activeLayout && file ? (
        activeLayout.rooms.length === 0 && !editMode ? (
          <p className="mb-map-empty">This area has no rooms yet.</p>
        ) : (
          <>
            {activeLayout.rooms.length === 0 ? (
              <p className="mb-map-empty">This area has no rooms yet: use + Add room to place the first one.</p>
            ) : null}
          <AreaMapSvg
            key={`${file}|${layoutChoice}`}
            file={file}
            layout={activeLayout}
            spawnCounts={spawnsActive ? effectiveSpawnCounts ?? undefined : undefined}
            spawnLive={spawnsActive && spawnSourceActive}
            editMode={editMode}
            tool={activeTool}
            snap={snap}
            onMoveRoom={onMoveRoom}
            onMoveRejected={onMoveRejected}
            isLinked={isLinked}
            selectedVnum={selectedVnum}
            centerCellRef={centerCellRef}
            focusVnum={initialFocus && initialFocus.file === file ? initialFocus.vnum : null}
            onOpenRoom={openRoom}
            onOpenPortal={openPortal}
            initialFrame={frameSeed?.frame ?? null}
            onFrameChange={onFrameChange}
            onCreateExit={onCreateExit}
            resolveExit={resolveExit}
            onUpdateExit={onUpdateExit}
            onRemoveExit={onRemoveExit}
          />
          </>
        )
      ) : null}
    </div>
  );
}
