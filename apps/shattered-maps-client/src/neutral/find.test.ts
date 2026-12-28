import type { MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap, nroom } from '../testing/neutralFixtures';
import { MAX_PLACE_HITS, MAX_QUERY, MAX_ROOM_HITS, buildFindIndex, search } from './find';

const find = (map: MapFile, text: string) => search(buildFindIndex(map), text);
const ids = (result: ReturnType<typeof find>): string[] => result.groups.flatMap((g) => g.areas.flatMap((a) => a.rooms.map((r) => r.id)));

/** An invented map: `areas` areas of `rooms` rooms each, in two continents. Titles are "Room n". */
function crowd(areas: number, rooms: number): MapFile {
  const map: MapFile = { version: 1, continents: [{ id: 'c-b', name: 'Beta Lands', areas: [] }, { id: 'c-a', name: 'Alpha Lands', areas: [] }], links: [] };
  let n = 0;
  for (let a = 0; a < areas; a += 1) {
    const list = [] as ReturnType<typeof nroom>[];
    for (let i = 0; i < rooms; i += 1) {
      list.push(nroom(`r-${n}`, `Room ${n}`, i % 50, Math.floor(i / 50)));
      n += 1;
    }
    map.continents[a % 2].areas.push({ id: `a-${a}`, name: `Zone ${String(a).padStart(2, '0')}`, placement: null, subzones: [{ id: `s-${a}`, name: 'Main', kind: 'consistent', rooms: list }] });
  }
  return map;
}

