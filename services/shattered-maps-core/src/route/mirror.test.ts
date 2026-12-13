import { buildIndex } from '../hierarchy.js';
import { exportMerc } from '../export/merc.js';
import { mapFromMerc, type MercAreaInput } from '../import/merc.js';
import type { Direction, Link, MapFile, Room } from '../schema.js';
import { findRoute } from './findRoute.js';
import type { RouteEdge, RouteExpansion, RouteGraph } from './graph.js';

// A made-up continent of two areas (a town and a fortress) on the DSL's layer, exported as Merc area files with Simulacrum room numbers
// (the Arkane mirror, plan A67 Phase 55) and read back as the Simulacrum's own layer (Phase 56): the same journey is routed on both
// layers, and the two share no room id, no area id and no link id (ED1).

const DATE = '2026-12-11';
const room = (id: string, title: string, exits: Partial<Record<Direction, string>>): Room => ({ id, title, sector: 'city', description: `${title}.`, exits, sources: [] });
let n = 0;
const link = (from: string, dir: Direction, to: string): Link => ({ id: `azl${(n += 1)}`, from, dir, to, state: 'confirmed', confidence: 0.95, offPage: false, traversals: 1, reverse: true });

function dslMap(): MapFile {
  const links: Link[] = [];
  const pairs: [string, Direction, string, Direction][] = [
    ['az1', 'S', 'az2', 'N'], // Room of Holy Ceremony -> Holy Square
    ['az2', 'E', 'az3', 'W'], // Holy Square -> Town Gate
    ['az3', 'E', 'az4', 'W'], // Town Gate -> Fort Road (across areas)
    ['az4', 'N', 'az5', 'S'], // Fort Road -> Fort Ironclad Hall
  ];
  const exits: Record<string, Partial<Record<Direction, string>>> = { az1: {}, az2: {}, az3: {}, az4: {}, az5: {} };
  for (const [a, da, b, db] of pairs) {
    const out = link(a, da, b);
    const back = link(b, db, a);
    links.push(out, back);
    exits[a][da] = out.id;
    exits[b][db] = back.id;
  }
  const area = (id: string, name: string, rooms: Room[]) => ({ id, name, placement: null, subzones: [{ id: `${id}-z`, name, kind: 'consistent' as const, rooms }] });
  return {
    version: 1,
    generatedAt: DATE,
    links,
    continents: [{
      id: 'az-c1',
      name: 'Arkane',
      areas: [
        area('az-a1', 'Verminasia', [room('az1', 'Room of Holy Ceremony', exits.az1), room('az2', 'Holy Square', exits.az2), room('az3', 'Town Gate', exits.az3)]),
        area('az-a2', 'Fort Ironclad', [room('az4', 'Fort Road', exits.az4), room('az5', 'Fort Ironclad Hall', exits.az5)]),
      ],
    }],
  };
}

/** The mirror as `build-mirror.mjs` makes it: every room numbered from a range of its area, each area exported on its own. */
function mirrorOf(map: MapFile): MercAreaInput[] {
  const ranges: Record<string, { min: number; max: number; file: string }> = {
    'az-a1': { min: 21000, max: 21099, file: 'arkane_verminasia.are' },
    'az-a2': { min: 21100, max: 21199, file: 'arkane_fort_ironclad.are' },
  };
  const numbered = structuredClone(map);
  const next: Record<string, number> = { 'az-a1': 21000, 'az-a2': 21100 };
  for (const a of numbered.continents[0].areas) for (const z of a.subzones) for (const r of z.rooms) r.vnum = next[a.id]++;
  return numbered.continents[0].areas.map((a) => {
    const r = ranges[a.id];
    const out = exportMerc(numbered, { level: 'area', id: a.id, fileName: r.file, vnumRange: { min: r.min, max: r.max }, areaName: a.name });
    expect(out.report.errors).toEqual([]);
    return { file: r.file, area: out.area! };
  });
}

function graphOf(map: MapFile): RouteGraph {
  const index = buildIndex(map);
  return {
    async expand(id): Promise<RouteExpansion> {
      const here = index.rooms.get(id);
      if (!here) return { ok: false, reason: 'unmapped' };
      const edges: RouteEdge[] = (index.linksFrom.get(id) ?? []).filter((l) => l.to !== null).map((l) => ({ to: l.to as string, dir: l.dir, kind: 'exit' as const, state: l.state }));
      return { ok: true, node: { id, areaId: here.areaId, sector: here.room.sector, edges } };
    },
  };
}

const titleToId = (map: MapFile, title: string, nth = 0): string => {
  const hits = [...buildIndex(map).rooms.values()].filter((l) => l.room.title === title);
  return hits[nth].room.id;
};
const everyId = (map: MapFile): string[] => [
  ...map.continents.flatMap((c) => [c.id, ...c.areas.flatMap((a) => [a.id, ...a.subzones.flatMap((z) => [z.id, ...z.rooms.map((r) => r.id)])])]),
  ...map.links.map((l) => l.id),
];

describe('the same journey on the DSL layer and on the Simulacrum layer', () => {
  const dsl = dslMap();
  const files = mirrorOf(dsl);
  const sandbox = mapFromMerc(files, { date: DATE });

  it('reads the mirror back whole: every room, and every exit including the one across the area border', () => {
    expect(sandbox.report.rooms).toBe(5);
    expect(sandbox.report.areas).toBe(2);
    expect(sandbox.report.links).toBe(8);
    expect(sandbox.report.crossAreaLinks).toBe(2);
    expect(sandbox.report.deadExits).toBe(0);
  });

  it('routes Room of Holy Ceremony to Fort Ironclad Hall with the same directions on both layers', async () => {
    const steps = async (map: MapFile): Promise<string[]> => {
      const result = await findRoute(graphOf(map), [titleToId(map, 'Room of Holy Ceremony')], [titleToId(map, 'Fort Ironclad Hall')]);
      if (!result.ok) throw new Error(`no route: ${result.reason}`);
      return result.path.hops.map((h) => h.edge.dir as string);
    };
    expect(await steps(dsl)).toEqual(['S', 'E', 'E', 'N']);
    expect(await steps(sandbox.map)).toEqual(['S', 'E', 'E', 'N']);
  });

  it('shares no room, area, subzone or link id between the two layers (ED1) and carries no DSL id in the Simulacrum layer', () => {
    const dslIds = new Set(everyId(dsl));
    const simIds = everyId(sandbox.map);
    expect(simIds.filter((id) => dslIds.has(id))).toEqual([]);
    expect(simIds.some((id) => /^az/.test(id))).toBe(false);
    expect(JSON.stringify(sandbox.map)).not.toMatch(/"az[-l]?\d/);
  });

  it('a route started from a DSL room id finds nothing on the Simulacrum layer, and the other way round', async () => {
    const simRoom = titleToId(sandbox.map, 'Fort Ironclad Hall');
    const wrong = await findRoute(graphOf(sandbox.map), ['az1'], [simRoom]);
    expect(wrong.ok).toBe(false);
    expect(wrong.ok === false && wrong.reason).toBe('start-unmapped');
    const back = await findRoute(graphOf(dsl), [simRoom], [titleToId(dsl, 'Town Gate')]);
    expect(back.ok === false && back.reason).toBe('start-unmapped');
  });
});
