// The renderer's options for the player's map: dark colours, fainter rooms, what lies past the area, turned arrows, doors, a visible self loop.
import { applyFog } from './fog.js';
import { sliceMap } from './hierarchy.js';
import { renderSvg, type BeyondRoom, type RenderView } from './render.js';
import type { Direction, Link, MapFile, Room } from './schema.js';
import { area, link, room, subzone } from './testing/fixtures.js';
import { validateMapFile } from './validate.js';

const at = (x: number, y: number, z = 0) => ({ x, y, z });

function mapWith(rooms: Room[], links: Link[], others: Room[] = []): MapFile {
  const exits = (r: Room): Room => ({
    ...r,
    exits: Object.fromEntries(links.filter((l) => l.from === r.id).map((l) => [l.dir, l.id])),
  });
  const areas = [area('a', [subzone('s', rooms.map(exits))])];
  if (others.length > 0) areas.push(area('b', [subzone('t', others.map(exits))]));
  return { version: 1, continents: [{ id: 'c', name: 'C', areas }], links };
}

const draw = (map: MapFile, view: Partial<RenderView> = {}): string =>
  renderSvg(sliceMap(map, 'area', 'a') as NonNullable<ReturnType<typeof sliceMap>>, { layout: 'grid', ...view });

const count = (svg: string, text: string): number => svg.split(text).length - 1;

/** A room in the middle with an exit out of the area, and a neighbour to the east. */
const border = (dir: Direction = 'N', extra: Partial<Link> = {}): MapFile =>
  mapWith(
    [room('r1', 'Gate', { coords: at(0, 0) }), room('r2', 'Yard', { coords: at(1, 0) })],
    [
      link('out', 'r1', dir, 'far', { offPage: true, ...extra }),
      link('e', 'r1', dir === 'E' ? 'S' : 'E', 'r2', { state: 'confirmed' }),
    ],
    [room('far', 'Mossy Path', { coords: at(0, 0) })],
  );

const far: BeyondRoom = { id: 'far', title: 'Mossy Path', areaName: 'Deep Forest' };

describe('theme', () => {
  it('draws the light picture as it always did unless dark is asked for', () => {
    const map = border();
    expect(draw(map, { theme: 'light' })).toBe(draw(map));
    expect(draw(map)).toContain('fill="#222"');
  });

  it('draws names, chips, lines and plain tiles for a dark surface', () => {
    const svg = draw(border(), { theme: 'dark' });
    expect(svg).not.toBe(draw(border()));
    expect(svg).toContain('fill="#e8eaee" stroke="#17191d"'); // names
    expect(svg).toContain('r="8" fill="#262a31"'); // the chip
    expect(svg).toContain('stroke="#6fbf7f"'); // a confirmed line
    expect(svg).toContain('fill="#4a505b"'); // a plain tile
    expect(svg).not.toContain('fill="#222"');
  });

  it('darkens the tiles of maze rooms and ghost floors too', () => {
    const map = mapWith(
      [room('r1', 'Low', { coords: at(0, 0) }), room('r2', 'High', { coords: at(0, 0, 1) })],
      [link('self', 'r1', 'N', 'r1')],
    );
    const svg = draw(map, { theme: 'dark', ghosts: 1 });
    expect(svg).toContain('fill="#53366e"');
    expect(svg).toMatch(/data-ghost-room="r2"[^>]*fill="#4a505b" stroke="#a8b0c0"/);
  });
});

describe('certainty', () => {
  const map = border();
  const tile = (svg: string, id: string): string => new RegExp(`<polygon data-room="${id}"[^>]*>`).exec(svg)?.[0] ?? '';

  it('draws a room fainter the less sure the visit, and leaves the rest solid', () => {
    const svg = draw(map, { certainty: new Map([['r1', 0.5]]) });
    expect(tile(svg, 'r1')).toContain('opacity="0.65" data-certainty="0.5"');
    expect(tile(svg, 'r2')).not.toContain('opacity');
    // one plain underlay, under the faint tile only, so the links do not show through it
    expect(count(svg, 'data-under="true"')).toBe(1);
    expect(svg.indexOf('data-under="true"')).toBeLessThan(svg.indexOf('<polygon data-room="r1"'));
    expect(draw(map)).not.toContain('data-under');
    expect(tile(draw(map, { certainty: new Map([['r1', -1]]) }), 'r1')).toContain('opacity="0.3" data-certainty="0"');
    expect(tile(draw(map, { certainty: new Map([['r1', 1]]) }), 'r1')).not.toContain('opacity');
  });
});

