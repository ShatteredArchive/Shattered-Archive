// apps/game-client/src/features/worldmap/areaGroups.ts
//
// The map's areas as the area list shows them. Sorted here: the published manifest's own order is not alphabetical.

import type { WorldMapIndex } from './api';

export interface AreaGroup {
  id: string;
  name: string;
  areas: { id: string; name: string }[];
}

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/** The continents and their areas in alphabetical order, keeping the areas whose own or continent's name holds the filter. */
export function groupAreas(index: WorldMapIndex, filter: string): AreaGroup[] {
  const wanted = filter.trim().toLowerCase();
  return [...index.continents]
    .sort(byName)
    .map((continent) => {
      const whole = continent.name.toLowerCase().includes(wanted);
      const areas = index.areas
        .filter((area) => area.continentId === continent.id && (whole || area.name.toLowerCase().includes(wanted)))
        .sort(byName)
        .map(({ id, name }) => ({ id, name }));
      return { id: continent.id, name: continent.name, areas };
    })
    .filter((group) => group.areas.length > 0);
}
