// apps/game-client/src/features/worldmap/roomDots.ts
//
// The "you are here" dot and the floor labels of the map window. The pan and zoom geometry that used to sit beside them moved to
// services/shattered-maps-core/src/viewport.ts (shared with the map editor page); this file keeps what only the game client draws.

import type { PicturePoint as Point } from '@shatteredarchive/shattered-maps-core';

/** The middle of an SVG polygon's points attribute ("x,y x,y ..."), or null when it holds no usable point. */
export function polygonCenter(points: string | null | undefined): Point | null {
  if (!points) return null;
  const pairs = points
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number))
    .filter((p) => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pairs.length === 0) return null;
  const sum = pairs.reduce((acc, p) => ({ x: acc.x + p[0], y: acc.y + p[1] }), { x: 0, y: 0 });
  return { x: sum.x / pairs.length, y: sum.y / pairs.length };
}

/** A room less likely than this gets no dot. */
export const MIN_DOT_CONFIDENCE = 0.02;
/** The most dots drawn at once (the likeliest rooms): a large area of look-alikes must not fill the picture. */
export const MAX_DOTS = 200;

export interface Dot {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

/**
 * The "you are here" dot on an SVG polygon's tile. The surer the position, the tighter and more solid the dot. `below` moves it down out
 * of the middle, where a tile's stair arrows are. Null when the points hold no usable point.
 */
export function polygonDot(points: string | null | undefined, confidence = 1, below = false): Dot | null {
  const centre = polygonCenter(points);
  if (!centre) return null;
  const xs = (points as string)
    .trim()
    .split(/\s+/)
    .map((pair) => Number(pair.split(',')[0]))
    .filter(Number.isFinite);
  const tile = Math.max(...xs) - Math.min(...xs);
  const c = Math.min(1, Math.max(0, confidence));
  return {
    x: centre.x,
    y: below ? centre.y + (0.55 * tile) / 2 : centre.y,
    r: Math.max(3, tile * (0.12 + 0.3 * (1 - c))),
    opacity: 0.35 + 0.65 * c,
  };
}

/** The shortest label of a floor: G for the ground, +2 above it, -1 below it. */
export function floorLabel(z: number): string {
  return z === 0 ? 'G' : z > 0 ? `+${z}` : String(z);
}

/** The same in words, for tooltips and the status line. */
export function floorName(z: number): string {
  return z === 0 ? 'Ground floor' : z > 0 ? `Up ${z}` : `Down ${-z}`;
}
