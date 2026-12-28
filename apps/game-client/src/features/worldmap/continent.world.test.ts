// The world picture's slice (continents as boxes), against the cases the core's own test also reads.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { continentSlice, hasWorldPicture, worldSlice } from './continent';
import type { WorldMapIndex } from './api';

interface CaseContinent {
  id: string;
  name: string;
  rooms: number;
  placement?: { x: number; y: number; w?: number; h?: number } | null;
}
const { cases } = JSON.parse(
  readFileSync(path.join(__dirname, '../../../../../services/shattered-maps-core/src/world/cases.json'), 'utf8'),
) as { cases: { name: string; continents: CaseContinent[]; expect: unknown[] }[] };

const indexOf = (continents: CaseContinent[]): WorldMapIndex => ({
  available: true,
  versionId: 'v1',
  credits: [],
  continents: continents.map((c) => ({ id: c.id, name: c.name, areas: 1, rooms: c.rooms, ...(c.placement === undefined ? {} : { placement: c.placement }) })),
  areas: [],
});

describe('worldSlice against the shared cases', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const slice = worldSlice(indexOf(c.continents));
    expect([slice.level, slice.id, slice.title]).toEqual(['world', 'world', 'World']);
    expect(slice.areas).toEqual(c.expect);
    expect([slice.rooms, slice.links, slice.unplaced, slice.areaLinks]).toEqual([[], [], [], []]);
  });
});

describe('hasWorldPicture', () => {
  it('is true once one continent has a placement, false for none, null or an empty map', () => {
    expect(hasWorldPicture(indexOf([{ id: 'a', name: 'A', rooms: 1, placement: { x: 0, y: 0 } }]))).toBe(true);
    expect(hasWorldPicture(indexOf([{ id: 'a', name: 'A', rooms: 1 }, { id: 'b', name: 'B', rooms: 1, placement: null }]))).toBe(false);
    expect(hasWorldPicture(indexOf([]))).toBe(false);
  });

  it('leaves the continent slice alone', () => {
    expect(continentSlice(indexOf([{ id: 'a', name: 'A', rooms: 1, placement: { x: 0, y: 0 } }]), 'a').level).toBe('continent');
  });
});