describe('beyond the area', () => {
  it('draws a faded tile one step out of the exit, with the room and its area written apart, that a click can follow', () => {
    const svg = draw(border('N'), { beyond: [far] });
    const group = /<g data-beyond="far"[\s\S]*?<\/g><g data-layer="links">/.exec(svg)?.[0] ?? '';
    expect(group).toContain('data-offpage-to="far"');
    expect(group).toContain('>Mossy Path</text>');
    expect(group).toMatch(/font-style="italic" font-weight="700" data-beyond-area="true">Deep Forest</);
    expect(group).not.toContain('data-beyond-continent');
    expect(group).toContain('<title>Mossy Path (Deep Forest). Click to go there.</title>');
    expect(svg).not.toContain('data-room="far"'); // not a room of this picture
  });

  it('writes the continent when it is given', () => {
    const svg = draw(border('N'), { beyond: [{ ...far, continentName: 'Elsewhere' }] });
    expect(svg).toMatch(/data-beyond-continent="true">Elsewhere</);
    expect(svg).toContain('(Deep Forest, Elsewhere)');
    const long = draw(border('N'), { beyond: [{ ...far, continentName: 'Another Continent' }] });
    expect(long).toMatch(/data-beyond-continent="true">Another</);
    expect(long).toMatch(/data-beyond-continent="true">Continent</);
  });

  it('keeps the tile inside the picture and inside what a viewer fits', () => {
    const without = draw(border('N'));
    const svg = draw(border('N'), { beyond: [far] });
    const height = (s: string): number => Number(/ height="([\d.]+)"/.exec(s)?.[1]);
    expect(height(svg)).toBeGreaterThanOrEqual(height(without));
    const points = /data-beyond="far"[\s\S]*?<polygon points="([^"]+)"/.exec(svg)![1].split(' ');
    for (const pair of points) for (const value of pair.split(',')) expect(Number(value)).toBeGreaterThan(0);
    const bounds = (s: string): number[] => /data-bounds="([^"]+)"/.exec(s)![1].split(' ').map(Number);
    expect(bounds(svg)[3]).toBeGreaterThan(bounds(without)[3]);
  });

  it('draws up to two rooms further on, and no more', () => {
    const next = [
      { dir: 'N' as const, title: 'Deeper' },
      { dir: 'E' as const, title: 'Deepest' },
      { dir: 'E' as const, title: 'Too far' },
    ];
    const svg = draw(border('N'), { beyond: [{ ...far, next }] });
    expect(svg).toContain('<title>Deeper</title>');
    expect(svg).toContain('<title>Deepest</title>');
    expect(svg).not.toContain('Too far');
  });

  it('names each further room under its tile, outside the fainter group, so the name stays as readable as the first one', () => {
    const next = [
      { dir: 'N' as const, title: 'Deeper' },
      { dir: 'E' as const, title: 'Deepest' },
    ];
    const svg = draw(border('N'), { beyond: [{ ...far, next }] });
    expect(svg).toMatch(/data-beyond-further="true">Deeper</);
    expect(svg).toMatch(/data-beyond-further="true">Deepest</);
    const faint = [...svg.matchAll(/<g opacity="0.6">[^]*?<\/g>/g)].map((m) => m[0]);
    expect(faint.length).toBeGreaterThan(0);
    expect(faint.some((group) => group.includes('<text'))).toBe(false);
    expect(draw(border('N'), { beyond: [{ ...far, next }], labels: false })).not.toContain('data-beyond-further');
    // a further room with no title has nothing to write
    expect(draw(border('N'), { beyond: [{ ...far, next: [{ dir: 'N', title: '' }] }] })).not.toContain(
      'data-beyond-further',
    );
  });

  it('draws the rooms past the edge that are on the route, and the lines to them, in the route colour', () => {
    const next = [
      { dir: 'N' as const, title: 'Deeper', route: true },
      { dir: 'E' as const, title: 'Deepest' },
    ];
    const plain = draw(border('N'), { beyond: [{ ...far, next }] });
    expect(plain).not.toContain('data-beyond-route');
    expect(plain).not.toContain('#ff9f1c');
    const svg = draw(border('N'), { beyond: [{ ...far, route: true, next }] });
    // the first room beyond, and the one further on that is marked, have a route tile; the one that is not marked keeps the plain look
    expect(count(svg, 'data-beyond-route="true"')).toBe(2);
    expect(count(svg, 'stroke="#ff9f1c" stroke-width="2" stroke-dasharray="2 4"')).toBe(2); // the line out of the exit and the one on to Deeper
    expect(svg).toMatch(/<line [^>]*stroke="[^"]*" stroke-width="1" stroke-dasharray="2 4"\/>/); // the line on to Deepest stays plain
  });

  it('draws as many further rooms as the view asks for, never more than six, and none for zero', () => {
    const next = Array.from({ length: 8 }, (_, i) => ({ dir: 'N' as const, title: `Room ${i + 1}` }));
    const drawn = (depth: number | undefined): number =>
      count(
        draw(border('N'), { beyond: [{ ...far, next }], ...(depth === undefined ? {} : { beyondDepth: depth }) }),
        'data-beyond-further',
      );
    expect(drawn(undefined)).toBe(2); // the default picture is the one it always was
    expect(drawn(4)).toBe(4);
    expect(drawn(99)).toBe(6);
    expect(drawn(0)).toBe(0);
    expect(drawn(-3)).toBe(0);
    expect(drawn(Number.NaN)).toBe(2);
    expect(drawn(2.6)).toBe(3);
  });

  it('puts a hook on every room name so a viewer can dim the names of some rooms', () => {
    expect(draw(border('N'))).toMatch(/<text data-name-of="r1" /);
    expect(draw(border('N'), { labels: false })).not.toContain('data-name-of');
  });

  it('stops the further rooms at a step up or down, or at a cell already taken', () => {
    const up = draw(border('N'), { beyond: [{ ...far, next: [{ dir: 'U', title: 'Attic' }] }] });
    expect(up).not.toContain('Attic');
    // back south from the tile beyond is the gate itself
    const back = draw(border('N'), { beyond: [{ ...far, next: [{ dir: 'S', title: 'Back' }] }] });
    expect(back).not.toContain('<title>Back</title>');
  });

  it('keeps to the arrow when the cell is taken, the target is unknown, or the exit goes up or down', () => {
    expect(draw(border('W'), { beyond: [far] })).toContain('data-beyond'); // west is free
    const taken = mapWith(
      [room('r1', 'Gate', { coords: at(0, 0) }), room('r2', 'Yard', { coords: at(1, 0) })],
      [link('out', 'r1', 'E', 'far', { offPage: true })],
      [room('far', 'Mossy Path', { coords: at(0, 0) })],
    );
    expect(draw(taken, { beyond: [far] })).not.toContain('data-beyond');
    expect(draw(taken, { beyond: [far] })).toContain('data-offpage-to="far"');
    expect(draw(border('N'), { beyond: [{ ...far, id: 'other' }] })).not.toContain('data-beyond');
    expect(draw(border('U'), { beyond: [far] })).not.toContain('data-beyond');
  });

  it('gives a cell to one exit only', () => {
    const map = mapWith(
      [room('r1', 'West', { coords: at(0, 0) }), room('r2', 'East', { coords: at(2, 0) })],
      [link('a', 'r1', 'E', 'far', { offPage: true }), link('b', 'r2', 'W', 'far2', { offPage: true })],
      [room('far', 'One', { coords: at(0, 0) }), room('far2', 'Two', { coords: at(1, 0) })],
    );
    const svg = draw(map, {
      beyond: [
        { id: 'far', title: 'One', areaName: 'Forest' },
        { id: 'far2', title: 'Two', areaName: 'Forest' },
      ],
    });
    expect(count(svg, 'data-beyond="')).toBe(1);
  });

  it('writes no names when names are off, and escapes what it writes', () => {
    const hostile = { id: 'far', title: '<b>"x"</b>', areaName: '<script>', continentName: "a'b" };
    expect(draw(border('N'), { beyond: [far], labels: false })).not.toContain('>Deep Forest</text>');
    const svg = draw(border('N'), { beyond: [hostile] });
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('&lt;script&gt;');
  });

  it('names nothing the player has not seen under fog', () => {
    const fogged = applyFog(border('N'), new Set(['r1', 'r2']));
    const svg = draw(fogged, { beyond: [far] });
    expect(svg).not.toContain('Mossy Path');
    expect(svg).not.toContain('Deep Forest');
    expect(svg).not.toContain('data-beyond');
  });
});

