import { buildIndex, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { placeIn, placeOf } from './goto';

const clone = (): MapFile => JSON.parse(JSON.stringify(candidatesMap())) as MapFile;

describe('the place of a room named by id', () => {
  it('is its subzone and its floor', () => {
    expect(placeOf(candidatesMap(), 'r-quay')).toEqual({ focus: { level: 'subzone', id: 's-quay' }, floor: 1, title: 'The Quay' });
    expect(placeOf(candidatesMap(), 'r-gate')).toEqual({ focus: { level: 'subzone', id: 's-fields' }, floor: 0, title: 'The Gate' });
    expect(placeOf(candidatesMap(), 'r-cellar')?.focus).toEqual({ level: 'subzone', id: 's-cellar' });
  });

  it('is floor 0 for a room whose coordinates have no z, and no floor for a room with no position', () => {
    const map = clone();
    const rooms = map.continents[0].areas[0].subzones[0].rooms;
    rooms[1].coords = { x: 4, y: 4 } as never;
    delete rooms[2].coords;
    expect(placeOf(map, 'r-barn')?.floor).toBe(0);
    expect(placeOf(map, 'r-well')).toEqual({ focus: { level: 'subzone', id: 's-fields' }, floor: null, title: 'The Well' });
  });

  it('is nothing for an id that is not in the map', () => {
    expect(placeOf(candidatesMap(), 'r-gone')).toBeNull();
    expect(placeOf(candidatesMap(), '')).toBeNull();
  });

  it('is nothing for an alias, which is a name for another room and not a room', () => {
    expect(placeOf(candidatesMap(), 'r-old')).toBeNull();
  });

  it('reads an index that was built already, so a list of links builds it once', () => {
    const index = buildIndex(candidatesMap());
    expect(placeIn(index, 'r-quay')?.title).toBe('The Quay');
    expect(placeIn(index, 'r-old')).toBeNull();
    expect(placeIn(index, 'r-gone')).toBeNull();
  });
});
