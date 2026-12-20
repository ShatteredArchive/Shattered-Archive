import type { LoadedArea } from '../api';
import type { MatchArea } from '../search';
import { areaDestination, continentDestination, matchDestination, roomDestination, subzoneDestination } from './destinations';
import { MAX_DESTINATION_ROOMS } from './destination';

const area = (rooms: string[][]): LoadedArea =>
  ({
    id: 'a1',
    name: 'The Old Town',
    continentId: 'c1',
    versionId: 'v1',
    credits: [],
    map: {
      version: 1,
      links: [],
      continents: [
        {
          id: 'c1',
          name: 'Mainland',
          areas: [
            {
              id: 'a1',
              name: 'The Old Town',
              placement: null,
              subzones: rooms.map((ids, i) => ({
                id: `s${i}`,
                name: `S${i}`,
                kind: 'consistent',
                rooms: ids.map((id) => ({ id, title: id, exits: {}, sources: [{ kind: 'walked' }] })),
              })),
            },
          ],
        },
      ],
    },
  }) as unknown as LoadedArea;

const matches: MatchArea = {
  id: 'a1',
  name: 'The Old Town',
  rooms: [
    { roomId: 'r1', label: 'The Inn' },
    { roomId: 'r9', label: 'The Inn Yard' },
  ],
};

describe('roomDestination', () => {
  it('is the one room, in the area shown, from the map', () => {
    expect(roomDestination({ id: 'r1', title: 'The Inn' }, 'a1')).toEqual({
      roomIds: ['r1'],
      areaId: 'a1',
      label: 'The Inn',
      source: 'map',
    });
  });
});

describe('matchDestination', () => {
  it('is the one match chosen, taken from the matches held, with its own label', () => {
    expect(matchDestination(matches, 'r9')).toEqual({
      roomIds: ['r9'],
      areaId: 'a1',
      label: 'The Inn Yard',
      source: 'search',
    });
  });

  it('is every match held for the area, under the area’s name, when no room is named', () => {
    expect(matchDestination(matches, '')).toEqual({
      roomIds: ['r1', 'r9'],
      areaId: 'a1',
      label: 'The Old Town',
      source: 'search',
    });
  });

  it('takes a room that is not among the matches for the whole area, never for a room it does not hold', () => {
    expect(matchDestination(matches, 'zz').roomIds).toEqual(['r1', 'r9']);
  });
});

describe('areaDestination', () => {
  it('holds every room of the area, in every subzone, from the area', () => {
    expect(areaDestination(area([['r1', 'r2'], ['r3']]))).toEqual({
      roomIds: ['r1', 'r2', 'r3'],
      areaId: 'a1',
      label: 'The Old Town',
      source: 'area',
    });
  });

  it('is nothing for an area with no room', () => {
    expect(areaDestination(area([[]]))).toBeNull();
  });

  it('stops at the most rooms a destination may hold', () => {
    const many = Array.from({ length: MAX_DESTINATION_ROOMS + 25 }, (_, i) => `r${i}`);
    expect(areaDestination(area([many]))?.roomIds).toHaveLength(MAX_DESTINATION_ROOMS);
  });
});

describe('continentDestination', () => {
  it('names the continent and no room, however many it has', () => {
    expect(continentDestination({ id: 'c1', name: 'Mainland' })).toEqual({ roomIds: [], continentId: 'c1', label: 'Mainland', source: 'area' });
  });
});

describe('subzoneDestination', () => {
  const hill = area([['r1', 'r2'], ['r3'], []]);

  it('holds the rooms of that part only, labelled with the area it is in', () => {
    expect(subzoneDestination(hill, 's1')).toEqual({ roomIds: ['r3'], areaId: 'a1', label: 'S1 (The Old Town)', source: 'area' });
  });

  it('is nothing for a part the area does not have, or one with no room', () => {
    expect(subzoneDestination(hill, 's9')).toBeNull();
    expect(subzoneDestination(hill, 's2')).toBeNull();
  });
});