describe('the arrow of an exit that leaves the area', () => {
  const angles: [Direction, number | null][] = [
    ['E', null],
    ['NE', -45],
    ['N', -90],
    ['NW', -135],
    ['W', 180],
    ['SW', 135],
    ['S', 90],
    ['SE', 45],
  ];

  it.each(angles)('points %s the way the exit goes', (dir, angle) => {
    const svg = draw(border(dir));
    const text = /<text [^>]*>→<\/text>/.exec(svg)![0];
    if (angle === null) expect(text).not.toContain('transform');
    else expect(text).toContain(`transform="rotate(${angle} `);
  });

  it('leaves the question mark of an exit nobody followed upright', () => {
    const svg = draw(mapWith([room('r1', 'Gate', { coords: at(0, 0) })], [link('q', 'r1', 'N', null)]));
    expect(/<text [^>]*>\?<\/text>/.exec(svg)![0]).not.toContain('transform');
  });
});

describe('an exit back into the same room', () => {
  it('is drawn, when the room is chosen, as a loop well over a tile across', () => {
    const map = mapWith([room('r1', 'Round', { coords: at(0, 0) })], [link('self', 'r1', 'N', 'r1')]);
    const svg = draw(map, { trace: 'r1', tile: 40 });
    const path = /data-trace-to="r1"[\s\S]*?<path d="M([^"]+)"/.exec(svg)![1];
    const v = path.split(/[ C,]+/).map(Number);
    const point = (t: number, i: number): number => {
      const u = 1 - t;
      return u * u * u * v[i] + 3 * u * u * t * v[i + 2] + 3 * u * t * t * v[i + 4] + t * t * t * v[i + 6];
    };
    const samples = Array.from({ length: 41 }, (_, k) => ({ x: point(k / 40, 0), y: point(k / 40, 1) }));
    const span = (values: number[]): number => Math.max(...values) - Math.min(...values);
    expect(Math.max(span(samples.map((s) => s.x)), span(samples.map((s) => s.y)))).toBeGreaterThanOrEqual(48);
  });
});

