// apps/game-client/src/features/worldmap/route/namedRouteFollow.ts
//
// A named route as a destination. The route service searches to each room of `via` in turn: with exact steps that is every room of the route (and once the
// player is on it, each step must be one way of the map), through waypoints it is the start, the waypoints in route order and the end.

import type { NamedRoute } from '@shatteredarchive/shattered-maps-core';
import type { Destination } from './destination';
import type { NamedRouteMode } from './routeSettings';

export function namedRouteDestination(route: NamedRoute, mode: NamedRouteMode): Destination {
  const last = route.rooms[route.rooms.length - 1];
  const passed =
    mode === 'exact' ? route.rooms : [route.rooms[0], ...route.rooms.slice(1, -1).filter((room) => route.waypoints.includes(room)), last];
  return {
    roomIds: [last],
    via: passed.filter((room, i) => i === 0 || passed[i - 1] !== room),
    exact: mode === 'exact',
    areaIds: route.areaIds,
    label: route.name,
    source: 'named',
  };
}
