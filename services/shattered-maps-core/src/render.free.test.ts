import { sliceMap } from './hierarchy.js';
import { Places } from './positions.js';
import { classifyLink, renderSvg, type BeyondRoom, type RenderView } from './render.js';
import type { Link, MapFile, Room } from './schema.js';
import { area, link, room, subzone } from './testing/fixtures.js';

/** Rooms between cells (free placement): drawn where they are, never merged, and the "in the way" and "free cell" checks count them (E17). */

const at = (x: number, y: number, z = 0) => ({ x, y, z });

function mapWith(rooms: Room[], links: Link[]): MapFile {
  const exits = (r: Room): Room => ({ ...r, exits: Object.fromEntries(links.filter((l) => l.from === r.id).map((l) => [l.dir, l.id])) });
  return { version: 1, continents: [{ id: 'c', name: 'C', areas: [area('a', [subzone('s', rooms.map(exits))])] }], links };
}

const draw = (map: MapFile, view: Partial<RenderView> = {}): string =>
  renderSvg(sliceMap(map, 'area', 'a') as NonNullable<ReturnType<typeof sliceMap>>, { layout: 'grid', ...view });

const tilePoints = (svg: string, id: string): string => new RegExp(`<polygon data-room="${id}" points="([^"]*)"`).exec(svg)?.[1] ?? '';
const firstX = (points: string): number => Number(points.split(' ')[0].split(',')[0]);
const firstY = (points: string): number => Number(points.split(' ')[0].split(',')[1]);

describe('renderSvg: rooms between cells', () => {
  const whole = mapWith([room('r1', 'West', { coords: at(0, 0) }), room('r2', 'East', { coords: at(1, 0) }), room('r3', 'South', { coords: at(0, 1) })], []);
  const free = mapWith([room('r1', 'West', { coords: at(0, 0) }), room('r2', 'East', { coords: at(1.5, 0) }), room('r3', 'South', { coords: at(0, 1.25) })], []);

  it('draws a room at its decimal position: a half cell further than the whole-cell picture, a quarter cell down', () => {
    const a = draw(whole);
    const b = draw(free);
    // a cell is 100 pixels across and 100 down on this layout (see render.test.ts), so half a cell is 50 and a quarter is 25
    expect(firstX(tilePoints(b, 'r2')) - firstX(tilePoints(a, 'r2'))).toBeCloseTo(50, 1);
    expect(firstY(tilePoints(b, 'r3')) - firstY(tilePoints(a, 'r3'))).toBeCloseTo(0.25 * (firstY(tilePoints(a, 'r3')) - firstY(tilePoints(a, 'r1'))), 1);
    expect(tilePoints(b, 'r1')).toBe(tilePoints(a, 'r1'));
    expect(b).not.toContain('NaN');
  });

  it('keeps two rooms half a cell apart as two tiles, each with its own id and title', () => {
    const svg = draw(mapWith([room('r1', 'West', { coords: at(0, 0) }), room('r2', 'East', { coords: at(0.5, 0) })], []));
    expect(svg.match(/<polygon data-room=/g)).toHaveLength(2);
    expect(tilePoints(svg, 'r1')).not.toBe(tilePoints(svg, 'r2'));
    expect(svg).toContain('<title>West</title>');
    expect(svg).toContain('<title>East</title>');
  });

  it('draws a map of whole cells exactly as before (the shape of every existing picture)', () => {
    const svg = draw(whole);
    expect(tilePoints(svg, 'r1')).toBe('51.7,40 68.3,40 80,51.7 80,68.3 68.3,80 51.7,80 40,68.3 40,51.7');
    expect(tilePoints(svg, 'r2')).toBe('151.7,40 168.3,40 180,51.7 180,68.3 168.3,80 151.7,80 140,68.3 140,51.7');
  });

  it('counts a room between cells as in the way of a link, within half a cell of the line', () => {
    const links = [link('l1', 'r1', 'E', 'r4'), link('l2', 'r4', 'W', 'r1')];
    const rooms = (mid: number) => [room('r1', 'A', { coords: at(0, 0) }), room('r4', 'B', { coords: at(4, 0) }), room('mid', 'Mid', { coords: at(mid, 0) })];
    expect(draw(mapWith(rooms(1.6), links))).toContain('data-tangled="twist"');
    expect(draw(mapWith(rooms(0.5), links))).not.toContain('data-tangled');
  });

  it('leaves out the room past an exit when a room between cells sits on its cell, and draws it when none does', () => {
    const far: BeyondRoom = { id: 'far', title: 'Mossy Path', areaName: 'Deep Forest' };
    const withBeyond = (blockerY: number): string => {
      const rooms = [room('r1', 'Gate', { coords: at(0, 0) }), room('b', 'Blocker', { coords: at(0.25, blockerY) })];
      const links = [link('out', 'r1', 'N', 'far', { offPage: true })];
      return draw(mapWith(rooms, links), { beyond: [far] });
    };
    expect(withBeyond(-1.25)).not.toContain('data-beyond="far"'); // inside the window of the cell one step north (-1)
    expect(withBeyond(-1.75)).toContain('data-beyond="far"'); // half a cell further: a different place
  });
});

describe('classifyLink with places', () => {
  const places = (...points: [number, number][]): Places => {
    const p = new Places();
    for (const [x, y] of points) p.add(x, y);
    return p;
  };

  it('reads a set of whole-cell keys exactly as it always did', () => {
    expect(classifyLink('E', at(0, 0), at(4, 0), new Set(['2,0']))).toBe('twist');
    expect(classifyLink('E', at(0, 0), at(4, 0), new Set(['0,0', '4,0']))).toBe('clean');
  });

  it('agrees with the set for whole cells', () => {
    expect(classifyLink('E', at(0, 0), at(4, 0), places([2, 0]))).toBe('twist');
    expect(classifyLink('E', at(0, 0), at(4, 0), places([0, 0], [4, 0]))).toBe('clean');
  });

  it('blocks on a room within half a cell, the lower edge excluded and the upper edge included, like the cell a point rounds to', () => {
    expect(classifyLink('E', at(0, 0), at(4, 0), places([1.5, 0]))).toBe('twist'); // upper edge of the cell at 1
    expect(classifyLink('E', at(0, 0), at(4, 0), places([0.5, 0]))).toBe('clean'); // lower edge of the cell at 1
    expect(classifyLink('E', at(0, 0), at(4, 0), places([2, 0.4]))).toBe('twist');
    expect(classifyLink('E', at(0, 0), at(4, 0), places([2, 0.6]))).toBe('clean');
  });
});
