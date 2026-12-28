// apps/game-client/src/features/worldmap/route/destinations.ts
//
// How each place in the window turns into a Destination: a clicked room, a search match (or every match of one area), a whole area, a named part of
// one, a continent. Pure, so the window, the search and the area list build them the same way. A search destination is built from the matches
// the panel already holds, never from a second request: the one match a player wants may sit on a page the panel has not shown (C3).

import type { LoadedArea } from '../api';
import type { MatchArea } from '../search';
import { MAX_DESTINATION_ROOMS, type Destination } from './destination';

/** A room the player clicked on the picture of `areaId`. */
export function roomDestination(room: { id: string; title: string }, areaId: string): Destination {
  return { roomIds: [room.id], areaId, label: room.title, source: 'map' };
}

/** One match of a search (`roomId`), or every match held for the area (`roomId` empty). */
export function matchDestination(area: MatchArea, roomId: string): Destination {
  const one = area.rooms.find((room) => room.roomId === roomId);
  return {
    roomIds: (one ? [one] : area.rooms).map((room) => room.roomId),
    areaId: area.id,
    label: one ? one.label : area.name,
    source: 'search',
  };
}

/** Every room of an area: arriving anywhere in it counts, and the nearest room wins. Null for an area with no room. */
export function areaDestination(area: LoadedArea): Destination | null {
  const roomIds: string[] = [];
  for (const continent of area.map.continents)
    for (const part of continent.areas)
      for (const subzone of part.subzones) for (const room of subzone.rooms) roomIds.push(room.id);
  if (roomIds.length === 0) return null;
  return { roomIds: roomIds.slice(0, MAX_DESTINATION_ROOMS), areaId: area.id, label: area.name, source: 'area' };
}

/** A named part of an area (a subzone): any of its rooms counts. Null when the area has no such part, or it has no room. */
export function subzoneDestination(area: LoadedArea, subzoneId: string): Destination | null {
  for (const continent of area.map.continents)
    for (const part of continent.areas)
      for (const subzone of part.subzones)
        if (subzone.id === subzoneId && subzone.rooms.length > 0)
          return {
            roomIds: subzone.rooms.map((room) => room.id).slice(0, MAX_DESTINATION_ROOMS),
            areaId: area.id,
            // always with its area: a part is often named like the area beside it
            label: `${subzone.name} (${area.name})`,
            source: 'area',
          };
  return null;
}

/** A whole continent: the nearest room of it wins. */
export function continentDestination(continent: { id: string; name: string }): Destination {
  return { roomIds: [], continentId: continent.id, label: continent.name, source: 'area' };
}

export const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The map writes "Coven, The" where the game says "The Coven": an area name without its article, wherever that stands. No two areas collide without it. */
const bare = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/, (the|a|an)$/, '')
    .replace(/^(the|a|an) /, '');

/** Every room of the title in the area, or null when it has none. */
export function roomsTitled(area: LoadedArea, title: string): string[] | null {
  const ids: string[] = [];
  for (const continent of area.map.continents)
    for (const part of continent.areas)
      for (const subzone of part.subzones)
        for (const room of subzone.rooms) if (sameName(room.title, title)) ids.push(room.id);
  return ids.length > 0 ? ids : null;
}

/** The area the game means by `name`: as written, else with the article aside. */
export function areaByName<A extends { name: string }>(areas: readonly A[], name: string): A | undefined {
  return areas.find((a) => sameName(a.name, name)) ?? areas.find((a) => bare(a.name) === bare(name));
}
