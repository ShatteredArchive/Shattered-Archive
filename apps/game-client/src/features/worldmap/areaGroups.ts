// apps/game-client/src/features/worldmap/areaGroups.ts
//
// The map's areas as the area list shows them. Sorted here: the published manifest's own order is not alphabetical.

import type { WorldMapIndex } from './api';

export interface AreaGroup {
  id: string;
  name: string;
  areas: { id: string; name: string; subzones: { id: string; name: string }[] }[];
}

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/** The continents, their areas and each area's named parts in alphabetical order, keeping the areas whose own, continent's or part's name holds the filter. */
export function groupAreas(index: WorldMapIndex, filter: string): AreaGroup[] {
  const wanted = filter.trim().toLowerCase();
  return [...index.continents]
    .sort(byName)
    .map((continent) => {
      const whole = continent.name.toLowerCase().includes(wanted);
      const areas = index.areas
        .filter(
          (area) =>
            area.continentId === continent.id &&
            (whole || [area, ...(area.subzones ?? [])].some(({ name }) => name.toLowerCase().includes(wanted))),
        )
        .sort(byName)
        .map(({ id, name, subzones = [] }) => ({ id, name, subzones: [...subzones].sort(byName).map((part) => ({ id: part.id, name: part.name })) }));
      return { id: continent.id, name: continent.name, areas };
    })
    .filter((group) => group.areas.length > 0);
}
