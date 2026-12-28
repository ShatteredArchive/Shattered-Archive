import type { PicturePoint, PictureRect } from '@shatteredarchive/shattered-maps-core';

/**
 * The pure half of panning and zooming the picture: how far a wheel turn zooms, what a key does, where the drawn floor lies inside the
 * svg, and how far the picture moved when it was drawn again. The geometry itself (zoomAt, fit, panBy) is the core's `viewport.ts`, the
 * same copy the web game client's map window uses.
 */

/** Zoom factor of one button press or one `+`/`-` key (the game client's step). */
export const ZOOM_STEP = 1.25;
/** Pixels one arrow key moves the picture. */
export const KEY_PAN = 48;

const WHEEL_RATE = 0.0015;
/** A wheel event is worth at most this many pixels, so one turn cannot throw the zoom across the whole range. */
const WHEEL_MAX_PX = 400;
const LINE_PX = 16;
const PAGE_PX = 400;

/**
 * The zoom factor of one wheel event. `deltaMode` 1 (lines) and 2 (pages) are what a mouse wheel reports in Firefox, so they are turned into
 * pixels first. Scrolling down (a positive delta) zooms out. A delta of 0, or one that is not a number, changes nothing.
 */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;
  const px = deltaY * (deltaMode === 1 ? LINE_PX : deltaMode === 2 ? PAGE_PX : 1);
  return Math.exp(-Math.max(-WHEEL_MAX_PX, Math.min(WHEEL_MAX_PX, px)) * WHEEL_RATE);
}

export type KeyAction =
  | { kind: 'pan'; dx: number; dy: number }
  | { kind: 'zoom'; factor: number }
  | { kind: 'fit' }
  | { kind: 'floor'; step: 1 | -1 };

/** The part of a keyboard event that decides what it does (so a test needs no real event). */
export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  target?: EventTarget | null;
}

const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** True when the key was typed into something that takes text or a choice (the search box, the other-floors select). */
function typingIn(target: EventTarget | null | undefined): boolean {
  return target instanceof Element && target.closest(TYPING) !== null;
}

/**
 * What a key does to the picture, or `null` when it is none of the picture's business: a key typed in a field, a key with Ctrl, Alt or
 * Meta held (the browser's own zoom, back and forward), or a key the picture does not use. Shift is allowed, since `+` needs it on many
 * keyboards. The caller calls `preventDefault` only for a key that returned an action.
 */
export function keyAction(event: KeyLike): KeyAction | null {
  if (event.ctrlKey || event.altKey || event.metaKey || typingIn(event.target)) return null;
  switch (event.key) {
    case 'ArrowLeft':
      return { kind: 'pan', dx: KEY_PAN, dy: 0 };
    case 'ArrowRight':
      return { kind: 'pan', dx: -KEY_PAN, dy: 0 };
    case 'ArrowUp':
      return { kind: 'pan', dx: 0, dy: KEY_PAN };
    case 'ArrowDown':
      return { kind: 'pan', dx: 0, dy: -KEY_PAN };
    case '+':
    case '=':
      return { kind: 'zoom', factor: ZOOM_STEP };
    case '-':
      return { kind: 'zoom', factor: 1 / ZOOM_STEP };
    case 'Home':
      return { kind: 'fit' };
    case 'PageUp':
      return { kind: 'floor', step: 1 };
    case 'PageDown':
      return { kind: 'floor', step: -1 };
    default:
      return null;
  }
}

/**
 * The part of the drawing to fit: the rooms of the drawn floor (the renderer's `data-bounds`, "x y width height"), else the whole svg. The
 * svg's own size is the fallback for a picture with no bounds. A picture that has none of these is an empty rectangle, which `fit` answers
 * with the identity view.
 */
export function contentRect(svg: Element | null | undefined): PictureRect {
  const parts = (svg?.getAttribute('data-bounds') ?? '').trim().split(/\s+/).map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
  return { x: 0, y: 0, width: Number(svg?.getAttribute('width')) || 0, height: Number(svg?.getAttribute('height')) || 0 };
}

/** The middle of a drawn tile or box, from its own attributes (a polygon's points, a rectangle, a circle); `null` when it has none. */
function centreOf(el: Element): PicturePoint | null {
  const num = (name: string): number => Number(el.getAttribute(name));
  const points = el.getAttribute('points');
  if (points !== null) {
    const pairs = points
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number))
      .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pairs.length === 0) return null;
    return { x: pairs.reduce((s, p) => s + p[0], 0) / pairs.length, y: pairs.reduce((s, p) => s + p[1], 0) / pairs.length };
  }
  if (el.hasAttribute('width') && el.hasAttribute('height') && Number.isFinite(num('x')) && Number.isFinite(num('y')))
    return { x: num('x') + num('width') / 2, y: num('y') + num('height') / 2 };
  if (el.hasAttribute('cx') && el.hasAttribute('cy') && Number.isFinite(num('cx')) && Number.isFinite(num('cy'))) return { x: num('cx'), y: num('cy') };
  return null;
}

/** Where each room, area or continent of a picture is drawn (its middle, in the picture's pixels), keyed by what it is. */
export function anchorsOf(svg: Element | null | undefined): Map<string, PicturePoint> {
  const anchors = new Map<string, PicturePoint>();
  if (!svg) return anchors;
  for (const attr of ['data-room', 'data-area', 'data-continent']) {
    svg.querySelectorAll(`[${attr}]`).forEach((el) => {
      const key = `${attr}:${el.getAttribute(attr)}`;
      if (anchors.has(key)) return;
      const centre = centreOf(el);
      if (centre) anchors.set(key, centre);
    });
  }
  return anchors;
}

/**
 * How far the picture moved (in its own pixels) between two drawings of the same view; `null` when no tile or box is in both. A frame that
 * grows or shifts when an arrange move lands moves every tile with it, so the view is shifted back by this much and what the person was
 * looking at stays where it was on the screen. The answer is the shift MOST tiles share (the first one met on a tie): a thing that was itself
 * dragged has moved by more, and measuring on it would carry the view after it and leave everything else behind (found at the owner's test:
 * one room dropped far away left the rest of the picture outside the window).
 */
export function anchorOffset(before: ReadonlyMap<string, PicturePoint>, after: ReadonlyMap<string, PicturePoint>): PicturePoint | null {
  const shifts = new Map<string, { offset: PicturePoint; count: number }>();
  let best: { offset: PicturePoint; count: number } | null = null;
  for (const [key, was] of before) {
    const now = after.get(key);
    if (!now) continue;
    const offset = { x: now.x - was.x, y: now.y - was.y };
    const id = `${Math.round(offset.x * 1000)},${Math.round(offset.y * 1000)}`;
    const seen = shifts.get(id) ?? { offset, count: 0 };
    seen.count += 1;
    shifts.set(id, seen);
    if (best === null || seen.count > best.count) best = seen;
  }
  return best?.offset ?? null;
}