describe('searching the loaded map', () => {
  it('searches nothing for nothing, or for spaces, and asks for more than one letter', () => {
    expect(find(candidatesMap(), '').status).toBe('idle');
    expect(find(candidatesMap(), '   ').status).toBe('idle');
    const one = find(candidatesMap(), ' g ');
    expect(one).toMatchObject({ status: 'short', query: 'g', total: 0, groups: [], places: [] });
    expect(one.matchIds.size).toBe(0);
    expect(find(candidatesMap(), 'ga').status).toBe('ready');
  });

  it('finds a room by part of its title, ignoring case, and groups it under its continent and area with the counts', () => {
    const result = find(candidatesMap(), 'THE g');
    expect(result.status).toBe('ready');
    expect(result.total).toBe(1);
    expect(result.groups).toEqual([
      { continentId: 'c-green', continentName: 'Greenmarch', areas: [{ areaId: 'a-farm', areaName: 'North Farm', count: 1, rooms: [{ id: 'r-gate', title: 'The Gate' }], open: { roomId: 'r-gate', subzoneId: 's-fields', floor: 0 } }] },
    ]);
    expect([...result.matchIds]).toEqual(['r-gate']);
  });

  it('leaves aliases out: an alias is a name for another room, not a room', () => {
    const result = find(candidatesMap(), 'old gate');
    expect(result.total).toBe(0);
    expect(result.status).toBe('ready');
    expect(ids(find(candidatesMap(), 'gate'))).toEqual(['r-gate']);
  });

  it('treats what was typed as text: pattern characters are literal', () => {
    const map = candidatesMap();
    map.continents[0].areas[0].subzones[0].rooms.push(nroom('r-odd', 'Gate (old) [north]* a.b \\ end', 9, 9));
    for (const text of ['(old)', '[north]*', 'a.b', '\\ e', '.*', '^', '$', '?']) {
      const expected = text === '^' || text === '$' || text === '?' || text === '.*' ? [] : ['r-odd'];
      expect(ids(find(map, text))).toEqual(expected);
    }
    expect(ids(find(map, 'a.c'))).toEqual([]); // "." is not "any character"
  });

  it('ignores accents on either side', () => {
    const map = candidatesMap();
    map.continents[0].areas[0].subzones[0].rooms.push(nroom('r-cafe', 'Le Café du Port', 8, 8));
    expect(ids(find(map, 'cafe'))).toEqual(['r-cafe']);
    expect(ids(find(map, 'CAFÉ'))).toEqual(['r-cafe']);
    map.continents[0].areas[0].subzones[0].rooms[0].title = 'Naïve Gate';
    expect(ids(find(map, 'naive'))).toEqual(['r-gate']);
  });

  it('cuts text over 100 characters to 100, and says so', () => {
    const typed = `the ${'x'.repeat(200)}`;
    const result = find(candidatesMap(), typed);
    expect(result.clipped).toBe(true);
    expect(result.query).toHaveLength(MAX_QUERY);
    expect(find(candidatesMap(), 'the g').clipped).toBe(false);
    expect(find(candidatesMap(), `${'a'.repeat(99)} `).clipped).toBe(false);
  });

  it('says nothing matched without failing', () => {
    const result = find(candidatesMap(), 'zzzz');
    expect(result).toMatchObject({ status: 'ready', total: 0, shown: 0, groups: [], places: [], morePlaces: 0 });
  });

  it('lists continents and areas matched by their own name first, continents before areas, with their room counts', () => {
    const result = find(candidatesMap(), 'ar');
    expect(result.places).toEqual([
      { kind: 'continent', id: 'c-green', name: 'Greenmarch', where: '', rooms: 5 },
      { kind: 'area', id: 'a-harbor', name: 'Harbor', where: 'Greenmarch', rooms: 1 }, // by name: "Harbor" comes before "North Farm"
      { kind: 'area', id: 'a-farm', name: 'North Farm', where: 'Greenmarch', rooms: 4 },
    ]);
    expect(ids(result)).toEqual(['r-barn', 'r-cellar']); // The Barn and The Cellar match by their own titles too
  });

  it('lists at most 20 places and counts the rest', () => {
    const result = find(crowd(30, 1), 'zone');
    expect(result.places).toHaveLength(MAX_PLACE_HITS);
    expect(result.morePlaces).toBe(10);
    expect(result.places.every((p) => p.kind === 'area')).toBe(true);
    expect(result.places.map((p) => p.name)).toEqual([...result.places.map((p) => p.name)].sort());
  });

  it('orders continents, areas and rooms by name, and counts the matches of each area', () => {
    const result = find(crowd(4, 3), 'room');
    expect(result.groups.map((g) => g.continentName)).toEqual(['Alpha Lands', 'Beta Lands']);
    expect(result.groups.map((g) => g.areas.map((a) => [a.areaName, a.count]))).toEqual([
      [['Zone 01', 3], ['Zone 03', 3]],
      [['Zone 00', 3], ['Zone 02', 3]],
    ]);
    expect(result.groups[0].areas[0].rooms.map((r) => r.title)).toEqual(['Room 3', 'Room 4', 'Room 5']);
    expect(result.total).toBe(12);
    expect(result.shown).toBe(12);
  });

  it('opens an area where most of its matches are: the subzone and floor with the most, the lowest floor of equals', () => {
    const map = candidatesMap();
    const fields = map.continents[0].areas[0].subzones[0].rooms;
    fields.push(nroom('r-hall-a', 'Hall A', 5, 5, { coords: { x: 5, y: 5, z: 2 } }), nroom('r-hall-b', 'Hall B', 6, 5, { coords: { x: 6, y: 5, z: 2 } }), nroom('r-hall-c', 'Hall C', 7, 5, { coords: { x: 7, y: 5, z: 0 } }));
    map.continents[0].areas[0].subzones[1].rooms.push(nroom('r-hall-d', 'Hall D', 0, 0, { coords: { x: 0, y: 0, z: 1 } }), nroom('r-hall-e', 'Hall E', 1, 0, { coords: { x: 1, y: 0, z: 1 } }));
    // Fields holds two on floor 2 and one on floor 0, the Cellar two on floor 1: a tie of two, so the lower floor (the Cellar's) wins
    expect(find(map, 'hall').groups[0].areas[0].open).toMatchObject({ subzoneId: 's-cellar', floor: 1 });
    fields.push(nroom('r-hall-f', 'Hall F', 8, 5, { coords: { x: 8, y: 5, z: 2 } }));
    const open = find(map, 'hall').groups[0].areas[0].open;
    expect(open).toMatchObject({ subzoneId: 's-fields', floor: 2 }); // three on floor 2 of Fields now: the most wins
    expect(['r-hall-a', 'r-hall-b', 'r-hall-f']).toContain(open.roomId);
  });

  it('opens a room with no position on no floor', () => {
    const map = candidatesMap();
    delete map.continents[0].areas[0].subzones[0].rooms[1].coords;
    expect(find(map, 'barn').groups[0].areas[0].open).toEqual({ roomId: 'r-barn', subzoneId: 's-fields', floor: null });
  });

  it('cuts the listed rooms at 500 of 30,000 and still counts, rings and opens every area', () => {
    const map = crowd(30, 1000);
    const started = Date.now();
    const index = buildFindIndex(map);
    const result = search(index, 'room');
    expect(Date.now() - started).toBeLessThan(5000); // one pass, not a pass per keystroke of anything heavier
    expect(result.total).toBe(30000);
    expect(result.shown).toBe(MAX_ROOM_HITS);
    expect(result.matchIds.size).toBe(30000);
    const listed = result.groups.flatMap((g) => g.areas);
    expect(listed.reduce((n, a) => n + a.rooms.length, 0)).toBe(MAX_ROOM_HITS);
    expect(listed.reduce((n, a) => n + a.count, 0)).toBe(30000); // the true count of every area
    expect(listed[0].rooms).toHaveLength(500);
    expect(listed[1].rooms).toHaveLength(0); // the cap was spent; the area is still there with its count and where to open it
    expect(listed[1].count).toBe(1000);
    expect(listed[1].open.roomId).toMatch(/^r-/);
    expect(search(index, 'room 29999').total).toBe(1);
  });
});

