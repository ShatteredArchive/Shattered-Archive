// Adding an area the published map lacks from a walked layer: what counts as the same room, what is merged, where it hangs, what is left out.
import { validateMapFile } from '../validate.js';
import type { Direction, Link, MapFile, Room } from '../schema.js';
import { area, link, room, subzone } from '../testing/fixtures.js';
import { addAreaFromWalk, parseSectorSubzone, type AddAreaOptions } from './addArea.js';
import { applyKinds } from '../kinds.js';
import { applyDoors, doorsOfExits } from './applyDoors.js';

const LONG = (what: string): string => `${what} `.repeat(30).trim();

let n = 0;
const way = (from: string, dir: Direction, to: string, extra: Partial<Link> = {}): Link =>
  link(`w${(n += 1)}`, from, dir, to, { state: 'confirmed', confidence: 1, traversals: 1, ...extra });

/** A room whose exits are the walked links out of it, plus the directions only declared. */
const seen = (id: string, title: string, links: Link[], declared: Direction[] = [], extra: Partial<Room> = {}): Room =>
  room(id, title, {
    exits: Object.fromEntries([
      ...links.filter((l) => l.from === id).map((l) => [l.dir, l.id]),
      ...declared.map((d) => [d, `x-${id}-${d}`]),
    ]),
    ...extra,
  });

const walkedMap = (rooms: Room[], links: Link[]): MapFile => ({
  version: 1,
  continents: [{ id: 'w', name: 'W', areas: [area('w', [subzone('ws', rooms)])] }],
  links,
});

/** The published map: a hall that leads north to a yard, and a trail whose west exit already goes to the hall. */
function published(): MapFile {
  const links = [
    link('p1', 'hall', 'N', 'yard', { state: 'confirmed', confidence: 1 }),
    link('p2', 'trail', 'W', 'hall', { state: 'confirmed', confidence: 1, offPage: true }),
  ];
  const keep = area(
    'keep',
    [
      subzone('ks', [
        seen('hall', 'Old Hall', links, [], { description: LONG('A hall of old stone.') }),
        seen('yard', 'The Yard', links, [], { description: 'A yard.' }),
      ]),
    ],
    { x: 0, y: 0, w: 4, h: 4 },
  );
  const woods = area('woods', [subzone('ts', [seen('trail', 'A Trail', links, [], { description: 'A trail.' })])], {
    x: 6,
    y: 0,
    w: 4,
    h: 4,
  });
  return { version: 1, continents: [{ id: 'c', name: 'C', areas: [keep, woods] }], links };
}

const OPTIONS: AddAreaOptions = { startTitle: 'Tower Gate', areaId: 'tower', areaName: 'The Tower' };

/** The hall was renamed; above it a gate, walked three times, then a court. */
function towerWalk() {
  const links = [
    way('h1', 'U', 'g1'),
    way('g1', 'N', 'c1', { traversals: 3 }),
    way('g2', 'N', 'c2'),
    way('c1', 'S', 'g1'),
    way('g1', 'D', 'h1'),
  ];
  const gate = (id: string, text: string, day: string) =>
    seen(id, 'Tower Gate', links, ['E'], {
      description: text,
      sector: 'inside',
      sources: [{ kind: 'walked', date: day }],
    });
  const rooms = [
    seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
    gate('g1', 'A black gate.', '2026-05-01'),
    gate('g2', 'A black gate.', '2026-06-01'),
    gate('g3', 'A black gate.', '2026-04-01'),
    seen('c1', 'Court', links, [], {
      description: 'A court.',
      baseline: { contents: [], days: ['2026-05-01'], was: [] } as unknown as Room['baseline'],
    }),
    seen('c2', 'Court', links, [], { description: 'A court.' }),
  ];
  return walkedMap(rooms, links);
}

const build = (walked: MapFile, options: Partial<AddAreaOptions> = {}, map: MapFile = published()) => {
  const result = addAreaFromWalk(map, walked, { ...OPTIONS, ...options });
  if (!result.ok) throw new Error(result.reason);
  return result;
};
const newArea = (map: MapFile) => map.continents[0].areas.find((a) => a.id === 'tower')!;
const roomsIn = (map: MapFile) => newArea(map).subzones[0].rooms;
const linkOf = (map: MapFile, from: string, dir: string) => map.links.find((l) => l.from === from && l.dir === dir);

