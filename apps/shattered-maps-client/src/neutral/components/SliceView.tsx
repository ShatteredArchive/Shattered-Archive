import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import PanZoomButtons from './PanZoomButtons';
import { ZOOM_STEP } from '../panZoom';
import { usePanZoom } from '../usePanZoom';
import { buildIndex, marksOfSvg, renderSvg, roundPosition, sliceMap, worldSlice, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { placeIn } from '../goto';
import type { ArrangeTarget, LandMode } from '../arrange';
import { DRAG_SLOP, cellsMoved, nextFreeCell, originOf, readStep, roomsOfTarget, scaleOf, targetOf, type ArrangeGrain, type Cell } from '../arrangeDrag';
import type { ItemStatus } from '../review';
import { busiestFloor, children, floorsOf, type Focus } from '../zoom';
import { FLOORS_MODES, GHOSTS_BY_MODE, loadView, saveView, type FloorsMode } from '../viewSettings';
import styles from '../../styles/SliceView.module.scss';

/**
 * One level of the map. The picture is the core's own `renderSvg` (every text in it escaped; no script, style sheet or external
 * reference), so what the exporter writes and what the viewer shows are the same drawing: confirmed links solid, candidates dashed,
 * conflicts red, an exit whose target is unknown a stub ending in `?`, a link that leaves the page a stub ending in an arrow.
 * The drawing cannot be tabbed through, so the same rooms are also listed as buttons beside it.
 */

/** More rooms than this are listed as buttons; the rest are in the picture. */
export const MAX_LISTED_ROOMS = 300;

/** More boxes than this that have no place yet are not each offered a Place button (a catalog has hundreds). */
const MAX_PLACE_LISTED = 30;

export interface SliceViewProps {
  map: MapFile;
  focus: Focus;
  floor: number | null;
  onFloor: (floor: number | null) => void;
  onFocus: (focus: Focus) => void;
  onSelectRoom: (id: string) => void;
  /** A stairs arrow, or an exit that leaves the picture, was clicked: go to that room (its place may be on another floor, subzone or area). Not given: those clicks do nothing. */
  onGoTo?: (roomId: string) => void;
  /** The rooms a search found: the ones this picture draws get a ring (an attribute set by the same effect as the selection's). */
  matches?: ReadonlySet<string>;
  /** A number that goes up each time the picture should take the keyboard focus (after a choice from a list beside it). */
  focusRequest?: number;
  selectedRoom: string | null;
  /** Review status of a room, to mark the picture (candidates view); `undefined` marks nothing. */
  statusOf?: (roomId: string) => ItemStatus;
  /**
   * Given, the picture can be arranged: a press and drag on a continent (world), an area (continent), a subzone's rooms (area) or a room
   * (subzone) lands it on a whole cell and reports where. The room view has nothing to move by hand (its neighbours are derived).
   * With `freeAllowed` (the host allows free placement) a drop lands on a hundredth of a cell when `placement` is `free` or Alt is held at the drop; without it every drop snaps.
   */
  arrange?: {
    onMove: (target: ArrangeTarget, x: number, y: number, mode: LandMode) => void;
    /** At an area: move the room pressed (the default) or its whole subzone. */
    grain?: ArrangeGrain;
    /** The way the editor has chosen to land a drop (default `snap`). */
    placement?: LandMode;
    /** The host allows free placement; without it the drop always snaps. */
    freeAllowed?: boolean;
  };
}

/** What a press in the picture is doing: the thing under it, where it started, and the whole-cell step it has reached. */
interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  target: ArrangeTarget;
  origin: Cell;
  step: Cell;
  scale: number;
  svg: SVGSVGElement;
  moving: { el: Element; opacity: string | null }[];
  moved: boolean;
  cells: Cell;
  /** How the cells were worked out (Alt can change it during a drag). */
  mode: LandMode;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The outline of where a drag would land: light enough for the dark sheet the picture is drawn on (3:1 against it). */
const GHOST_STROKE = '#64b5f6';

const FLOORS_LABEL: Readonly<Record<FloorsMode, string>> = {
  this: 'This floor only',
  near: 'Nearby floors (2 up and down)',
  all: 'All floors',
};

/** The drawn pieces a move carries: the box, or the tiles (and names) of the rooms. */
function piecesOf(root: Element, map: MapFile, target: ArrangeTarget): Element[] {
  const byAttr = (name: string, ids: ReadonlySet<string>): Element[] => [...root.querySelectorAll(`[${name}]`)].filter((el) => ids.has(el.getAttribute(name) as string));
  if (target.level === 'continent') return byAttr('data-continent', new Set([target.id]));
  if (target.level === 'area') return byAttr('data-area', new Set([target.id]));
  const ids = new Set(roomsOfTarget(map, target));
  return [...byAttr('data-room', ids), ...byAttr('data-name-of', ids)];
}

/** Dims what is being moved and draws a dashed outline where it would land. */
function showGhost(drag: Drag): void {
  drag.svg.querySelector('[data-ghost]')?.remove();
  for (const { el } of drag.moving) el.setAttribute('opacity', '0.35');
  const boxes = drag.moving.map(({ el }) => (el as SVGGraphicsElement).getBBox?.()).filter((b): b is DOMRect => b !== undefined);
  if (boxes.length === 0) return;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const ghost = document.createElementNS(SVG_NS, 'rect');
  const set = (name: string, value: string | number): void => ghost.setAttribute(name, String(value));
  set('data-ghost', 'true');
  set('x', left + drag.cells.x * drag.step.x);
  set('y', top + drag.cells.y * drag.step.y);
  set('width', Math.max(...boxes.map((b) => b.x + b.width)) - left);
  set('height', Math.max(...boxes.map((b) => b.y + b.height)) - top);
  set('fill', 'none');
  set('stroke', GHOST_STROKE);
  set('stroke-width', 2);
  set('stroke-dasharray', '6 4');
  set('pointer-events', 'none');
  drag.svg.appendChild(ghost);
}

function clearGhost(drag: Drag): void {
  drag.svg.querySelector('[data-ghost]')?.remove();
  for (const { el, opacity } of drag.moving) {
    if (opacity === null) el.removeAttribute('opacity');
    else el.setAttribute('opacity', opacity);
  }
}

export default function SliceView({ map, focus, floor, onFloor, onFocus, onSelectRoom, onGoTo, matches, focusRequest, selectedRoom, statusOf, arrange }: SliceViewProps) {
  const slice = useMemo(() => (focus.level === 'world' ? worldSlice(map) : sliceMap(map, focus.level, focus.id)), [map, focus]);
  const kids = useMemo(() => children(map, focus), [map, focus]);
  const drag = useRef<Drag | null>(null);

  // the world and a continent are pictures of boxes (continents, areas) on one grid; the other levels are pictures of rooms
  const boxes = focus.level === 'world' || focus.level === 'continent';
  const arranging = arrange !== undefined && focus.level !== 'room';
  // arranging an area moves its subzones, so its rooms are all drawn together (the chooser, which keeps each subzone's own grid apart, is for reading)
  const chooser = focus.level === 'area' && kids.length > 1 && !arranging;
  // a continent whose areas have no placement has nothing to draw: the picture would be an empty sheet with a list of names
  const unplacedContinent = boxes && slice !== null && !slice.areas.some((a) => a.placement !== null);
  const rooms = useMemo(() => slice?.rooms ?? [], [slice]);
  const floors = useMemo(() => floorsOf(rooms), [rooms]);
  // where the exits that leave the picture lead (their rooms are not in this slice, so the whole map is asked); built only when there is one to list
  const leavesAny = slice !== null && slice.links.some((l) => l.offPage && l.to !== null);
  const wholeMap = useMemo(() => (leavesAny ? buildIndex(map) : null), [leavesAny, map]);
  const z = floor ?? busiestFloor(rooms);
  // the other floors shown faintly behind the drawn one: a choice kept in this browser, read once; the running value is what saving returns (what a reload reads)
  const [view, setView] = useState(() => loadView());
  // floors belong to an area or a subzone: the world, a continent and a room draw no floor
  const floored = !boxes && focus.level !== 'room';
  const ghosts = floored ? GHOSTS_BY_MODE[view.floors] : 0;
  // the selected room's tangled exits are drawn out, when that room is on the drawn picture (on the drawn floor; the room picture holds only its own floor)
  const traced = useMemo(() => {
    if (selectedRoom === null || boxes) return undefined;
    const room = rooms.find((r) => r.id === selectedRoom);
    return room?.coords !== undefined && (focus.level === 'room' || (room.coords.z ?? 0) === z) ? selectedRoom : undefined;
  }, [selectedRoom, boxes, rooms, focus.level, z]);
  const svg = useMemo(() => {
    if (slice === null || chooser || unplacedContinent) return '';
    // the slice's frame (not the drawn floor's) on every floor, so changing floor moves nothing under the view
    return renderSvg(slice, {
      layout: 'grid',
      theme: 'dark',
      z: focus.level === 'room' ? undefined : z,
      ...(floored ? { align: 'slice' as const, ghosts } : {}),
      ...(traced !== undefined ? { trace: traced } : {}),
    });
  }, [slice, chooser, unplacedContinent, focus.level, z, floored, ghosts, traced]);
  // PageUp and PageDown: the next floor above or below that has rooms; at the ends, or with one floor, nothing happens and the key is left to the browser
  const stepFloor = (step: 1 | -1): void => {
    const at = floors.findIndex((f) => f.z === z);
    const next = floors[at + step];
    if (next) onFloor(next.z);
  };
  // the legend lists only the marks the drawn picture holds (the renderer names them in data-marks)
  const marks = useMemo(() => marksOfSvg(svg), [svg]);
  // React sets the markup again whenever it is handed a new object, even for the same string: one object per drawing, so a pan or a zoom (which
  // render this component again) never has the browser parse and lay out the whole svg a second time
  const markup = useMemo(() => ({ __html: svg }), [svg]);
  // pan and zoom move a CSS-transformed stage, so the svg above is not drawn again; a new level or id fits the picture, the same one keeps the view
  const { attachViewport, attachStage, stage, stageStyle, canZoomIn, canZoomOut, zoomBy, fitAll, swallowClick, markDragged, ...gestures } = usePanZoom({
    viewKey: `${focus.level}:${focus.id}`,
    svg,
    onFloor: floored && floors.length > 1 ? stepFloor : undefined,
  });

  // the viewport takes the keyboard after a choice made beside it (the search results): its element is kept for that, and handed to the hook as before
  const viewportEl = useRef<HTMLDivElement | null>(null);
  const holdViewport = useCallback(
    (el: HTMLDivElement | null): void => {
      viewportEl.current = el;
      attachViewport(el);
    },
    [attachViewport],
  );
  useEffect(() => {
    if (focusRequest) viewportEl.current?.focus();
  }, [focusRequest]);

  // Escape lets go of a drag: nothing moves (and the event is marked used, so the page's own Escape, which clears the search rings, leaves it alone)
  useEffect(() => {
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !drag.current) return;
      event.preventDefault();
      clearGhost(drag.current);
      drag.current = null;
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  // mark the rooms the curator has already decided on, and the selected one, on the drawn tiles
  useEffect(() => {
    const root = stage;
    if (!root) return;
    root.querySelectorAll('[data-room]').forEach((el) => {
      const id = el.getAttribute('data-room') ?? '';
      const status = statusOf?.(id);
      if (status && status !== 'candidate') el.setAttribute('data-review', status);
      else el.removeAttribute('data-review');
      if (id === selectedRoom) el.setAttribute('data-selected', 'true');
      else el.removeAttribute('data-selected');
      if (matches?.has(id)) el.setAttribute('data-match', 'true');
      else el.removeAttribute('data-match');
    });
  }, [svg, statusOf, selectedRoom, matches, stage]);

  if (slice === null) return <p className={styles.empty}>Nothing to show here.</p>;

  // boxes (continents or areas) with rooms in them and no place yet, and the cell beside the placed ones where one would go
  const placeable = boxes ? slice.areas.filter((a) => a.placement === null && a.rooms > 0) : [];
  const free = nextFreeCell(slice.areas.flatMap((a) => (a.placement === null ? [] : [a.placement])));

  const click = (event: MouseEvent<HTMLDivElement>): void => {
    if (swallowClick()) return; // the click that ends a drag is not a choice
    const target = event.target as Element;
    // an exit that leaves the picture, or a stairs arrow: go to the room it names (exit first, then a faint floor, then the stairs, then a room, as in the game client)
    const leaves = target.closest('[data-offpage-to]')?.getAttribute('data-offpage-to');
    if (leaves && onGoTo) {
      onGoTo(leaves);
      return;
    }
    // a faint floor behind the drawn one: a click on it chooses that floor
    const ghostFloor = Number(target.closest('[data-ghost-floor]')?.getAttribute('data-ghost-floor'));
    if (floors.some((f) => f.z === ghostFloor)) {
      onFloor(ghostFloor);
      return;
    }
    const stairs = target.closest('[data-stairs-to]')?.getAttribute('data-stairs-to');
    if (stairs && onGoTo) {
      onGoTo(stairs);
      return;
    }
    const room = target.closest('[data-room]')?.getAttribute('data-room');
    if (room) {
      onSelectRoom(room);
      return;
    }
    const area = target.closest('[data-area]')?.getAttribute('data-area');
    if (area) onFocus({ level: 'area', id: area });
    const continent = target.closest('[data-continent]')?.getAttribute('data-continent');
    if (continent) onFocus({ level: 'continent', id: continent });
  };

  // A press on a movable thing is only a click until it travels past the slope; then the picture takes the pointer (so the drag goes on outside it),
  // an outline shows the cell it would land on, and letting go reports the cell once. A drop that moves nothing reports nothing.
  // The press decides the gesture: a press on a movable thing arranges and never pans (it returns true, the pan does not start); a press on
  // the empty sheet, or any press while Arrange is off, pans and never arranges.
  const press = (event: ReactPointerEvent<HTMLDivElement>): boolean => {
    if (!arrange || !arranging || event.button !== 0 || event.isPrimary === false) return false;
    const target = targetOf(map, focus, event.target as Element, arrange.grain);
    const origin = target ? originOf(map, target) : null;
    const svg = event.currentTarget.querySelector('svg');
    const step = readStep(svg);
    if (!target || !origin || !svg || !step) return false;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      target,
      origin,
      step,
      scale: scaleOf(svg),
      svg,
      moving: piecesOf(event.currentTarget, map, target).map((el) => ({ el, opacity: el.getAttribute('opacity') })),
      moved: false,
      cells: { x: 0, y: 0 },
      mode: 'snap',
    };
    return true;
  };
  /** A drop lands freely only when the host allows it and the editor chose free placement or Alt is held. */
  const landModeOf = (event: { altKey: boolean }): LandMode => (arrange?.freeAllowed && (arrange.placement === 'free' || event.altKey) ? 'free' : 'snap');
  const dragTo = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointerId) return;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_SLOP) return;
      d.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    const mode = landModeOf(event);
    const cells = cellsMoved(dx, dy, d.scale, d.step, mode, d.origin);
    if (cells.x !== d.cells.x || cells.y !== d.cells.y || mode !== d.mode || !d.svg.querySelector('[data-ghost]')) {
      d.cells = cells;
      d.mode = mode;
      showGhost(d);
    }
  };
  const drop = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointerId) return;
    drag.current = null;
    if (!d.moved) return;
    markDragged();
    clearGhost(d);
    // Alt is read from this pointer event only; if it changed since the last move the landing is worked out again from where the pointer let go
    const mode = landModeOf(event);
    const cells = mode === d.mode ? d.cells : cellsMoved(event.clientX - d.startX, event.clientY - d.startY, d.scale, d.step, mode, d.origin);
    if (arrange && (cells.x !== 0 || cells.y !== 0)) arrange.onMove(d.target, roundPosition(d.origin.x + cells.x), roundPosition(d.origin.y + cells.y), mode);
  };
  const letGo = (): void => {
    if (!drag.current) return;
    clearGhost(drag.current);
    drag.current = null;
  };
  const open = (event: MouseEvent<HTMLDivElement>): void => {
    const room = (event.target as Element).closest('[data-room]')?.getAttribute('data-room');
    if (room) onFocus({ level: 'room', id: room });
  };

  const unknown = slice.links.filter((l) => l.state === 'unknown-target');
  const conflicts = slice.links.filter((l) => l.state === 'conflict');
  const leaving = slice.links.filter((l) => l.offPage && l.to !== null);
  const titleOf = new Map(rooms.map((r) => [r.id, r.title]));
  const onThisFloor = focus.level === 'room' ? rooms : rooms.filter((r) => r.coords !== undefined && (r.coords.z ?? 0) === z);
  const listed = onThisFloor.slice(0, MAX_LISTED_ROOMS);
  // the key for the search ring is there only while a ringed room is on the drawn picture
  const ringed = matches === undefined ? 0 : onThisFloor.filter((r) => matches.has(r.id)).length;

  return (
    <section className={styles.view} aria-label={`Map of ${slice.title}`}>
      <h2 className={styles.title}>{slice.title}</h2>

      {chooser ? (
        <div className={styles.chooser}>
          <p>
            This area has {kids.length} subzones, each laid out on its own grid. Choose one to see it.
          </p>
          <ul className={styles.kids}>
            {kids.map((kid) => (
              <li key={kid.id}>
                <button type="button" onClick={() => onFocus({ level: kid.level, id: kid.id })}>
                  {kid.name} <span className={styles.count}>{kid.rooms} rooms</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {floored && floors.length > 1 && (
            <div className={styles.floorBar}>
              <div className={styles.floors} role="group" aria-label="Floor">
                {floors.map((f) => (
                  <button key={f.z} type="button" aria-pressed={f.z === z} className={f.z === z ? styles.active : undefined} onClick={() => onFloor(f.z)}>
                    Floor {f.z} <span className={styles.count}>{f.rooms}</span>
                  </button>
                ))}
              </div>
              <label className={styles.otherFloors}>
                Other floors
                <select value={view.floors} onChange={(event) => setView(saveView({ floors: event.target.value as FloorsMode }).view)}>
                  {FLOORS_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {FLOORS_LABEL[mode]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {floored && svg.includes('data-ghosts="skipped"') && (
            <p className={styles.note} role="status">
              The other floors hold too many rooms to draw faintly behind this one, so they are left out. Choose a floor from the list above.
            </p>
          )}
          {unplacedContinent ? (
            <p className={styles.empty}>
              {focus.level === 'world'
                ? 'No continent has been placed on the world map yet, so there is nothing to draw: choose a continent from the list.'
                : 'No area of this continent has been placed on its map yet, so there is nothing to draw: choose an area from the list.'}
            </p>
          ) : (
            <>
              <PanZoomButtons
                canZoomIn={canZoomIn}
                canZoomOut={canZoomOut}
                onZoomIn={() => zoomBy(ZOOM_STEP)}
                onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
                onFit={fitAll}
              />
              <div
                className={styles.viewport}
                ref={holdViewport}
                role="group"
                tabIndex={0}
                aria-label="Map picture. Drag the empty sheet to move it, scroll to zoom, arrow keys move, plus and minus zoom, Home fits the picture."
                data-arranging={arranging ? 'true' : undefined}
                onClick={click}
                onDoubleClick={open}
                onPointerDown={(event) => gestures.onPointerDown(event, press(event))}
                onPointerMove={(event) => {
                  dragTo(event);
                  gestures.onPointerMove(event);
                }}
                onPointerUp={(event) => {
                  drop(event);
                  gestures.onPointerUp(event);
                }}
                onPointerCancel={(event) => {
                  letGo();
                  gestures.onPointerCancel(event);
                }}
                onKeyDown={gestures.onKeyDown}
              >
                <div className={styles.stage} ref={attachStage} style={stageStyle} dangerouslySetInnerHTML={markup} />
              </div>
            </>
          )}
          {arranging && arrange && boxes && placeable.length > 0 && (
            <div className={styles.place}>
              <p>Not placed yet. Place one next to the others, then drag it where it belongs.</p>
              <ul aria-label="Not placed yet">
                {placeable.slice(0, MAX_PLACE_LISTED).map((box) => (
                  <li key={box.id}>
                    <button type="button" onClick={() => arrange.onMove({ level: focus.level === 'world' ? 'continent' : 'area', id: box.id }, free.x, free.y, 'snap')}>
                      Place {box.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!boxes && (
            <ul className={styles.legend} aria-label="How to read the map">
              {marks.has('walked') && <li data-kind="confirmed">solid line: walked both ways</li>}
              {marks.has('candidate') && <li data-kind="candidate">dashed: seen once, or imported</li>}
              {marks.has('conflict') && <li data-kind="conflict">red, dotted: two sightings disagree</li>}
              {marks.has('gap') && <li data-kind="unknown">? an exit that goes somewhere unknown</li>}
              {marks.has('offpage') && <li data-kind="offpage">→ a link that leaves this page</li>}
              {marks.has('twist') && <li data-kind="twist">round chip on a room's edge: the exit on that side does not lead straight on</li>}
              {marks.has('teleport') && <li data-kind="teleport">square chip: an exit that lands far away (a teleport)</li>}
              {marks.has('pill') && <li data-kind="pill">IN way in · OUT leaves the area · END dead end · 1-WAY no way back</li>}
              {svg.includes('data-sectors=') && <li data-kind="terrain">tile colour: the terrain of the room (grey: not known yet)</li>}
              {marks.has('maze') && <li data-kind="hexagon">amber or purple tile: a maze, or a room with such an exit</li>}
              {ringed > 0 && <li data-kind="match">yellow ring: a room that matches your search</li>}
              {svg.includes('data-layer="trace"') && <li data-kind="trace">coloured curve with an arrow: where each tangled exit of the selected room lands (that room is ringed in the same colour)</li>}
            </ul>
          )}
          {!boxes && (
            <p className={styles.counts} aria-live="polite">
              <span data-kind="unknown">{unknown.length} unknown exit{unknown.length === 1 ? '' : 's'}</span>
              <span data-kind="conflict">{conflicts.length} conflict{conflicts.length === 1 ? '' : 's'}</span>
              <span data-kind="offpage">{leaving.length} leaving the page</span>
              {slice.unplaced.length > 0 && <span data-kind="unplaced">{slice.unplaced.length} without a position</span>}
            </p>
          )}
        </>
      )}

      {boxes && kids.length > 0 && (
        <>
          <ul className={styles.kids} aria-label={focus.level === 'world' ? 'Continents' : 'Areas'}>
            {kids
              .filter((kid) => kid.rooms > 0)
              .map((kid) => (
                <li key={kid.id}>
                  <button type="button" onClick={() => onFocus({ level: kid.level, id: kid.id })}>
                    {kid.name} <span className={styles.count}>{kid.rooms} rooms</span>
                  </button>
                </li>
              ))}
          </ul>
          {kids.some((kid) => kid.rooms === 0) && (
            <details className={styles.list}>
              <summary>Areas with no rooms yet ({kids.filter((kid) => kid.rooms === 0).length})</summary>
              <ul aria-label="Areas with no rooms">
                {kids
                  .filter((kid) => kid.rooms === 0)
                  .slice(0, MAX_LISTED_ROOMS)
                  .map((kid) => (
                    <li key={kid.id}>
                      <button type="button" onClick={() => onFocus({ level: kid.level, id: kid.id })}>
                        {kid.name}
                      </button>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </>
      )}

      {!chooser && !boxes && (
        <details className={styles.list} open={listed.length <= 40}>
          <summary>
            Rooms on this {focus.level === 'room' ? 'view' : `floor (${onThisFloor.length})`}
          </summary>
          <ul>
            {listed.map((room) => (
              <li key={room.id}>
                <button type="button" aria-pressed={room.id === selectedRoom} onClick={() => onSelectRoom(room.id)}>
                  {room.title}
                </button>
                <button type="button" className={styles.zoomIn} aria-label={`Zoom in to ${room.title}`} onClick={() => onFocus({ level: 'room', id: room.id })}>
                  ⤢
                </button>
              </li>
            ))}
          </ul>
          {onThisFloor.length > listed.length && <p className={styles.count}>Showing the first {listed.length} of {onThisFloor.length}; zoom in to a subzone for fewer.</p>}
        </details>
      )}

      {leaving.length > 0 && onGoTo && wholeMap && !boxes && !chooser && (
        <details className={styles.list}>
          <summary>Leaving this page ({leaving.length})</summary>
          <ul>
            {leaving.slice(0, MAX_LISTED_ROOMS).map((link) => (
              <li key={link.id}>
                <button type="button" onClick={() => onGoTo(link.to as string)}>
                  {titleOf.get(link.from) ?? link.from} {link.dir} → {placeIn(wholeMap, link.to as string)?.title ?? 'a room that is not in this map'}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {(unknown.length > 0 || conflicts.length > 0) && !boxes && !chooser && (
        <details className={styles.list}>
          <summary>Gaps and conflicts ({unknown.length + conflicts.length})</summary>
          <ul>
            {[...unknown, ...conflicts].slice(0, MAX_LISTED_ROOMS).map((link) => (
              <li key={link.id}>
                <button type="button" onClick={() => onSelectRoom(link.from)}>
                  {titleOf.get(link.from) ?? link.from} {link.dir}: {link.state === 'conflict' ? 'sightings disagree' : 'unknown target'}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
