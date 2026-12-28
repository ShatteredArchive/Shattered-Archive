// The marks a picture names in data-marks: one id for every kind of mark the renderer draws, and only for marks that are on the drawn floor.
import { sliceMap } from './hierarchy.js';
import type { AreaLink, MapSlice } from './hierarchy.js';
import { MARK_IDS, marksOfSvg } from './marks.js';
import { renderSvg, type BeyondRoom, type RenderView } from './render.js';
import type { Link, MapFile, Room, Subzone } from './schema.js';
import { area, link, room, subzone } from './testing/fixtures.js';

const at = (x: number, y: number, z = 0) => ({ x, y, z });

function mapWith(rooms: Room[], links: Link[], kind: Subzone['kind'] = 'consistent', others: Room[] = []): MapFile {
  const exits = (r: Room): Room => ({ ...r, exits: Object.fromEntries(links.filter((l) => l.from === r.id).map((l) => [l.dir, l.id])) });
  const areas = [area('a', [subzone('s', rooms.map(exits), kind)])];
  if (others.length > 0) areas.push(area('b', [subzone('t', others.map(exits))]));
  return { version: 1, continents: [{ id: 'c', name: 'C', areas }], links };
}

const draw = (map: MapFile, view: Partial<RenderView> = {}): string =>
  renderSvg(sliceMap(map, 'area', 'a') as NonNullable<ReturnType<typeof sliceMap>>, { layout: 'grid', ...view });

/** The value written on the root, as the text a legend reads. */
const marks = (svg: string): string | null => /^<svg [^>]*\sdata-marks="([^"]*)"/.exec(svg)?.[1] ?? null;

const pair = (extra: Partial<Link> = {}, back: Partial<Link> | null = {}): MapFile =>
  mapWith(
    [room('r1', 'West', { coords: at(0, 0) }), room('r2', 'East', { coords: at(1, 0) })],
    [link('l1', 'r1', 'E', 'r2', { state: 'confirmed', ...extra }), ...(back === null ? [] : [link('l2', 'r2', 'W', 'r1', { state: 'confirmed', ...back })])],
  );

describe('data-marks: lines', () => {
  it('names a walked line, and a join with a way back has no one-way arrow', () => {
    expect(marks(draw(pair()))).toBe('walked');
  });

  it('names a candidate line and a conflict line by their own state', () => {
    expect(marks(draw(pair({ state: 'candidate' }, { state: 'candidate' })))).toBe('candidate');
    expect(marks(draw(pair({ state: 'conflict' }, { state: 'conflict' })))).toBe('conflict');
    expect(marks(draw(pair({ state: 'confirmed' }, { state: 'conflict' })))).toBe('walked,conflict');
  });

  it('names a one-way join by an arrow as well as by its line', () => {
    expect(marks(draw(pair({}, null)))).toBe('walked,oneway');
  });

  it('names the stub of an exit to another floor by the exit state', () => {
    const map = mapWith(
      [room('r1', 'Down', { coords: at(0, 0, 0) }), room('r2', 'Up', { coords: at(1, 0, 1) })],
      [link('l1', 'r1', 'E', 'r2', { state: 'confirmed' })],
    );
    expect(marks(draw(map, { z: 0 }))).toBe('walked');
  });
});

describe('data-marks: chips, stairs, doors and labels', () => {
  const gapMap = (extra: Partial<Link> = {}): MapFile => mapWith([room('r1', 'Hall', { coords: at(0, 0) })], [link('q', 'r1', 'N', null, extra)]);

  it('names a gap by its chip alone, not by the state colour of the chip', () => {
    expect(marks(draw(gapMap()))).toBe('gap');
    expect(marks(draw(gapMap({ state: 'conflict' })))).toBe('gap');
  });

  it('names an exit that leaves the area, and the faded room past the edge when one is given', () => {
    const map = mapWith(
      [room('r1', 'Gate', { coords: at(0, 0) })],
      [link('out', 'r1', 'N', 'far', { offPage: true })],
      'consistent',
      [room('far', 'Mossy Path', { coords: at(0, 0) })],
    );
    const far: BeyondRoom = { id: 'far', title: 'Mossy Path', areaName: 'Deep Forest' };
    expect(marks(draw(map))).toBe('offpage');
    expect(marks(draw(map, { beyond: [far] }))).toBe('offpage,beyond');
  });

  it('names a door and a locked door, on a gap stub and on a clean line alike', () => {
    expect(marks(draw(gapMap({ door: 'door' })))).toBe('gap,door');
    expect(marks(draw(gapMap({ door: 'locked' })))).toBe('gap,locked');
    expect(marks(draw(pair({ door: 'door' })))).toBe('walked,door');
  });

  it('names a door on an exit that is drawn as a chip', () => {
    const map = mapWith(
      [room('hall', 'Hall', { coords: at(0, 0) }), room('cell', 'Cell', { coords: at(0, 1) })],
      [link('ln', 'hall', 'N', 'cell', { door: 'locked' })],
    );
    expect(marks(draw(map))).toBe('locked,twist,maze');
  });

  it('names the stairs of a room', () => {
    const map = mapWith(
      [room('r1', 'Top', { coords: at(0, 0, 0) }), room('r2', 'Bottom', { coords: at(0, 0, -1) })],
      [link('d', 'r1', 'D', 'r2', { state: 'confirmed' })],
    );
    expect(marks(draw(map, { z: 0 }))).toBe('stairs');
  });

  it('names a twist and a teleport by their chips, and the rooms they leave as maze rooms', () => {
    const twist = mapWith(
      [room('hall', 'Hall', { coords: at(0, 0) }), room('cell', 'Cell', { coords: at(0, 1) })],
      [link('ln', 'hall', 'N', 'cell')],
    );
    const teleport = mapWith(
      [room('hall', 'Hall', { coords: at(0, 0) }), room('far', 'Far', { coords: at(0, 9) })],
      [link('le', 'hall', 'E', 'far')],
    );
    expect(marks(draw(twist))).toBe('twist,maze');
    expect(marks(draw(teleport))).toBe('teleport,maze');
  });

  it('names the labels of a maze, and its rooms', () => {
    const maze = mapWith(
      [room('r1', 'A', { coords: at(0, 0) }), room('r2', 'B', { coords: at(1, 0) })],
      [link('l1', 'r1', 'E', 'r2', { state: 'confirmed' }), link('l2', 'r2', 'W', 'r1', { state: 'confirmed' })],
      'maze',
    );
    expect(marks(draw(maze))).toBe('walked,pill,maze');
  });
});

