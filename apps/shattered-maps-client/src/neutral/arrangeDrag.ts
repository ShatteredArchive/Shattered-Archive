import type { MapFile, Room } from '@shatteredarchive/shattered-maps-core';
import { roundPosition } from '@shatteredarchive/shattered-maps-core';
import { land, type ArrangeTarget, type LandMode } from './arrange';
import type { Focus } from './zoom';

/**
 * The pure half of dragging in the picture: which thing a press landed on, where that thing is now, and how many cells a pointer movement
 * is. The picture is the core's SVG; it says how far one grid step is in its own units (`data-step`), and the page measures how those
 * units are scaled on screen, so a drag in pixels becomes whole cells without the page knowing any renderer constant.
 */

/** Pixels a press may move before it is a drag and not a click. */
export const DRAG_SLOP = 4;

export interface Cell {
  x: number;
  y: number;
}

/** The step of the grid in picture units, from the root's `data-step="<x> <y>"`; `null` when it is missing or not two positive numbers. */
export function readStep(svg: Element | null): Cell | null {
  const parts = (svg?.getAttribute('data-step') ?? '').trim().split(/\s+/).map(Number);
  return parts.length === 2 && parts.every((n) => Number.isFinite(n) && n > 0) ? { x: parts[0], y: parts[1] } : null;
}

/** How many screen pixels one picture unit takes: the drawn width over the width of the view box (1 when either is unknown). */
export function scaleOf(svg: Element | null): number {
  const box = (svg?.getAttribute('viewBox') ?? '').trim().split(/\s+/).map(Number);
  const drawn = svg?.getBoundingClientRect().width ?? 0;
  return box.length === 4 && box[2] > 0 && drawn > 0 ? drawn / box[2] : 1;
}

/**
 * A movement in pixels as cells, so that the thing lands where the pointer is: on the nearest whole cell (the default) or the nearest hundredth
 * (free placement). The rounding is of where it would stand (`origin` plus the movement), not of the movement alone, so a thing that sits between
 * cells and is dropped with the snap way lands on the cell the outline shows. For a thing on a whole cell the two are the same.
 */
export function cellsMoved(dxPx: number, dyPx: number, scale: number, step: Cell, mode: LandMode = 'snap', origin: Cell = { x: 0, y: 0 }): Cell {
  const to = (px: number, one: number, from: number): number => roundPosition(land(from + px / scale / one, mode) - from) + 0;
  return { x: to(dxPx, step.x, origin.x), y: to(dyPx, step.y, origin.y) };
}

const live = (room: Room): boolean => room.aliasOf === undefined;

/** The subzone that holds a room, or `undefined`. */
function subzoneOfRoom(map: MapFile, roomId: string) {
  for (const continent of map.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones) if (subzone.rooms.some((r) => live(r) && r.id === roomId)) return subzone;
  return undefined;
}

/**
 * What a press on a room moves when the picture is an area's (its subzones are drawn together): the room itself (`room`, the default of the
 * page) or the whole subzone it is in (`zone`). Other levels have one answer and ignore it.
 */
export type ArrangeGrain = 'room' | 'zone';

/** What a press on a drawn element would move at this focus, or `null` (a room's own level and the room view have nothing to move by hand). */
export function targetOf(map: MapFile, focus: Focus, element: Element, grain: ArrangeGrain = 'zone'): ArrangeTarget | null {
  const attr = (name: string): string | null => element.closest(`[${name}]`)?.getAttribute(name) ?? null;
  if (focus.level === 'world') {
    const id = attr('data-continent');
    return id ? { level: 'continent', id } : null;
  }
  if (focus.level === 'continent') {
    const id = attr('data-area');
    return id ? { level: 'area', id } : null;
  }
  const room = attr('data-room');
  if (!room) return null;
  if (focus.level === 'area' && grain === 'zone') {
    const subzone = subzoneOfRoom(map, room);
    return subzone ? { level: 'subzone', id: subzone.id } : null;
  }
  return focus.level === 'subzone' || focus.level === 'area' ? { level: 'room', id: room } : null;
}

/** The cell a thing is on now: its box's corner, a subzone block's top-left corner of its placed rooms, a room's cell. `null` when it has none. */
export function originOf(map: MapFile, target: ArrangeTarget): Cell | null {
  if (target.level === 'continent') {
    const p = map.continents.find((c) => c.id === target.id)?.placement;
    return p ? { x: p.x, y: p.y } : null;
  }
  const areas = map.continents.flatMap((c) => c.areas);
  if (target.level === 'area') {
    const p = areas.find((a) => a.id === target.id)?.placement;
    return p ? { x: p.x, y: p.y } : null;
  }
  const subzones = areas.flatMap((a) => a.subzones);
  if (target.level === 'subzone') {
    const rooms = (subzones.find((s) => s.id === target.id)?.rooms ?? []).filter((r) => live(r) && r.coords !== undefined);
    if (rooms.length === 0) return null;
    return { x: Math.min(...rooms.map((r) => r.coords!.x)), y: Math.min(...rooms.map((r) => r.coords!.y)) };
  }
  const room = subzones.flatMap((s) => s.rooms).find((r) => live(r) && r.id === target.id);
  return room?.coords ? { x: room.coords.x, y: room.coords.y } : null;
}

/** The ids of the drawn rooms a block move carries along (a subzone's live rooms), or the room itself. */
export function roomsOfTarget(map: MapFile, target: ArrangeTarget): string[] {
  if (target.level === 'room') return [target.id];
  if (target.level !== 'subzone') return [];
  const subzone = map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones)).find((s) => s.id === target.id);
  return (subzone?.rooms ?? []).filter(live).map((r) => r.id);
}

/** Where to put a thing that has no place yet: one gap to the right of the placed ones, on their top row (continents or areas share a grid). */
export function nextFreeCell(placed: readonly { x: number; y: number; w?: number }[]): Cell {
  if (placed.length === 0) return { x: 0, y: 0 };
  return { x: Math.max(...placed.map((p) => p.x + (p.w ?? 1))) + 1, y: Math.min(...placed.map((p) => p.y)) };
}