describe('doors', () => {
  const pair = (a: Partial<Link>, b: Partial<Link> = {}): MapFile =>
    mapWith(
      [room('r1', 'Hall', { coords: at(0, 0) }), room('r2', 'Study', { coords: at(1, 0) })],
      [link('e', 'r1', 'E', 'r2', a), link('w', 'r2', 'W', 'r1', b)],
    );

  it('draws none where no door is known', () => {
    expect(draw(pair({}))).not.toContain('data-door');
  });

  it('marks a door in the middle of the join between the two tiles, over the names', () => {
    const svg = draw(pair({ door: 'door' }));
    const line = /<line data-link="e"[^>]*x1="([\d.]+)"[^>]*x2="([\d.]+)"/.exec(svg)!;
    const rect = /<g data-door="door"><rect x="([\d.]+)"/.exec(svg)!;
    expect(Number(rect[1]) + 4).toBeCloseTo((Number(line[1]) + Number(line[2])) / 2, 0);
    expect(svg.indexOf('data-door')).toBeGreaterThan(svg.lastIndexOf('>Study</text>'));
    expect(svg).toContain('<title>Door</title>');
  });

  it('marks a lock, drawn over a plain door when the exit and its way back differ', () => {
    const svg = draw(pair({ door: 'locked' }, { door: 'door' }));
    expect(svg.indexOf('data-door="locked"')).toBeGreaterThan(svg.indexOf('data-door="door"'));
    expect(svg).toContain('<title>Locked door</title>');
  });

  it('marks a door beside the chip where there is no join to draw it on', () => {
    expect(draw(border('N', { door: 'door' }))).toContain('data-door="door"');
    const stub = mapWith([room('r1', 'Hall', { coords: at(0, 0) })], [link('q', 'r1', 'N', null, { door: 'locked' })]);
    expect(draw(stub)).toContain('data-door="locked"');
    const twisted = mapWith(
      [room('r1', 'Hall', { coords: at(0, 0) }), room('r2', 'Study', { coords: at(1, 0) })],
      [link('t', 'r1', 'N', 'r2', { door: 'door' })],
    );
    expect(draw(twisted)).toContain('data-door="door"');
  });

  it('draws none for a stair', () => {
    const stairs = mapWith(
      [room('r1', 'Hall', { coords: at(0, 0) }), room('r2', 'Attic', { coords: at(0, 0, 1) })],
      [link('u', 'r1', 'U', 'r2', { door: 'locked' })],
    );
    expect(draw(stairs)).not.toContain('data-door');
  });

  it('is read by the strict reader as a door or a locked door only', () => {
    expect(validateMapFile(pair({ door: 'door' }, { door: 'locked' })).ok).toBe(true);
    const bad = validateMapFile(pair({ door: 'open' as unknown as Link['door'] }));
    expect(bad.ok).toBe(false);
    expect(JSON.stringify(bad)).toContain('door');
  });

  it('is not told for an exit the player has not taken', () => {
    const map = pair({ door: 'locked' }, { door: 'door' });
    expect(applyFog(map, new Set(['r1'])).links.map((l) => l.door)).toEqual([undefined]);
    expect(applyFog(map, new Set(['r1', 'r2'])).links.map((l) => l.door)).toEqual(['locked', 'door']);
  });
});

