// apps/game-client/src/components/MapContinentView.tsx
//
// A continent's picture for browsing: its areas as boxes with the exits between them, drawn by the shared renderer. Drag moves it, the wheel (or
// the + and - buttons) zooms, a press on a box chooses that area. When the map has placed its continents the picker also offers the World: the
// continents as boxes, and a press on one opens that continent. The list is the keyboard way in; this picture is for the pointer.
//
// The picture is the renderer's SVG put in with dangerouslySetInnerHTML on purpose: renderSvg escapes every name it writes.

import React from 'react';
import { IDENTITY, fit, panBy, renderSvg, zoomAt, type Size, type View } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapIndex } from '../features/worldmap/api';
import { continentSlice, continentsByName, hasWorldPicture, worldSlice } from '../features/worldmap/continent';
import styles from '../styles/WorldMapWindow.module.scss';

export interface MapContinentViewProps {
  index: WorldMapIndex;
  /** The area shown in the window: its continent opens first and its box is marked. */
  currentId: string | null;
  onChoose: (areaId: string) => void;
}

const FALLBACK_BOX: Size = { width: 320, height: 240 };
const ZOOM_STEP = 1.25;
/** A press that moves less than this is a click, not the start of a drag. */
const DRAG_SLOP = 4;
/** The picker's value for the world picture; no continent id can equal it (an id is a slug of letters, digits and hyphens). */
const WORLD = ':world';

const MapContinentView: React.FC<MapContinentViewProps> = ({ index, currentId, onChoose }) => {
  const continents = React.useMemo(() => continentsByName(index), [index]);
  const [chosen, setChosen] = React.useState<string | null>(null);
  const worldOffered = React.useMemo(() => hasWorldPicture(index), [index]);
  // the World is only ever chosen on purpose: a map that stops offering it (a newer index) falls back to the continent of the area shown
  const world = chosen === WORLD && worldOffered;
  const continentId = (chosen !== WORLD ? chosen : null) ?? index.areas.find((a) => a.id === currentId)?.continentId ?? continents[0]?.id ?? '';
  const slice = React.useMemo(
    () => (world ? worldSlice(index) : continentSlice(index, continentId)),
    [index, continentId, world],
  );
  const html = React.useMemo(() => ({ __html: renderSvg(slice, { layout: 'grid', theme: 'dark' }) }), [slice]);

  const viewportRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [pose, setPose] = React.useState<View>(IDENTITY);

  const boxSize = (): Size => {
    const el = viewportRef.current as HTMLDivElement;
    return el.clientWidth > 0 && el.clientHeight > 0 ? { width: el.clientWidth, height: el.clientHeight } : FALLBACK_BOX;
  };
  const fitAll = (): void => {
    const svg = stageRef.current?.querySelector('svg');
    const width = Number(svg?.getAttribute('width')) || 0;
    const height = Number(svg?.getAttribute('height')) || 0;
    setPose(fit({ x: 0, y: 0, width, height }, boxSize()));
  };
  const zoomBy = (factor: number): void => {
    const box = boxSize();
    setPose((p) => zoomAt(p, factor, box.width / 2, box.height / 2));
  };

  React.useLayoutEffect(() => {
    for (const box of Array.from(stageRef.current?.querySelectorAll('[data-area]') ?? []))
      if (box.getAttribute('data-area') === currentId) box.setAttribute('data-current', 'true');
    fitAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new picture is fitted; nothing else moves the view the player made
  }, [html]);

  // the wheel needs a non-passive listener (React's onWheel cannot stop the page scrolling)
  React.useEffect(() => {
    const el = viewportRef.current as HTMLDivElement;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      setPose((p) => zoomAt(p, Math.exp(-event.deltaY * 0.0015), event.clientX - rect.left, event.clientY - rect.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const drag = React.useRef<{ id: number; startX: number; startY: number; lastX: number; lastY: number; moved: boolean } | null>(null);
  const suppressClick = React.useRef(false);
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== undefined && event.button !== 0) return;
    suppressClick.current = false;
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
    // not captured yet: a captured plain press would send its click to the viewport instead of the box
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    if (!d.moved && Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < DRAG_SLOP) return;
    if (!d.moved) event.currentTarget.setPointerCapture?.(event.pointerId);
    d.moved = true;
    const dx = event.clientX - d.lastX;
    const dy = event.clientY - d.lastY;
    d.lastX = event.clientX;
    d.lastY = event.clientY;
    setPose((p) => panBy(p, dx, dy));
  };
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    suppressClick.current = d.moved;
    drag.current = null;
    if (d.moved) event.currentTarget.releasePointerCapture?.(event.pointerId);
  };
  const onClick = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const target = event.target as Element;
    const continent = target.closest?.('[data-continent]')?.getAttribute('data-continent');
    if (continent) {
      setChosen(continent);
      return;
    }
    const id = target.closest?.('[data-area]')?.getAttribute('data-area');
    if (id) onChoose(id);
  };

  return (
    <div className={styles.continent}>
      <div className={styles.continentBar}>
        <select
          className={styles.continentSelect}
          aria-label="Continent in the picture"
          value={world ? WORLD : continentId}
          onChange={(event) => setChosen(event.target.value)}
        >
          {worldOffered && <option value={WORLD}>World</option>}
          {continents.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="button" className={styles.iconButton} aria-label="Zoom the picture in" onClick={() => zoomBy(ZOOM_STEP)}>
          +
        </button>
        <button type="button" className={styles.iconButton} aria-label="Zoom the picture out" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          −
        </button>
        <button type="button" className={styles.iconButton} aria-label="Fit the continent" onClick={fitAll}>
          ⤢
        </button>
      </div>
      <div
        ref={viewportRef}
        className={styles.continentViewport}
        data-testid="continent-picture"
        aria-label="Continent picture. Drag to move, scroll to zoom, press a box to open its area."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={onClick}
      >
        <div
          ref={stageRef}
          className={styles.stage}
          style={{ transform: `translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})` }}
          dangerouslySetInnerHTML={html}
        />
      </div>
    </div>
  );
};

export default MapContinentView;
