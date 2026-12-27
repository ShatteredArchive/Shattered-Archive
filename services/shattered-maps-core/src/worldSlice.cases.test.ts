// The shared world-slice cases (world/cases.json). The game client and the phone run the same file against their copies of the rule (their index has
// continents with a room count, not rooms), so a change of behaviour shows up in all three: change a case only together with the rule it states.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { MapFile } from './schema.js';
import { worldSlice } from './hierarchy.js';

interface CaseContinent {
  id: string;
  name: string;
  rooms: number;
  placement?: { x: number; y: number; w?: number; h?: number } | null;
}
interface Case {
  name: string;
  continents: CaseContinent[];
  expect: unknown[];
}

const { cases } = JSON.parse(readFileSync(path.join(__dirname, 'world', 'cases.json'), 'utf8')) as { cases: Case[] };

/** A map with these continents: each has one area with `rooms` live rooms and one merged-away room (which must not be counted). */
function mapOf(continents: CaseContinent[]): MapFile {
  return {
    version: 1,
    continents: continents.map((c) => ({
      id: c.id,
      name: c.name,
      ...(c.placement === undefined ? {} : { placement: c.placement }),
      areas:
        c.rooms === 0
          ? []
          : [
              {
                id: `a-${c.id}`,
                name: 'Area',
                placement: null,
                subzones: [
                  {
                    id: `s-${c.id}`,
                    name: 'Part',
                    kind: 'consistent' as const,
                    rooms: [
                      ...Array.from({ length: c.rooms }, (_, i) => ({ id: `${c.id}-r${i}`, title: 'Room', exits: {}, sources: [] })),
                      { id: `${c.id}-old`, title: 'Old', exits: {}, sources: [], aliasOf: `${c.id}-r0` },
                    ],
                  },
                ],
              },
            ],
    })),
    links: [],
  };
}

describe('worldSlice against the shared cases', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const slice = worldSlice(mapOf(c.continents));
    expect(slice.level).toBe('world');
    expect(slice.id).toBe('world');
    expect(slice.areas).toEqual(c.expect);
    expect([slice.rooms, slice.links, slice.unplaced]).toEqual([[], [], []]);
  });
});