describe('the dark theme on a continent and on an empty picture', () => {
  const continent = (theme?: 'dark' | 'light'): string =>
    renderSvg(
      {
        level: 'continent',
        id: 'c',
        title: 'C',
        areas: [
          { id: 'a', name: 'Alpha Hills', placement: { x: 0, y: 0, w: 8, h: 8 }, rooms: 40 },
          { id: 'b', name: 'Beta Vale', placement: { x: 14, y: 0, w: 8, h: 8 }, rooms: 40 },
          { id: 'u', name: 'Unplaced', placement: null, rooms: 1 },
        ],
        rooms: [],
        links: [],
        unplaced: [],
        derivedCoords: false,
        areaLinks: [{ from: 'a', to: 'b', dir: 'E', count: 1 }],
      },
      { layout: 'grid', ...(theme ? { theme } : {}) },
    );

  it('writes every word in the light ink on dark boxes, with a line light enough to see', () => {
    const svg = continent('dark');
    const texts = svg.match(/<text [^>]*>/g) ?? [];
    expect(texts.length).toBeGreaterThanOrEqual(3);
    expect(texts.every((t) => t.includes('fill="#e8eaee"'))).toBe(true);
    expect(count(svg, 'fill="#4a505b" stroke="#a8b0c0"')).toBe(2);
    expect(svg).toContain('stroke="#98a1b3" stroke-width="1.6"');
  });

  it('leaves the light picture as it was', () => {
    const svg = continent();
    expect(svg).toBe(continent('light'));
    expect(svg).not.toContain('#e8eaee');
    expect(count(svg, 'fill="#dde1e6" stroke="#667"')).toBe(2);
    expect(svg).toContain('stroke="#5f6f8c" stroke-width="1.6"');
  });

  it('writes the empty message in the light ink only on dark', () => {
    const empty = {
      level: 'continent' as const,
      id: 'c',
      title: 'C',
      areas: [],
      rooms: [],
      links: [],
      unplaced: [],
      derivedCoords: false,
    };
    expect(renderSvg(empty, { layout: 'grid', theme: 'dark' })).toContain('fill="#e8eaee">Nothing mapped here yet');
    expect(renderSvg(empty, { layout: 'grid' })).toContain('font-family="sans-serif">Nothing mapped here yet');
  });
});
