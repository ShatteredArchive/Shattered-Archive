// apps/game-client/src/features/worldmap/route/routeBeyond.ts
//
// Where a route leaves the area on screen, the picture shows the rooms past the edge (the site lists the first one and a short chain). This puts the
// route's own path onto that chain, so the player sees the way carry on through the next zone instead of stopping at the edge: the room the route lands in is
// marked as on the route, and its chain becomes the route's next rooms (their directions, and their names where fog of war allows). The rest of the rooms
// past the edge keep the site's chain. Pure: nothing is loaded here, the route search has already read these rooms.

import type { BeyondRoom } from '@shatteredarchive/shattered-maps-core';
import type { RouteSummary } from './routeService';

/** The most rooms of the route drawn on past the first one beyond the edge (the renderer's own most). */
export const ROUTE_BEYOND_DEPTH = 6;

/**
 * @param beyond  the rooms the site lists past the edge of the area on screen
 * @param summary the route, or null for none
 * @param at      the index in the route's rooms of the room the player is in (steps behind are not drawn)
 * @param drawn   the ids of every room of the area on screen
 * @param visible the rooms fog of war lets the player name; null when fog is off
 */
export function withRouteBeyond(
  beyond: readonly BeyondRoom[],
  summary: RouteSummary | null,
  at: number,
  drawn: ReadonlySet<string>,
  visible: ReadonlySet<string> | null,
): readonly BeyondRoom[] {
  if (summary === null || beyond.length === 0) return beyond;
  const index = new Map(beyond.map((room, i) => [room.id, i] as const));
  let result: BeyondRoom[] | null = null;
  for (let i = at; i < summary.steps.length; i += 1) {
    const landing = summary.rooms[i + 1];
    const slot = index.get(landing);
    // the route leaves the drawn area here, into a room the site lists past the edge
    if (slot === undefined || !drawn.has(summary.rooms[i]) || drawn.has(landing)) continue;
    const next: NonNullable<BeyondRoom['next']>[number][] = [];
    for (let k = i + 1; k < summary.steps.length && next.length < ROUTE_BEYOND_DEPTH; k += 1) {
      const step = summary.steps[k];
      const to = summary.rooms[k + 1];
      // a shortcut has no direction to draw, and a route that comes back into the area carries on there
      if (step.dir === null || drawn.has(to)) break;
      next.push({
        dir: step.dir,
        title: visible === null || visible.has(to) ? (summary.titles[to] ?? '') : '',
        route: true,
      });
    }
    result ??= [...beyond];
    result[slot] = { ...beyond[slot], route: true, next };
  }
  return result ?? beyond;
}
