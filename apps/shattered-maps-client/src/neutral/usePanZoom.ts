import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { IDENTITY, MAX_SCALE, MIN_SCALE, fit, panBy, zoomAt, type View } from '@shatteredarchive/shattered-maps-core';
import { DRAG_SLOP } from './arrangeDrag';
import { anchorOffset, anchorsOf, contentRect, keyAction, wheelFactor } from './panZoom';

/**
 * Panning and zooming of the picture as a CSS transform of a stage that holds the svg: a pan or a zoom never draws the svg again. The pose
 * (where the picture's corner is inside the viewport, and the magnification) is the core's `View`.
 *
 * Gestures (docs/standards/edge-cases/pointer-interaction.md): a press is only a click until it travels past the slop; the pointer is
 * captured only then (capturing on the press would send the click that ends it to the viewport, so a room could not be clicked); the one click
 * that ends a drag is swallowed. A press the picture's own arranging has already taken (`claimed`) never pans, so one gesture does one thing.
 */

interface Press {
  id: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  moved: boolean;
}

export interface PanZoomOptions {
  /** What the picture is of (level and id). A new one fits the picture; the same one keeps what the person did, whatever is drawn again. */
  viewKey: string;
  /** The drawing. When it changes under the same `viewKey` the view follows the tiles that are in both. */
  svg: string;
  /** PageUp and PageDown (a floor step). Not given: those keys are left alone. */
  onFloor?: (step: 1 | -1) => void;
}

export interface PanZoom {
  /** Give this to the viewport element as its `ref`. */
  attachViewport: (el: HTMLDivElement | null) => void;
  /** Give this to the stage element (the one inside the viewport that holds the svg) as its `ref`. */
  attachStage: (el: HTMLDivElement | null) => void;
  /** The stage element once it is mounted (for reading the drawn svg in an effect). */
  stage: HTMLDivElement | null;
  view: View;
  /** The style of the stage. */
  stageStyle: { transform: string };
  canZoomIn: boolean;
  canZoomOut: boolean;
  zoomBy: (factor: number) => void;
  fitAll: () => void;
  /** A press in the viewport. `claimed`: arranging already took it, so it does not pan. */
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>, claimed: boolean) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  /** True once after a drag, for the click that ends it; the caller then does nothing with that click. */
  swallowClick: () => boolean;
  /** An arrange drag that moved something counts as a drag too: its closing click is swallowed. */
  markDragged: () => void;
}

const boxOf = (el: HTMLElement | null): { width: number; height: number } => ({ width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 });

export function usePanZoom({ viewKey, svg, onFloor }: PanZoomOptions): PanZoom {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<View>(IDENTITY);
  const press = useRef<Press | null>(null);
  const swallow = useRef(false);
  const seen = useRef<{ key: string | null; anchors: Map<string, { x: number; y: number }> }>({ key: null, anchors: new Map() });
  const onFloorRef = useRef(onFloor);
  useEffect(() => {
    onFloorRef.current = onFloor;
  }, [onFloor]);

  const fitAll = useCallback((): void => {
    setView(fit(contentRect(stage?.querySelector('svg')), boxOf(viewport)));
  }, [viewport, stage]);

  // A new picture is fitted; the same one drawn again (an arrange move moved the frame, a data refresh) keeps what the person did, shifted
  // by how far the tiles that are in both pictures moved, so what they were looking at stays at the same screen point.
  useLayoutEffect(() => {
    if (!viewport) return; // not mounted yet: fitting now would record the picture as seen with a box of no size
    const drawn = stage?.querySelector('svg') ?? null;
    const anchors = anchorsOf(drawn);
    if (seen.current.key !== viewKey) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the fit needs the drawn svg and the box's measured size, which exist only after the commit
      if (drawn) setView(fit(contentRect(drawn), boxOf(viewport)));
    } else {
      const moved = anchorOffset(seen.current.anchors, anchors);
      if (moved && (moved.x !== 0 || moved.y !== 0)) setView((v) => ({ scale: v.scale, x: v.x - moved.x * v.scale, y: v.y - moved.y * v.scale }));
    }
    seen.current = { key: viewKey, anchors };
  }, [viewKey, svg, viewport, stage]);

  // The wheel zooms about the pointer. It needs a non-passive listener: React's onWheel is passive, so it cannot stop the page scrolling.
  useEffect(() => {
    if (!viewport) return undefined;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      setView((v) => zoomAt(v, wheelFactor(event.deltaY, event.deltaMode), event.clientX - rect.left, event.clientY - rect.top));
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewport]);

  const zoomBy = useCallback(
    (factor: number): void => {
      const box = boxOf(viewport);
      setView((v) => zoomAt(v, factor, box.width / 2, box.height / 2));
    },
    [viewport],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>, claimed: boolean): void => {
    // a new press starts clean: a drag that ended with no click (released elsewhere) must not swallow the next real click
    swallow.current = false;
    press.current = null;
    if (claimed || event.button !== 0 || event.isPrimary === false) return;
    press.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (!p || p.id !== event.pointerId) return;
    if (!p.moved) {
      if (Math.hypot(event.clientX - p.startX, event.clientY - p.startY) <= DRAG_SLOP) return;
      p.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId); // a drag keeps following the pointer outside the picture
    }
    // the distance is taken now: the updater runs later, after lastX and lastY have moved on
    const dx = event.clientX - p.lastX;
    const dy = event.clientY - p.lastY;
    p.lastX = event.clientX;
    p.lastY = event.clientY;
    setView((v) => panBy(v, dx, dy));
  };
  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (!p || p.id !== event.pointerId) return;
    press.current = null;
    if (p.moved) {
      swallow.current = true;
      event.currentTarget.releasePointerCapture?.(event.pointerId); // only a drag captured it
    }
  };
  const onPointerCancel = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const p = press.current;
    if (!p || p.id !== event.pointerId) return;
    press.current = null;
    if (p.moved) event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const action = keyAction(event);
    if (!action) return;
    if (action.kind === 'floor') {
      if (!onFloorRef.current) return;
      event.preventDefault();
      onFloorRef.current(action.step);
      return;
    }
    event.preventDefault();
    if (action.kind === 'pan') setView((v) => panBy(v, action.dx, action.dy));
    else if (action.kind === 'zoom') zoomBy(action.factor);
    else fitAll();
  };

  const swallowClick = (): boolean => {
    const was = swallow.current;
    swallow.current = false;
    return was;
  };

  return {
    attachViewport: setViewport,
    attachStage: setStage,
    stage,
    view,
    stageStyle: { transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` },
    canZoomIn: view.scale < MAX_SCALE,
    canZoomOut: view.scale > MIN_SCALE,
    zoomBy,
    fitAll,
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel,
    onKeyDown,
    swallowClick,
    markDragged: () => {
      swallow.current = true;
    },
  };
}
