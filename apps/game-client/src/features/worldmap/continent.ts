// apps/game-client/src/features/worldmap/continent.ts
//
// What the continent picture is drawn from: the index alone (no area is loaded to browse). The same slice the website builds.

import type { MapSlice } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapIndex } from './api';

export function continentsByName(index: WorldMapIndex): WorldMapIndex['continents'] {
  return [...index.continents].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

/** True when the map has placed at least one continent: only then is there a world picture to offer. */
export function hasWorldPicture(index: WorldMapIndex): boolean {
  return index.continents.some((c) => c.placement != null);
}

/** The renderer's world level: the continents as boxes (one without a placement is named under the picture). The core's worldSlice builds the same from a map file. */
export function worldSlice(index: WorldMapIndex): MapSlice {
  return {
    level: 'world',
    id: 'world',
    title: 'World',
    areas: index.continents.map((c) => ({ id: c.id, name: c.name, placement: c.placement ?? null, rooms: c.rooms })),
    rooms: [],
    links: [],
    unplaced: [],
    derivedCoords: false,
    areaLinks: [],
  };
}

/** The renderer's continent level: its areas as boxes (one without a placement is named under the picture) and the exits between them. */
export function continentSlice(index: WorldMapIndex, continentId: string): MapSlice {
  const areas = index.areas
    .filter((a) => a.continentId === continentId)
    .map((a) => ({ id: a.id, name: a.name, placement: a.placement ?? null, rooms: a.rooms }));
  const inside = new Set(areas.map((a) => a.id));
  return {
    level: 'continent',
    id: continentId,
    title: index.continents.find((c) => c.id === continentId)?.name ?? continentId,
    areas,
    rooms: [],
    links: [],
    unplaced: [],
    derivedCoords: false,
    areaLinks: (index.areaLinks ?? []).filter((l) => inside.has(l.from) && inside.has(l.to)),
  };
}
