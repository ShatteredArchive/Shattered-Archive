// A room Copilot proposed and nobody confirmed: how it is told, filed, validated and drawn (A67, Phase 59; ED12).
import { sliceMap } from './hierarchy.js';
import { COPILOT_LINK_CONFIDENCE, isMaybeRoom, MAYBE_NOTE, MAYBE_STRIPE, maybePattern, maybePatternId } from './maybe.js';
import { addRoomToLayer, emptyLayer, mergeLayer, type AddRoomSpec } from './mine/layer.js';
import { renderSvg } from './render.js';
import { SOURCE_KINDS, type MapFile, type MapSource } from './schema.js';
import { room, sampleMap, seeded } from './testing/fixtures.js';
import { validateMapFile } from './validate.js';

const AT = '2026-12-10';
const sources = (...kinds: MapSource['kind'][]): { sources: MapSource[] } => ({ sources: kinds.map((kind) => ({ kind })) });

function spec(extra: Partial<AddRoomSpec> = {}): AddRoomSpec {
  return {
    title: 'In the Shadow of the Moonshard',
    sector: 'desert',
    place: { continent: 'Arkane', area: 'The Lesser Impact', subzone: 'Wastes' },
    exits: { N: null, S: 'r1' },
    source: 'copilot',
    at: AT,
    ...extra,
  };
}

describe('isMaybeRoom', () => {
  it('is true only while every source is Copilot', () => {
    expect(isMaybeRoom(sources('copilot'))).toBe(true);
    expect(isMaybeRoom(sources('copilot', 'copilot'))).toBe(true);
    expect(isMaybeRoom(sources('copilot', 'walked'))).toBe(false);
    expect(isMaybeRoom(sources('copilot', 'azah'))).toBe(false);
    expect(isMaybeRoom(sources('manual'))).toBe(false);
  });

  it('is false for a room with no source at all', () => {
    expect(isMaybeRoom({ sources: [] })).toBe(false);
  });

  it('knows copilot as a source kind and nothing else new', () => {
    expect(SOURCE_KINDS).toContain('copilot');
    expect(new Set(SOURCE_KINDS).size).toBe(SOURCE_KINDS.length);
  });
});

describe('a Copilot room in the player layer', () => {
  it('is filed with the copilot source, its exits are weaker than a walked one, and the file still reads strictly', () => {
    const added = addRoomToLayer(emptyLayer(), spec(), seeded(3));
    if (!added.ok) throw new Error(added.reason);
    const files = added.map.continents[0].areas[0].subzones[0].rooms;
    expect(files).toHaveLength(1);
    expect(files[0].sources).toEqual([{ kind: 'copilot', date: AT }]);
    expect(isMaybeRoom(files[0])).toBe(true);
    const known = added.map.links.filter((l) => l.to !== null);
    expect(known).toHaveLength(1);
    expect(known[0].confidence).toBe(COPILOT_LINK_CONFIDENCE);
    expect(known[0].sources).toEqual([{ kind: 'copilot', date: AT }]);
    expect(added.map.links.find((l) => l.to === null)?.confidence).toBe(0);
    const v = validateMapFile(added.map);
    expect(v.ok ? [] : v.errors).toEqual([]);
  });

  it('keeps the usual confidence for a room the player typed in', () => {
    const added = addRoomToLayer(emptyLayer(), spec({ source: 'manual' }), seeded(3));
    if (!added.ok) throw new Error(added.reason);
    expect(added.map.links.find((l) => l.to !== null)?.confidence).toBe(0.6);
  });

  it('never replaces a published room: merged over a map it is one more room with its own id', () => {
    const base = sampleMap();
    const added = addRoomToLayer(
      emptyLayer(),
      spec({ title: 'Market Square', place: { continentId: 'c1', continent: 'Test Continent', areaId: 'town', area: 'Area town', subzone: 'Main' }, exits: {} }),
      seeded(5),
      new Set(['r1', 'r2', 'r3', 'r4', 'r5', 'r6']),
    );
    if (!added.ok) throw new Error(added.reason);
    const merged: MapFile = mergeLayer(base, added.map);
    const all = merged.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
    const squares = all.filter((r) => r.title === 'Market Square');
    expect(squares).toHaveLength(2);
    expect(squares.filter(isMaybeRoom)).toHaveLength(1);
    expect(all.find((r) => r.id === 'r1')?.sources).toEqual([{ kind: 'walked' }]);
  });
});

describe('the hatched tile', () => {
  const mapOf = (...rooms: ReturnType<typeof room>[]): MapFile => ({
    version: 1,
    continents: [{ id: 'c', name: 'C', areas: [{ id: 'a', name: 'A', placement: null, subzones: [{ id: 's', name: 'S', kind: 'consistent', rooms }] }] }],
    links: [],
  });
  const draw = (map: MapFile, dark = false, areaId = 'a'): string =>
    renderSvg(sliceMap(map, 'area', areaId) as NonNullable<ReturnType<typeof sliceMap>>, { layout: 'grid', ...(dark ? { theme: 'dark' as const } : {}) });

  it('draws a Copilot room with the stripe pattern, an amber dashed outline and a title that says maybe', () => {
    const svg = draw(mapOf(room('m1', 'Beyond the Gate', { coords: { x: 0, y: 0, z: 0 }, ...sources('copilot') })));
    expect(svg).toContain('data-maybe="true"');
    expect(svg).toContain(`fill="url(#${maybePatternId('#dde1e6')})"`);
    expect(svg).toContain(`stroke="${MAYBE_STRIPE}"`);
    expect(svg).toContain('stroke-dasharray="3 2"');
    expect(svg).toContain(`<title>Beyond the Gate${MAYBE_NOTE}</title>`);
    expect(svg).toContain(maybePattern('#dde1e6'));
    expect(svg.split('<pattern').length - 1).toBe(1);
  });

  it('writes one pattern for any number of maybe rooms, and none when there are none (the picture is unchanged)', () => {
    const two = draw(
      mapOf(
        room('m1', 'One', { coords: { x: 0, y: 0, z: 0 }, ...sources('copilot') }),
        room('m2', 'Two', { coords: { x: 1, y: 0, z: 0 }, ...sources('copilot') }),
      ),
    );
    expect(two.split('data-maybe="true"').length - 1).toBe(2);
    expect(two.split('<pattern').length - 1).toBe(1);
    const none = draw(sampleMap(), false, 'town');
    expect(none).not.toContain('sa-maybe');
    expect(none).not.toContain('<defs>');
    expect(none).not.toContain('data-maybe');
  });

  it('draws a room that anything else also names as an ordinary tile', () => {
    const svg = draw(mapOf(room('m1', 'Confirmed Too', { coords: { x: 0, y: 0, z: 0 }, ...sources('copilot', 'walked') })));
    expect(svg).not.toContain('data-maybe');
    expect(svg).not.toContain('<pattern');
  });

  it('uses a pattern of its own on the dark surface', () => {
    const light = draw(mapOf(room('m1', 'X', { coords: { x: 0, y: 0, z: 0 }, ...sources('copilot') })));
    const dark = draw(mapOf(room('m1', 'X', { coords: { x: 0, y: 0, z: 0 }, ...sources('copilot') })), true);
    expect(maybePatternId('#4a505b')).not.toBe(maybePatternId('#dde1e6'));
    expect(light).toContain(`id="${maybePatternId('#dde1e6')}"`);
    expect(dark).toContain(`id="${maybePatternId('#4a505b')}"`);
  });
});
