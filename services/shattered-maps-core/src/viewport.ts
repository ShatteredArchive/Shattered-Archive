// services/shattered-maps-core/src/viewport.ts
//
// The geometry of a picture's pan and zoom, with no DOM and no React. A View says where the picture's own top-left corner is inside the
// viewport box (x, y, in box pixels) and how much it is magnified (scale): a point (px, py) of the picture is shown at (x + px * scale,
// y + py * scale). Every function returns a new View and keeps every number finite and the scale inside [MIN_SCALE, MAX_SCALE].
//
// Moved here from the game client's map window so the web game client and the map editor page share one copy. The point and rectangle
// types are PicturePoint and PictureRect because `Point` and `Rect` already belong to continentLayout.ts and both are exported by the index.

export interface View {
  scale: number;
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface PicturePoint {
  x: number;
  y: number;
}

/** Small enough to fit a whole big area (a floor can be thousands of pixels across) into a small window. */
export const MIN_SCALE = 0.02;
export const MAX_SCALE = 6;
/** The life-size view with the picture's corner at the box's corner. */
export const IDENTITY: View = { scale: 1, x: 0, y: 0 };
/** How close a newly opened area starts: wide enough for an overview, near enough to read the names. */
export const OPENING: View = { scale: 0.7, x: 0, y: 0 };

const finite = (n: number, fallback: number): number => (Number.isFinite(n) ? n : fallback);

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, finite(scale, 1)));
}

/** Pan by a distance in box pixels. */
export function panBy(view: View, dx: number, dy: number): View {
  return { scale: view.scale, x: view.x + finite(dx, 0), y: view.y + finite(dy, 0) };
}

/** Magnify by `factor` around the box point (px, py): the picture point under it stays under it. A factor that would leave the limits stops at them. */
export function zoomAt(view: View, factor: number, px: number, py: number): View {
  const scale = clampScale(view.scale * finite(factor, 1));
  const ratio = scale / view.scale;
  return { scale, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio };
}

/** A rectangle of the picture, in the picture's own pixels. */
export interface PictureRect extends Size, PicturePoint {}

/**
 * The view that shows all of the picture rectangle `content` inside `box` with `pad` pixels around it. Never magnifies past `maxScale` (a
 * one-room area is not blown up). A rectangle that does not start at the picture's corner (the rooms of one floor inside a frame that holds
 * every floor) is centred, not the corner.
 */
export function fit(content: PictureRect, box: Size, pad = 16, maxScale = 1.5): View {
  if (!(content.width > 0) || !(content.height > 0) || !(box.width > 0) || !(box.height > 0)) return IDENTITY;
  const scale = clampScale(
    Math.min(maxScale, (box.width - 2 * pad) / content.width, (box.height - 2 * pad) / content.height),
  );
  return {
    scale,
    x: (box.width - content.width * scale) / 2 - content.x * scale,
    y: (box.height - content.height * scale) / 2 - content.y * scale,
  };
}

/** Keep the scale and put the picture point `target` in the middle of the box. */
export function centerOn(view: View, target: PicturePoint, box: Size): View {
  return { scale: view.scale, x: box.width / 2 - target.x * view.scale, y: box.height / 2 - target.y * view.scale };
}

export interface PlaceInput {
  /** The picture is of another area (or drawn another way) than before: the old position means nothing. */
  areaChanged: boolean;
  current: View;
  content: PictureRect;
  box: Size;
  /** The picture point to look at (the player's room, or the room a neighbouring-area click was for), when it is on this floor. */
  target: PicturePoint | null;
  /** Move to the target even though the area did not change (following the player, or a click that asked for it). */
  centerOnTarget: boolean;
}

/**
 * Where the picture goes after it was drawn again. A new area is shown life-size around its target room, or fitted when there is none;
 * the same area keeps the view the person made, unless they are following the player, who is then brought back to the middle.
 */
export function placeView(input: PlaceInput): View {
  if (input.areaChanged) {
    return input.target ? centerOn(OPENING, input.target, input.box) : fit(input.content, input.box);
  }
  if (input.target && input.centerOnTarget) return centerOn(input.current, input.target, input.box);
  return input.current;
}
