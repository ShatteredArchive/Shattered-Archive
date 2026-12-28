import { LIMITS } from './schema.js';

/**
 * Where something sits on a grid. A position (a room's `x` and `y`, a box's `x`, `y`, `w`, `h`) is a number with at most two decimals,
 * so a drag can land between whole cells; a floor (`z`) stays a whole number. Every reader of a map or a layout file shares this one rule.
 */

/** The smallest step of a position: a hundredth of a cell. */
export const POSITION_STEP = 0.01;

/** How close two things on one floor may be, in cells, in both directions at once: nearer than this they would draw on top of each other. */
export const MIN_APART = 0.5;

/** A value rounded to hundredths (never `-0`). A finite number stays a finite number; anything else is the caller's mistake. */
export function roundPosition(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** Whether `value` is a position: finite, within the grid limit, and exactly what rounding to hundredths would leave (so `0.1 + 0.2` is not one). */
export const isPosition = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= LIMITS.maxCoord && roundPosition(value) === value;

export interface Spot {
  x: number;
  y: number;
}

/** True when two spots are closer than `apart` cells in both directions (compared after rounding to hundredths, so float noise never decides). */
export function tooClose(a: Spot, b: Spot, apart: number = MIN_APART): boolean {
  return roundPosition(Math.abs(a.x - b.x)) < apart && roundPosition(Math.abs(a.y - b.y)) < apart;
}

/**
 * Which places on a floor are taken, for the checks "is something in the way" and "is this cell free". A room on a whole cell is kept as a key
 * (so a map of whole cells is checked exactly as it always was: the cell a point rounds to). A room between cells is kept as a point and
 * blocks a point that lies within half a cell of it, the same window a whole cell has (from half a cell below up to half a cell above), so
 * two rooms half a cell apart are two places, never one.
 */
export class Places {
  private readonly whole = new Set<string>();
  private readonly loose: { x: number; y: number; z: number }[] = [];

  add(x: number, y: number, z = 0): void {
    if (Number.isInteger(x) && Number.isInteger(y)) this.whole.add(`${x},${y},${z}`);
    else this.loose.push({ x, y, z });
  }

  has(x: number, y: number, z = 0): boolean {
    if (this.whole.has(`${Math.round(x)},${Math.round(y)},${z}`)) return true;
    return this.loose.some((p) => p.z === z && p.x > x - 0.5 && p.x <= x + 0.5 && p.y > y - 0.5 && p.y <= y + 0.5);
  }
}
