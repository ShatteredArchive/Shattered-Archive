import { buildIndex, sliceMap } from '../hierarchy.js';
import { cloneJson, type MapFile } from '../schema.js';
import { room, sampleMap } from '../testing/fixtures.js';
import { publishAudited } from './audited.js';
import { splitSubzones, type SubzoneSplit } from './splitSubzones.js';

const vaults: SubzoneSplit = { areaId: 'town', id: 'town-vaults', name: 'The Vaults', roomIds: ['r3', 'r5'] };

const parts = (map: MapFile, areaId = 'town') =>
  map.continents[0].areas.find((a) => a.id === areaId)!.subzones.map((s) => [s.id, s.name, s.kind, s.rooms.map((r) => r.id)]);

function done(map: MapFile, entries: readonly SubzoneSplit[]) {
  const result = splitSubzones(map, entries);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function refused(map: MapFile, entries: readonly unknown[]): string {
  const result = splitSubzones(map, entries as readonly SubzoneSplit[]);
  if (result.ok) throw new Error('expected a refusal');
  expect(result).not.toHaveProperty('map');
  return result.reason;
}

// rooms may only leave the rest of an area, which the published map calls Main
const mapWithMain = (): MapFile => {
  const map = sampleMap();
  map.continents[0].areas[0].subzones[0].name = 'Main';
  map.continents[0].areas[1].subzones[0].name = 'Main';
  return map;
};

describe('splitSubzones', () => {
  it('moves the listed rooms into a subzone of their own, of the kind they came from, and says what it did', () => {
    const result = done(mapWithMain(), [vaults]);
    expect(parts(result.map)).toEqual([
      ['town-main', 'Main', 'consistent', ['r1', 'r2', 'r4']],
      ['town-vaults', 'The Vaults', 'consistent', ['r3', 'r5']],
    ]);
    expect(result.report.subzones).toEqual([{ areaId: 'town', id: 'town-vaults', name: 'The Vaults', rooms: 2, moved: 2, created: true }]);
  });

  it('leaves every room, link and position as it was, so the area picture is the same', () => {
    const before = mapWithMain();
    const input = cloneJson(before);
    const after = done(before, [vaults]).map;
    expect(before).toEqual(input);
    expect(after.links).toEqual(before.links);
    const picture = (map: MapFile) => {
      const slice = sliceMap(map, 'area', 'town')!;
      const byId = <T extends { id: string }>(list: readonly T[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
      return { ...slice, rooms: byId(slice.rooms), links: byId(slice.links) };
    };
    expect(picture(after)).toEqual(picture(before));
    expect([...buildIndex(after).rooms.keys()].sort()).toEqual([...buildIndex(before).rooms.keys()].sort());
  });

  it('is published with the new name in the manifest', () => {
    const published = publishAudited(done(mapWithMain(), [vaults]).map, { publishedAt: '2026-11-08' });
    expect(published.errors).toEqual([]);
    expect(published.manifest!.areas[0].subzones).toEqual([{ id: 'town-vaults', name: 'The Vaults', rooms: 2 }]);
  });

  it('changes nothing when the same list is applied again', () => {
    const once = done(mapWithMain(), [vaults]).map;
    const again = done(once, [vaults]);
    expect(again.map).toEqual(once);
    expect(again.report.subzones[0]).toMatchObject({ moved: 0, created: false, rooms: 2 });
  });

  it('adds rooms to a subzone an earlier run made', () => {
    const once = done(mapWithMain(), [vaults]).map;
    const more = done(once, [{ ...vaults, roomIds: ['r3', 'r5', 'r4'] }]);
    expect(parts(more.map)[1]).toEqual(['town-vaults', 'The Vaults', 'consistent', ['r3', 'r5', 'r4']]);
    expect(more.report.subzones[0]).toMatchObject({ moved: 1, created: false, rooms: 3 });
  });

  it('removes a subzone the split empties, and no other empty one', () => {
    const map = mapWithMain();
    map.continents[0].areas[1].subzones.push({ id: 'forest-empty', name: 'Not Walked', kind: 'consistent', rooms: [] });
    const result = done(map, [{ areaId: 'forest', id: 'forest-glade', name: 'The Glade', roomIds: ['r6'] }]);
    expect(parts(result.map, 'forest')).toEqual([
      ['forest-empty', 'Not Walked', 'consistent', []],
      ['forest-glade', 'The Glade', 'consistent', ['r6']],
    ]);
  });

  it('keeps the kind of a maze the rooms came from', () => {
    const map = mapWithMain();
    map.continents[0].areas[0].subzones[0].kind = 'maze';
    expect(parts(done(map, [vaults]).map)[1][2]).toBe('maze');
  });

  it.each([
    ['an area that is not there', { ...vaults, areaId: 'nowhere' }, /entry 1: the area "nowhere" is not on the map/],
    ['a room of another area', { ...vaults, roomIds: ['r6'] }, /the room "r6" is not in the area "town"/],
    ['an id that is not an id', { ...vaults, id: 'Bad Id' }, /"Bad Id" is not an id/],
    ['the name Main', { ...vaults, name: 'main' }, /needs a name of its own/],
    ['an empty name', { ...vaults, name: '  ' }, /needs a name of its own/],
    ['an id another area uses', { ...vaults, id: 'forest-main' }, /the id "forest-main" is already used/],
    ['the id of the subzone the rooms are in, under another name', { ...vaults, id: 'town-main' }, /the id "town-main" is already used/],
    ['no rooms', { ...vaults, roomIds: [] }, /names no room/],
    ['a missing field', { areaId: 'town', id: 'x', name: 'X' }, /needs areaId, id, name and a list of roomIds/],
    ['a room id that is not text', { ...vaults, roomIds: [3] }, /needs areaId, id, name and a list of roomIds/],
    ['something that is not an entry', null, /needs areaId, id, name and a list of roomIds/],
    ['a name too long for a map', { ...vaults, name: 'x'.repeat(5000) }, /the result is not a valid map/],
  ])('refuses %s and returns no map', (_name, entry, message) => {
    expect(refused(mapWithMain(), [entry])).toMatch(message);
  });

  it('refuses a room listed twice, in one entry or in two', () => {
    expect(refused(mapWithMain(), [{ ...vaults, roomIds: ['r3', 'r3'] }])).toMatch(/the room "r3" is listed twice/);
    expect(refused(mapWithMain(), [vaults, { ...vaults, id: 'town-well', name: 'The Well', roomIds: ['r3'] }])).toMatch(
      /entry 2: the room "r3" is listed twice/,
    );
  });

  it('refuses a subzone listed twice, and a name the area already has', () => {
    expect(refused(mapWithMain(), [vaults, { ...vaults, roomIds: ['r4'] }])).toMatch(/entry 2: the subzone "town-vaults" is listed twice/);
    expect(refused(mapWithMain(), [vaults, { ...vaults, id: 'town-other', roomIds: ['r4'] }])).toMatch(/already has a subzone named "The Vaults"/);
  });

  it('refuses a room that already belongs to another named subzone', () => {
    const once = done(mapWithMain(), [vaults]).map;
    expect(refused(once, [{ ...vaults, id: 'town-well', name: 'The Well', roomIds: ['r3'] }])).toMatch(
      /the room "r3" is already in the subzone "The Vaults"/,
    );
  });

  it('refuses a merged-away room', () => {
    const map = mapWithMain();
    map.continents[0].areas[0].subzones[0].rooms.push(room('old', 'Old Well', { aliasOf: 'r3' }));
    expect(refused(map, [{ ...vaults, roomIds: ['old'] }])).toMatch(/the room "old" was merged away/);
  });

  it('refuses rooms of different kinds in one subzone, which would change what the route avoids', () => {
    const map = mapWithMain();
    const [main] = map.continents[0].areas[0].subzones;
    map.continents[0].areas[0].subzones.push({ id: 'town-main-maze', name: 'Main', kind: 'maze', rooms: [main.rooms.pop()!] });
    expect(refused(map, [vaults])).toMatch(/rooms of different kinds \(consistent and maze\)/);
    const once = done(map, [{ ...vaults, roomIds: ['r3'] }]).map;
    expect(refused(once, [{ ...vaults, roomIds: ['r5'] }])).toMatch(/rooms of different kinds/);
  });

  it('writes nothing at all when a later entry is wrong', () => {
    const map = mapWithMain();
    const input = cloneJson(map);
    expect(refused(map, [vaults, { areaId: 'town', id: 'town-x', name: 'X', roomIds: ['ghost'] }])).toMatch(/entry 2/);
    expect(map).toEqual(input);
  });
});