describe('searching: the odd corners', () => {
  it('puts a room whose coordinates have no z on floor 0', () => {
    const map = candidatesMap();
    map.continents[0].areas[0].subzones[0].rooms[0].coords = { x: 0, y: 0 } as never;
    expect(find(map, 'gate').groups[0].areas[0].open.floor).toBe(0);
  });

  it('orders two areas of one name by id, so the list never changes between searches', () => {
    const map = candidatesMap();
    map.continents[0].areas.push({ id: 'a-farm-2', name: 'North Farm', placement: null, subzones: [{ id: 's-2', name: 'Barns', kind: 'consistent', rooms: [nroom('r-b2', 'Second Barn', 0, 0)] }] });
    expect(find(map, 'barn').groups[0].areas.map((a) => a.areaId)).toEqual(['a-farm', 'a-farm-2']);
    map.continents[0].areas.reverse();
    expect(find(map, 'barn').groups[0].areas.map((a) => a.areaId)).toEqual(['a-farm', 'a-farm-2']);
  });

  it('breaks a tie between a room with no position and one on floor 0 in favour of the one with no position, the same each time', () => {
    const map = candidatesMap();
    const fields = map.continents[0].areas[0].subzones[0].rooms;
    const unplaced = nroom('r-h1', 'Hall One', 0, 0);
    delete unplaced.coords;
    fields.splice(0, fields.length, unplaced, nroom('r-h2', 'Hall Two', 1, 0));
    const open = find(map, 'hall').groups[0].areas[0].open;
    expect(open).toEqual({ roomId: 'r-h1', subzoneId: 's-fields', floor: null });
    expect(find(map, 'hall').groups[0].areas[0].open).toEqual(open);
  });
});

describe('searching: stable order', () => {
  it('lists rooms of one title by id, whatever order the file has them in', () => {
    const map = candidatesMap();
    const fields = map.continents[0].areas[0].subzones[0].rooms;
    fields.splice(0, fields.length, nroom('r-2', 'Twin Hall', 0, 0), nroom('r-1', 'Twin Hall', 1, 0));
    expect(find(map, 'twin').groups[0].areas[0].rooms.map((r) => r.id)).toEqual(['r-1', 'r-2']);
  });

  it('breaks the floor tie the same way whichever of the two rooms comes first', () => {
    for (const reversed of [false, true]) {
      const map = candidatesMap();
      const fields = map.continents[0].areas[0].subzones[0].rooms;
      const unplaced = nroom('r-h1', 'Hall One', 0, 0);
      delete unplaced.coords;
      const rooms = [unplaced, nroom('r-h2', 'Hall Two', 1, 0)];
      fields.splice(0, fields.length, ...(reversed ? rooms.reverse() : rooms));
      expect(find(map, 'hall').groups[0].areas[0].open.floor).toBeNull();
    }
  });
});