describe('addAreaFromWalk', () => {
  it('merges records that nothing tells apart, keeps a renamed room as the published one and hangs the area from it', () => {
    const before = published();
    const walked = towerWalk();
    const { map, report } = build(walked, {}, before);

    expect(report.rooms).toEqual([
      { id: 'tower-r1', title: 'Tower Gate', records: 3 },
      { id: 'tower-r2', title: 'Court', records: 2 },
    ]);
    expect(report.entries).toEqual([{ from: 'hall', dir: 'U', to: 'tower-r1' }]);
    expect(report.blocked).toEqual([]);
    expect(report.conflicts).toEqual([]);
    const hall = map.continents[0].areas[0].subzones[0].rooms[0];
    expect(hall.title).toBe('Old Hall'); // the published room is not rewritten
    expect(linkOf(map, 'hall', 'U')).toMatchObject({ to: 'tower-r1', id: hall.exits.U, reverse: true });
    expect(linkOf(map, 'tower-r1', 'N')).toMatchObject({
      to: 'tower-r2',
      traversals: 4,
      reverse: true,
      state: 'confirmed',
    });
    expect(linkOf(map, 'tower-r1', 'D')).toMatchObject({ to: 'hall', reverse: true });
    expect(linkOf(map, 'tower-r1', 'E')).toMatchObject({
      to: null,
      state: 'unknown-target',
      confidence: 0,
      reverse: false,
    });
    expect(roomsIn(map)[0]).toMatchObject({ sector: 'inside', sources: [{ kind: 'walked', date: '2026-06-01' }] });
    expect(roomsIn(map)[1].baseline).toBeUndefined();
    expect(roomsIn(map).every((r) => r.coords !== undefined)).toBe(true);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
    expect(before).toEqual(published()); // the input is not changed
    expect(walked).toEqual(expect.objectContaining({ version: 1 }));
  });

  it('places the area in a free box beside the one it is entered from, or leaves it unplaced when that one has no place', () => {
    const { map } = build(towerWalk());
    const box = newArea(map).placement!;
    const others = map.continents[0].areas.filter((a) => a.id !== 'tower').map((a) => a.placement!);
    expect(
      others.every((o) => box.x + box.w! < o.x || o.x + o.w! < box.x || box.y + box.h! < o.y || o.y + o.h! < box.y),
    ).toBe(true);

    const unplaced = published();
    unplaced.continents[0].areas[0].placement = null;
    expect(newArea(build(towerWalk(), {}, unplaced).map).placement).toBeNull();

    // no free box anywhere near: the area is added without a place rather than on top of another
    const crowded = published();
    crowded.continents[0].areas[1].placement = { x: -1000, y: -1000, w: 2000, h: 2000 };
    expect(newArea(build(towerWalk(), {}, crowded).map).placement).toBeNull();
  });

  it('merges two look-alikes that only lead to each other, and orders ties and several ways in the same way every time', () => {
    const links = [
      way('h1', 'U', 'g1'),
      way('h1', 'E', 'd1'),
      way('g1', 'N', 'x1'),
      way('x1', 'N', 'x2'),
      way('x2', 'N', 'x1'),
      way('g1', 'W', 'd1', { traversals: 2 }),
      way('g1', 'W', 'x1', { traversals: 2 }),
    ];
    const rooms = [
      seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
      seen('g1', 'Tower Gate', links, [], { description: 'A black gate.' }),
      // a long text of its own: no published room matches it
      seen('d1', 'Deep', links, [], { description: LONG('Water drips in the deep.') }),
      seen('x1', 'Loop', links, [], { description: 'Round.' }),
      // one exit the other lacks, the same text: alike only once their leading to each other is seen as one place
      seen('x2', 'Loop', links, ['S'], { description: 'Round.' }),
    ];
    const first = build(walkedMap(rooms, links));
    const reversed = build(walkedMap(rooms, [...links].reverse()));

    expect(first.report.rooms.map((r) => [r.title, r.records]).sort()).toEqual([
      ['Deep', 1],
      ['Loop', 2],
      ['Tower Gate', 1],
    ]);
    expect(first.report.entries.map((e) => `${e.from} ${e.dir}`)).toEqual(['hall E', 'hall U']);
    const titles = (result: typeof first) =>
      result.report.conflicts.map((c) =>
        c.targets.map((id) => result.report.rooms.find((r) => r.id === id)?.title).sort(),
      );
    expect(titles(first)).toEqual([['Deep', 'Loop']]);
    expect(titles(reversed)).toEqual(titles(first));
  });

  it('keeps apart records of one title that lead to different places or differ in both text and exits', () => {
    const links = [way('h1', 'U', 'a'), way('a', 'N', 'x'), way('b', 'N', 'y'), way('a', 'E', 'b'), way('d', 'W', 'a')];
    const walked = walkedMap(
      [
        seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
        seen('a', 'Tower Gate', links, [], { description: 'Same words.' }),
        seen('b', 'Tower Gate', links, [], { description: 'Same words.' }),
        seen('d', 'Tower Gate', links, ['S'], { description: 'Other words.' }),
        seen('x', 'Cellar', links, [], { description: 'A cellar.' }),
        seen('y', 'Attic', links, [], { description: 'An attic.' }),
      ],
      links,
    );
    const { report } = build(walked);
    expect(report.rooms.filter((r) => r.title === 'Tower Gate')).toHaveLength(3);
  });

  it('keeps the most walked target and reports it when records of identical text disagree', () => {
    const links = [
      way('h1', 'U', 'a'),
      way('a', 'N', 'x', { traversals: 5 }),
      way('a2', 'N', 'y'),
      way('a', 'W', 'a2'),
    ];
    const walked = walkedMap(
      [
        seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
        seen('a', 'Tower Gate', links, ['W'], { description: 'Same.' }),
        seen('a2', 'Tower Gate', links, ['W'], { description: 'Same.' }),
        seen('x', 'Cellar', links),
        seen('y', 'Attic', links),
      ],
      links,
    );
    const { report, map } = build(walked);
    const gate = report.rooms.find((r) => r.title === 'Tower Gate')!;
    expect(report.conflicts).toEqual([expect.objectContaining({ roomId: gate.id, dir: 'N' })]);
    const cellar = report.rooms.find((r) => r.title === 'Cellar')!;
    expect(linkOf(map, gate.id, 'N')!.to).toBe(cellar.id);
  });

  it('takes the caller’s word for a renamed room, fills a published unknown exit and leaves a known one alone', () => {
    const map = published();
    map.links.push(link('p3', 'yard', 'W', null, { state: 'unknown-target', confidence: 0 }));
    map.continents[0].areas[0].subzones[0].rooms[1].exits = { W: 'p3' };
    const links = [way('y1', 'W', 'g'), way('t1', 'W', 'g'), way('g', 'S', 't1')];
    const walked = walkedMap(
      [
        seen('y1', 'Yard Anew', links),
        seen('t1', 'A Trail', links, [], { description: 'A trail.' }),
        seen('g', 'Tower Gate', links, [], { description: 'A gate.' }),
      ],
      links,
    );
    const { report, map: out } = build(walked, { same: { 'yard anew': 'yard' } }, map);
    expect(report.entries).toEqual([{ from: 'yard', dir: 'W', to: 'tower-r1' }]);
    expect(linkOf(out, 'yard', 'W')).toMatchObject({ id: 'p3', to: 'tower-r1', state: 'confirmed' });
    // the trail's west exit already goes to the hall: left as it is, and said so
    expect(report.blocked.map((b) => `${b.from} ${b.dir}`)).toContain('trail W');
    expect(linkOf(out, 'trail', 'W')!.to).toBe('hall');
    // the walk south out of the gate is no proof of a way north into it: nothing is added for it
    expect(linkOf(out, 'trail', 'N')).toBeUndefined();
  });

  it('finds the continent from a walk out of the area when no walk was seen going in', () => {
    const links = [way('g', 'D', 'h1')];
    const walked = walkedMap(
      [
        seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
        seen('g', 'Tower Gate', links),
      ],
      links,
    );
    const { report, map } = build(walked);
    expect(report.entries).toEqual([]);
    expect(report.continentId).toBe('c');
    expect(linkOf(map, 'tower-r1', 'D')!.to).toBe('hall');
  });

  it('copes with sparse records: no dates, open and dangling walks, a place the map has twice, boxes without a size', () => {
    const map = published();
    map.continents[0].areas[0].placement = { x: 0, y: 0 };
    map.continents[0].areas.push(area('twins', [subzone('tw', [room('twin1', 'Twin'), room('twin2', 'Twin')])]));
    const links = [
      way('h1', 'U', 'g'),
      way('g', 'N', 'bare'),
      way('g', 'E', 't'),
      way('t', 'W', 'g'),
      way('bare', 'S', 'gone'),
      link('open', 'g', 'S', null),
      way('h1', 'N', 'twin-seen'),
    ];
    const undated = (r: Room): Room => ({ ...r, sources: undefined as unknown as Room['sources'] });
    const walked = walkedMap(
      [
        undated(seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') })),
        undated(seen('g', 'Tower Gate', links, [], { description: undefined })),
        undated(room('bare', 'Bare Room')),
        seen('t', 'Twin', []),
        seen('twin-seen', 'The Yard Elsewhere', [], ['N'], { description: LONG('Somewhere not on the map.') }),
      ],
      links,
    );
    const { report, map: out } = build(walked, {}, map);
    // a room only reached through a published one is not part of the area
    expect(report.rooms.map((r) => r.title).sort()).toEqual(['Bare Room', 'Tower Gate']);
    expect(report.entries.map((w) => w.dir)).toContain('U');
    // 'Twin' is two published rooms: known, so not added, and no exit is made to either
    const gate = report.rooms.find((r) => r.title === 'Tower Gate')!;
    expect(linkOf(out, gate.id, 'E')?.to ?? null).toBeNull();
    expect(newArea(out).placement).toMatchObject({ w: 2, h: 2 });
    expect(roomsIn(out).find((r) => r.title === 'Tower Gate')!.sources).toEqual([{ kind: 'walked' }]);
  });

  it('says why it cannot add', () => {
    const reason = (walked: MapFile, options: Partial<AddAreaOptions> = {}, map = published()) => {
      const result = addAreaFromWalk(map, walked, { ...OPTIONS, ...options });
      return result.ok ? 'added' : result.reason;
    };
    expect(reason(towerWalk(), { areaId: 'keep' })).toContain('already has an area');
    expect(reason(towerWalk(), { startTitle: 'Nowhere' })).toContain('no room "Nowhere"');
    expect(reason(towerWalk(), { same: { x: 'missing' } })).toContain('which the map does not have');
    expect(reason(walkedMap([seen('g', 'Tower Gate', [])], []))).toContain('no walk connects');
    expect(reason(walkedMap([seen('g', 'Tower Gate', [])], []), { beside: 'nowhere' })).toContain('is not on the map');
  });
});

describe('addAreaFromWalk: exact', () => {
  /** Two rooms with one description and different exits, one north of the other (a corridor of look-alikes), told apart by the layer already. */
  function corridor(): MapFile {
    const links = [way('a', 'N', 'b'), way('b', 'S', 'a')];
    const rooms = [
      seen('a', 'Tower Gate', links, [], { description: 'A black gate.' }),
      seen('b', 'Tower Gate', links, [], { description: 'A black gate.' }),
      seen('h', 'Old Hall', [], [], { description: LONG('A hall of old stone.') }),
    ];
    return walkedMap(rooms, [...links, way('h', 'U', 'a')]);
  }

  it('merges look-alike rooms with different exits by default and keeps them apart when exact', () => {
    expect(build(corridor()).report.rooms).toHaveLength(1);
    const { map, report } = build(corridor(), { exact: true });
    expect(report.rooms.map((r) => r.records)).toEqual([1, 1]);
    const [first, second] = roomsIn(map);
    expect(linkOf(map, first.id, 'N')?.to).toBe(second.id);
    expect(linkOf(map, second.id, 'S')?.to).toBe(first.id);
    expect(validateMapFile(map).ok).toBe(true);
  });
});

describe('addAreaFromWalk: exact keeps identical records apart', () => {
  it('makes a room of every record, even when title, exits and text are all the same', () => {
    const links = [way('a', 'N', 'b'), way('b', 'N', 'c'), way('c', 'S', 'b'), way('b', 'S', 'a')];
    const gate = (id: string) => seen(id, 'Tower Gate', links, ['N', 'S'], { description: 'A black gate.' });
    const walked = walkedMap(
      [gate('a'), gate('b'), gate('c'), seen('h', 'Old Hall', [], [], { description: LONG('A hall of old stone.') })],
      [...links, way('h', 'U', 'a')],
    );
    expect(build(walked, { exact: true }).report.rooms.map((r) => r.records)).toEqual([1, 1, 1]);
    expect(build(walked).report.rooms.map((r) => r.records)).toEqual([3]);
  });
});

describe('addAreaFromWalk: an area no walk joins to the map (beside)', () => {
  const alone = (): MapFile => walkedMap([seen('g', 'Tower Gate', [], ['N'], { description: 'A black gate.' })], []);

  it("puts the area on the continent of the room it sits beside, in the nearest free place to that room's area", () => {
    const { map, report } = build(alone(), { beside: 'trail' });
    expect(report.rooms.map((r) => r.title)).toEqual(['Tower Gate']);
    expect(report.entries).toEqual([]);
    const tower = map.continents[0].areas.find((a) => a.id === 'tower')!;
    expect(tower.placement).not.toBeNull();
    expect(tower.placement).not.toEqual(map.continents[0].areas.find((a) => a.id === 'woods')!.placement);
    expect(validateMapFile(map).ok).toBe(true);
  });

  it('wins over what the walks say: the area goes to the continent of that room, the walk-made entries stay', () => {
    const before = published();
    const far = area('far', [subzone('fs', [seen('far1', 'A Far Shore', [], [], { description: 'A shore.' })])], {
      x: 0,
      y: 0,
      w: 4,
      h: 4,
    });
    const map: MapFile = { ...before, continents: [...before.continents, { id: 'd', name: 'D', areas: [far] }] };
    const { map: result, report } = build(towerWalk(), { beside: 'far1' }, map);
    expect(report.entries.length).toBeGreaterThan(0);
    expect(result.continents.find((c) => c.id === 'd')!.areas.map((x) => x.id)).toContain('tower');
    expect(result.continents.find((c) => c.id === 'c')!.areas.map((x) => x.id)).not.toContain('tower');
  });
});

/** The tower with a barracks hanging off its gate, and an armoury behind the barracks: two places the map lacks that are not the tower. */
function towerWithBarracks(): MapFile {
  const links = [
    way('h1', 'U', 'g1'),
    way('g1', 'D', 'h1'),
    way('g1', 'N', 'c1'),
    way('c1', 'S', 'g1'),
    way('g1', 'E', 'b1'),
    way('b1', 'W', 'g1'),
    way('b1', 'N', 'b2'),
    way('b2', 'S', 'b1'),
  ];
  return walkedMap(
    [
      seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
      seen('g1', 'Tower Gate', links, [], { description: 'A black gate.', sector: 'inside' }),
      seen('c1', 'Court', links, [], { description: 'A court.', sector: 'inside' }),
      seen('b1', 'Barracks', links, [], { description: 'Bunks.', sector: 'inside' }),
      seen('b2', 'Armoury', links, [], { description: 'Racks.', sector: 'inside' }),
    ],
    links,
  );
}

const titlesOf = (map: MapFile): string[] =>
  roomsIn(map)
    .map((r) => r.title)
    .sort();

describe('addAreaFromWalk: a stop list bounds the flood (MAPID-14)', () => {
  it('takes in every connected place the map lacks when there is no stop list', () => {
    const { map, report } = build(towerWithBarracks());
    expect(titlesOf(map)).toEqual(['Armoury', 'Barracks', 'Court', 'Tower Gate']);
    expect(report.skipped).toEqual([]);
  });

  it('neither adds nor crosses a stop title, keeps the exit toward it as an unknown target and reports what it skipped', () => {
    const { map, report } = build(towerWithBarracks(), { stopAt: ['  barracks '] });
    expect(titlesOf(map)).toEqual(['Court', 'Tower Gate']); // the armoury lies only behind the barracks, so it is not met either
    expect(report.skipped).toEqual([{ title: 'barracks', records: 1 }]);
    const gate = roomsIn(map).find((r) => r.title === 'Tower Gate')!;
    expect(map.links.find((l) => l.id === gate.exits.E)).toMatchObject({
      to: null,
      state: 'unknown-target',
      confidence: 0,
    });
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });

  it('refuses a start title that is also a stop title', () => {
    const result = addAreaFromWalk(published(), towerWithBarracks(), { ...OPTIONS, stopAt: ['tower gate'] });
    expect(result).toEqual({ ok: false, reason: '"Tower Gate" is both the start and a stop title' });
  });
});

describe('addAreaFromWalk: sector subzones', () => {
  /** A gate and court (inside) and, north of the court, an air maze: two look-alike rooms (one has an extra exit) that lead to different places, then two more. */
  function stormWalk(): MapFile {
    const links = [
      way('h1', 'U', 'g1'),
      way('g1', 'D', 'h1'),
      way('g1', 'N', 'c1'),
      way('c1', 'S', 'g1'),
      way('c1', 'N', 'a1'),
      way('c1', 'NE', 'a2'),
      way('a1', 'N', 'e1'),
      way('a2', 'N', 'e2'),
    ];
    const air = (id: string, title: string, declared: Direction[] = ['S']) =>
      seen(id, title, links, declared, { description: 'Swirling wind.', sector: 'air' });
    return walkedMap(
      [
        seen('h1', 'Renamed Hall', links, [], { description: LONG('A hall of old stone.') }),
        seen('g1', 'Tower Gate', links, [], { description: 'A black gate.', sector: 'inside' }),
        seen('c1', 'Court', links, [], { description: 'A court.', sector: 'inside' }),
        air('a1', 'In the Storm'),
        air('a2', 'In the Storm', ['S', 'W']),
        air('e1', 'Near the Eye'),
        air('e2', 'The Eye'),
      ],
      links,
    );
  }
  const MAZE = { sector: 'air', name: 'The Tempest', kind: 'maze' } as const;

  it('puts the rooms of the sector in a subzone of their own and keeps the rest in Main, with the report saying so', () => {
    const { map, report } = build(stormWalk(), { sectorSubzones: [MAZE] });
    const zones = newArea(map).subzones;
    expect(zones.map((z) => [z.id, z.name, z.kind, z.rooms.map((r) => r.title).sort()])).toEqual([
      ['tower-main', 'Main', 'consistent', ['Court', 'Tower Gate']],
      ['tower-the-tempest', 'The Tempest', 'maze', ['In the Storm', 'In the Storm', 'Near the Eye', 'The Eye']],
    ]);
    expect(report.subzones).toEqual([
      { id: 'tower-main', name: 'Main', kind: 'consistent', rooms: 2 },
      { id: 'tower-the-tempest', name: 'The Tempest', kind: 'maze', rooms: 4 },
    ]);
    // look-alike rooms that lead to different places stay two rooms, each from one record (MAPID-01)
    expect(report.rooms.filter((r) => r.title === 'In the Storm').map((r) => r.records)).toEqual([1, 1]);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });

  it('leaves out Main when every room is in a rule, and the first rule that names a sector wins', () => {
    const { map } = build(stormWalk(), {
      sectorSubzones: [
        { sector: 'inside', name: 'Keep', kind: 'consistent' },
        MAZE,
        { sector: 'air', name: 'Later', kind: 'loop' },
      ],
    });
    expect(newArea(map).subzones.map((z) => z.id)).toEqual(['tower-keep', 'tower-the-tempest']);
  });

  it('is the same result as before when no rule is given', () => {
    const plain = build(stormWalk());
    const empty = build(stormWalk(), { stopAt: [], sectorSubzones: [] });
    expect(JSON.stringify(empty.map)).toBe(JSON.stringify(plain.map));
    expect(plain.report.subzones).toEqual([{ id: 'tower-main', name: 'Main', kind: 'consistent', rooms: 6 }]);
  });

  it('names a subzone whose name has no letters or digits in a way that still validates', () => {
    const { map } = build(stormWalk(), { sectorSubzones: [{ sector: 'air', name: '***', kind: 'maze' }] });
    expect(newArea(map).subzones.map((z) => z.id)).toEqual(['tower-main', 'tower-part']);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });
});

describe('typed links survive every step that rebuilds the map before it is published (MAPID-13)', () => {
  const withTyped = (): MapFile => ({
    ...published(),
    typedLinks: [
      {
        id: 'pt1',
        from: 'hall',
        command: 'enter yard',
        to: 'yard',
        state: 'confirmed',
        confidence: 0.9,
        offPage: false,
        traversals: 5,
      },
    ],
  });

  it('adding an area keeps them, and an exit toward the new area does not touch them', () => {
    const { map } = build(towerWalk(), {}, withTyped());
    expect(map.typedLinks).toEqual(withTyped().typedLinks);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });

  it('marking doors and setting subzone kinds keep them', () => {
    expect(applyDoors(withTyped(), new Map()).map.typedLinks).toEqual(withTyped().typedLinks);
    const kinds = applyKinds(withTyped(), { ks: 'maze' });
    expect(kinds.map.typedLinks).toEqual(withTyped().typedLinks);
    expect(kinds.changed).toEqual(['ks']);
  });
});

describe('parseSectorSubzone', () => {
  it('reads sector, name and kind, taking the name from between the first and the last equals sign', () => {
    expect(parseSectorSubzone('air=The Tempest=maze')).toEqual({ sector: 'air', name: 'The Tempest', kind: 'maze' });
    expect(parseSectorSubzone(' air = A=B = loop ')).toEqual({ sector: 'air', name: 'A=B', kind: 'loop' });
  });

  it('says what is wrong in one sentence', () => {
    expect(parseSectorSubzone('air')).toEqual({ error: '--sector-subzone needs "<sector>=<name>=<kind>", not "air"' });
    expect(parseSectorSubzone('air=maze')).toEqual({
      error: '--sector-subzone needs "<sector>=<name>=<kind>", not "air=maze"',
    });
    expect(parseSectorSubzone('=x=maze')).toEqual({
      error: '--sector-subzone needs "<sector>=<name>=<kind>", not "=x=maze"',
    });
    expect(parseSectorSubzone('air= =maze')).toEqual({
      error: '--sector-subzone needs a sector and a name in "air= =maze"',
    });
    expect(parseSectorSubzone('air=The Tempest=swamp')).toEqual({
      error: '"swamp" is not a subzone kind (consistent, maze, teleport, loop)',
    });
  });
});

describe('applyDoors', () => {
  it('marks doors and locks by the database’s exit id, and reports door exits the map has no link for', () => {
    const doors = doorsOfExits([
      { ExitId: 1, ExitKindID: 1 },
      { ExitId: 2, ExitKindID: 2 },
      { ExitId: 3, ExitKindID: 0 },
      { ExitId: 4, ExitKindID: 1 },
      { ExitId: 'x', ExitKindID: 1 },
      { ExitId: 5.5, ExitKindID: 2 },
      { ExitId: 6 },
    ]);
    expect([...doors]).toEqual([
      ['azl1', 'door'],
      ['azl2', 'locked'],
      ['azl4', 'door'],
    ]);
    const map = published();
    map.links = [link('azl1', 'hall', 'E', null), link('azl2', 'hall', 'S', null), link('azl9', 'hall', 'W', null)];
    const { map: out, report } = applyDoors(map, doors);
    expect(out.links.map((l) => l.door)).toEqual(['door', 'locked', undefined]);
    expect(report).toEqual({ doors: 1, locked: 1, unmatched: ['azl4'] });
    expect(map.links[0].door).toBeUndefined();
  });
});

describe('a published room that was rebuilt in the game (same, sameRoom, renew)', () => {
  /** The hall was rebuilt: a new title, new text, and an exit east to an annex; a second walked room shares the new title. */
  function rebuilt() {
    const links = [way('n1', 'E', 'a1'), way('a1', 'W', 'n1'), way('a1', 'E', 'n2'), way('n2', 'W', 'a1')];
    return walkedMap(
      [
        seen('n1', 'New Name', links, [], {
          description: 'A rebuilt hall of black glass.',
          sector: 'mountain',
          sources: [{ kind: 'walked', date: '2026-12-01' }],
        }),
        seen('a1', 'Annex', links, [], { description: 'An annex.' }),
        seen('n2', 'New Name', links, [], { description: 'A different room with the same new name.' }),
      ],
      links,
    );
  }
  const options: Partial<AddAreaOptions> = { startTitle: 'Annex', sameRoom: { n1: 'hall' }, renew: ['hall'] };

  it('names one walked room as the published one when the title is shared, and gives it the title, text and sector it has now', () => {
    const { map, report } = build(rebuilt(), options);
    const hall = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall') as Room;
    expect(hall).toMatchObject({
      title: 'New Name',
      description: 'A rebuilt hall of black glass.',
      sector: 'mountain',
    });
    expect(hall.sources?.at(-1)).toEqual({ kind: 'walked', date: '2026-12-01' });
    expect(report.renewed).toEqual([{ id: 'hall', was: 'Old Hall', now: 'New Name' }]);
    // the walked room the published one is NOT is a new room of the area, and the way east from the hall leads into the area
    expect(
      roomsIn(map)
        .map((r) => r.title)
        .sort(),
    ).toEqual(['Annex', 'New Name']);
    expect(report.entries).toEqual([{ from: 'hall', dir: 'E', to: 'tower-r1' }]);
  });

  it('names every walked room with a title by the title when asked that way', () => {
    const { map, report } = build(rebuilt(), { startTitle: 'Annex', same: { 'New Name': 'hall' }, renew: ['hall'] });
    expect(report.renewed).toHaveLength(1);
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex']);
  });

  it('leaves the published room as it is without renew', () => {
    const { map, report } = build(rebuilt(), { startTitle: 'Annex', sameRoom: { n1: 'hall' } });
    const hall = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall') as Room;
    expect(hall.title).toBe('Old Hall');
    expect(report.renewed).toEqual([]);
  });

  it('refuses a walked room the layer lacks, a published room the map lacks, and a renewal nothing names', () => {
    const refusal = (extra: Partial<AddAreaOptions>): string => {
      const result = addAreaFromWalk(published(), rebuilt(), { ...OPTIONS, startTitle: 'Annex', ...extra });
      if (result.ok) throw new Error('expected a refusal');
      return result.reason;
    };
    expect(refusal({ sameRoom: { zzz: 'hall' } })).toBe('the walked layer has no room "zzz"');
    expect(refusal({ sameRoom: { n1: 'ghost' } })).toBe(
      'walked room "n1" is said to be room ghost, which the map does not have',
    );
    expect(refusal({ renew: ['yard'], sameRoom: { n1: 'hall' } })).toBe(
      'room yard is to be renewed but no walked room is named as it (--is or --same-room)',
    );
  });

  it('keeps the text and sector of a renewed room when the walk had none, and writes a source when the room had none', () => {
    const links = [way('n1', 'E', 'a1'), way('a1', 'W', 'n1')];
    const walked = walkedMap(
      [seen('n1', 'New Name', links), seen('a1', 'Annex', links, [], { description: 'An annex.' })],
      links,
    );
    const bare = published();
    delete (bare.continents[0].areas[0].subzones[0].rooms[0] as Partial<Room>).sources; // a published room with no sources at all
    const { map } = build(walked, { startTitle: 'Annex', sameRoom: { n1: 'hall' }, renew: ['hall'] }, bare);
    const hall = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall') as Room;
    expect(hall.title).toBe('New Name');
    expect(hall.description).toBe(LONG('A hall of old stone.')); // the walk had no text: the published one stays
    expect(hall.sources).toEqual([{ kind: 'walked' }]);
  });
});

describe('a place the game now prints under a new title (separate)', () => {
  /** The published "Old Hall" and the walked "New Hall" share their opening text; an annex lies east of the walked one, the published yard east of that. */
  function renamedHall() {
    const links = [way('n1', 'E', 'a1'), way('a1', 'W', 'n1'), way('a1', 'E', 'y1')];
    return walkedMap(
      [
        seen('n1', 'New Hall', links, [], { description: LONG('A hall of old stone.'), sector: 'inside' }),
        seen('a1', 'Annex', links, [], { description: 'An annex.' }),
        seen('y1', 'The Yard', links, [], { description: 'A yard.' }),
      ],
      links,
    );
  }

  it('takes the walked room for the published one by its text when nothing says otherwise', () => {
    const { map, report } = build(renamedHall(), { startTitle: 'Annex' });
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex']);
    expect(report.entries).toEqual([{ from: 'hall', dir: 'E', to: 'tower-r1' }]);
  });

  it('adds the walked room beside the published one, keeps the old room untouched and joins the area to both', () => {
    const before = published();
    const { map, report } = build(renamedHall(), { startTitle: 'Annex', separate: ['new hall'] }, before);
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex', 'New Hall']);
    expect(report.rooms.map((r) => r.title)).toEqual(['Annex', 'New Hall']);
    expect(report.entries).toEqual([]);
    expect(linkOf(map, 'tower-r1', 'E')).toMatchObject({ to: 'yard' });
    const old = map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall') as Room;
    expect(old.title).toBe('Old Hall');
    expect(old.description).toBe(LONG('A hall of old stone.'));
    expect(report.renewed).toEqual([]);
    expect(linkOf(map, 'tower-r2', 'E')).toMatchObject({ to: 'tower-r1', reverse: true });
    expect(linkOf(map, 'tower-r1', 'W')).toMatchObject({ to: 'tower-r2' });
    expect(validateMapFile(map)).toMatchObject({ ok: true });
    expect(before).toEqual(published());
  });

  it('lets a pin win: a room named as a published one is that room even when its title is separate', () => {
    const { map, report } = build(renamedHall(), { startTitle: 'Annex', separate: ['New Hall'], sameRoom: { n1: 'hall' } });
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex']);
    expect(report.entries).toEqual([{ from: 'hall', dir: 'E', to: 'tower-r1' }]);
  });

  it('leaves every other walked room matched by its text', () => {
    const { map } = build(renamedHall(), { startTitle: 'Annex', separate: ['Some Other Title'] });
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex']);
  });
});

describe('a published room is found by its older titles too (altTitles)', () => {
  /** The published hall keeps "Old Gatehouse" as an older title; the walk calls it that, with another text and the same exits (north only). */
  function gatehouseWalk() {
    const links = [way('n1', 'N', 'a1'), way('a1', 'S', 'n1'), way('a1', 'N', 'y1')];
    return walkedMap(
      [
        seen('n1', 'Old Gatehouse', links, [], { description: 'A gatehouse.' }),
        seen('a1', 'Annex', links, [], { description: 'An annex.' }),
        seen('y1', 'The Yard', links, [], { description: 'A yard.' }),
      ],
      links,
    );
  }
  const withOlderTitle = (): MapFile => {
    const map = published();
    (map.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall') as Room).altTitles = ['Old Gatehouse'];
    return map;
  };

  it('takes the walked room for the published one when its title is an older title of that room', () => {
    const { map } = build(gatehouseWalk(), { startTitle: 'Annex' }, withOlderTitle());
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex']);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });

  it('adds it as a room of its own when no published room has that title, old or new', () => {
    const { map } = build(gatehouseWalk(), { startTitle: 'Annex' });
    expect(roomsIn(map).map((r) => r.title)).toEqual(['Annex', 'Old Gatehouse']);
  });
});

describe('a separate room takes the unwalked exits of its published twin', () => {
  /** The annex leads west into "New Hall" (a declared exit north, never walked, and no other) and east into the published yard. */
  function walk(newHallExits: Direction[]) {
    const links = [way('a1', 'W', 'n1'), way('a1', 'E', 'y1')];
    return walkedMap(
      [
        seen('n1', 'New Hall', links, newHallExits, { description: LONG('A hall of old stone.') }),
        seen('a1', 'Annex', links, [], { description: 'An annex.' }),
        seen('y1', 'The Yard', links, [], { description: 'A yard.' }),
      ],
      links,
    );
  }
  const withDoor = (): MapFile => {
    const map = published();
    const exit = map.links.find((l) => l.id === 'p1')!;
    exit.door = 'door';
    exit.sources = [{ kind: 'azah', ref: '1', credit: 'Azah' }, { kind: 'walked', date: '2026-04-04' }];
    return map;
  };
  const hallOf = (map: MapFile) => roomsIn(map).find((r) => r.title === 'New Hall')!;

  it('links the exit to where the twin’s exit leads, as a candidate that carries the twin’s door and sources', () => {
    const { map, report } = build(walk(['N']), { startTitle: 'Annex', separate: ['New Hall'] }, withDoor());
    const hall = hallOf(map);
    expect(map.links.find((l) => l.id === hall.exits.N)).toMatchObject({
      from: hall.id,
      dir: 'N',
      to: 'yard',
      state: 'candidate',
      traversals: 0,
      reverse: false,
      door: 'door',
      sources: [{ kind: 'walked', date: '2026-04-04' }], // the imported credit stays with the twin
    });
    expect(map.links.find((l) => l.id === hall.exits.N)!.confidence).toBeLessThanOrEqual(0.5);
    expect(report.fromTwin).toEqual([{ roomId: hall.id, dir: 'N', to: 'yard', twin: 'hall' }]);
    expect(validateMapFile(map)).toMatchObject({ ok: true });
  });

  it('leaves every unwalked exit unknown when the exit lists differ', () => {
    const { map, report } = build(walk(['N', 'S']), { startTitle: 'Annex', separate: ['New Hall'] });
    // the exit lists differ (N and S against the twin’s N): no twin, every unwalked exit stays unknown
    expect(report.fromTwin).toEqual([]);
    const hall = hallOf(map);
    expect(map.links.find((l) => l.id === hall.exits.N)).toMatchObject({ to: null, state: 'unknown-target' });
    expect(map.links.find((l) => l.id === hall.exits.S)).toMatchObject({ to: null, state: 'unknown-target' });
  });

  it('does nothing without separate: the room is the published one', () => {
    const { report } = build(walk(['N']), { startTitle: 'Annex' });
    expect(report.fromTwin).toEqual([]);
    expect(report.rooms.map((r) => r.title)).toEqual(['Annex']);
  });
});

describe('a separate room and its twin: the thin cases', () => {
  const links = [way('a1', 'W', 'n1'), way('a1', 'E', 'y1')];
  const walkOf = (description: string | undefined) =>
    walkedMap(
      [
        seen('n1', 'New Hall', links, ['N'], description === undefined ? {} : { description }),
        seen('a1', 'Annex', links, [], { description: 'An annex.' }),
        seen('y1', 'The Yard', links, [], { description: 'A yard.' }),
      ],
      links,
    );
  const hall = (map: MapFile) => roomsIn(map).find((r) => r.title === 'New Hall')!;

  it('finds no twin for a room whose text is too short to name it, or that has none', () => {
    for (const text of ['A hall.', undefined]) {
      const { map, report } = build(walkOf(text), { startTitle: 'Annex', separate: ['New Hall'] });
      expect(report.fromTwin).toEqual([]);
      expect(map.links.find((l) => l.id === hall(map).exits.N)).toMatchObject({ to: null, state: 'unknown-target' });
    }
  });

  it('takes a twin exit that has no recorded sources and no door as a link with neither', () => {
    const map = published();
    delete (map.links.find((l) => l.id === 'p1') as Partial<Link>).sources;
    const built = build(walkOf(LONG('A hall of old stone.')), { startTitle: 'Annex', separate: ['New Hall'] }, map).map;
    const taken = built.links.find((l) => l.id === hall(built).exits.N) as Link;
    expect(taken).toMatchObject({ to: 'yard', state: 'candidate', sources: [] });
    expect(taken.door).toBeUndefined();
  });
});