describe('data-marks: the whole list and the empty cases', () => {
  /** One floor that holds every mark an area picture can: a maze area with a door, a locked door, stairs, both chips, a gap, an exit out and a one-way join. */
  const everything = (): { map: MapFile; view: Partial<RenderView> } => {
    const rooms = [
      room('a', 'A', { coords: at(0, 0) }),
      room('b', 'B', { coords: at(1, 0) }),
      room('c', 'C', { coords: at(2, 0) }),
      room('d', 'D', { coords: at(0, 1) }),
      room('e', 'E', { coords: at(1, 1) }),
      room('h', 'H', { coords: at(2, 1) }),
      room('i', 'I', { coords: at(1, 1, -1) }),
      room('k', 'K', { coords: at(8, 0) }),
      room('l', 'L', { coords: at(8, 1) }),
      room('m', 'M', { coords: at(8, 9) }),
    ];
    const links = [
      link('ab', 'a', 'E', 'b', { state: 'confirmed' }),
      link('ba', 'b', 'W', 'a', { state: 'confirmed' }),
      link('bc', 'b', 'E', 'c', { state: 'candidate' }), // no way back: a one-way arrow
      link('ch', 'c', 'S', 'h', { state: 'conflict' }),
      link('ad', 'a', 'S', 'd', { state: 'confirmed', door: 'door' }),
      link('da', 'd', 'N', 'a', { state: 'confirmed', door: 'door' }),
      link('de', 'd', 'E', 'e', { state: 'confirmed', door: 'locked' }),
      link('ed', 'e', 'W', 'd', { state: 'confirmed', door: 'locked' }),
      link('ei', 'e', 'D', 'i', { state: 'confirmed' }), // stairs
      link('eg', 'e', 'N', null), // a gap
      link('hx', 'h', 'E', 'x', { offPage: true }), // leaves the area
      link('kl', 'k', 'N', 'l'), // a twist
      link('km', 'k', 'E', 'm'), // a teleport
    ];
    const far: BeyondRoom = { id: 'x', title: 'Mossy Path', areaName: 'Deep Forest' };
    return { map: mapWith(rooms, links, 'maze', [room('x', 'Mossy Path', { coords: at(0, 0) })]), view: { z: 0, beyond: [far] } };
  };
  const continent = (areaLinks?: AreaLink[]): string => {
    const box = (id: string, x: number) => ({ id, name: id, placement: { x, y: 0, w: 4, h: 4 }, rooms: 3 });
    const slice: MapSlice = { level: 'continent', id: 'c', title: 'C', areas: [box('a', 0), box('b', 8)], rooms: [], links: [], unplaced: [], derivedCoords: false, ...(areaLinks ? { areaLinks } : {}) };
    return renderSvg(slice, { layout: 'grid' });
  };

  it('holds every id of the list across an area picture and a continent picture, and no id twice or outside it', () => {
    const { map, view } = everything();
    const found = marksOfSvg(draw(map, view));
    const onContinent = marksOfSvg(continent([{ from: 'a', to: 'b', dir: 'E', count: 1 }]));
    expect([...found].sort()).toEqual(MARK_IDS.filter((id) => id !== 'arealink').sort());
    expect([...onContinent]).toEqual(['arealink']);
    expect(new Set([...found, ...onContinent])).toEqual(new Set(MARK_IDS));
    expect(marks(draw(map, view))).toBe(MARK_IDS.filter((id) => id !== 'arealink').join(','));
  });

  it('writes an empty list for an area with nothing to explain, and for a continent with no lines between its areas', () => {
    expect(marks(draw(mapWith([room('r1', 'Lone', { coords: at(0, 0) })], [])))).toBe('');
    expect(marks(continent())).toBe('');
    expect(marks(continent([]))).toBe('');
  });

  it('counts only the drawn floor: a mark on another floor is not named', () => {
    const { map, view } = everything();
    // the floor below holds one room (a maze room, the whole area is one) and nothing else
    expect(marks(draw(map, { ...view, z: -1 }))).toBe('maze');
  });

  it('writes no attribute on a message picture, so a legend reads it as holding nothing', () => {
    const empty = mapWith([], []);
    const message = renderSvg(sliceMap(empty, 'area', 'a') as MapSlice, { layout: 'grid' });
    expect(message).toContain('Nothing mapped here yet');
    expect(marks(message)).toBeNull();
    expect(marksOfSvg(message).size).toBe(0);
  });
});
