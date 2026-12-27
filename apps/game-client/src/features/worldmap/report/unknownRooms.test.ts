import type { Location } from '../session';
import type { ObservedRoom } from '../position/positionService';
import type { UnknownRoom } from './mapFindings';
import { watchUnknownRooms } from './unknownRooms';

type Listener = (location: Location, scope: undefined, observed?: ObservedRoom) => void;

function setup() {
  let listener: Listener = () => undefined;
  const released = jest.fn();
  const rooms: UnknownRoom[] = [];
  const stop = watchUnknownRooms(
    { onPlaced: (l) => ((listener = l as Listener), released) },
    { room: async (room) => void rooms.push(room) },
  );
  const located = (roomId: string, sure: boolean): Location =>
    ({ status: 'located', roomIds: [roomId], rooms: [{ id: roomId, confidence: 1 }], z: 0, exact: true, sure, area: {} }) as unknown as Location;
  const place = (location: Location, observed?: ObservedRoom): void => listener(location, undefined, observed);
  return { place, located, rooms, stop, released };
}

const arrival = (title: string, move: ObservedRoom['move'], exits: string[] = ['west']): ObservedRoom => ({ title, exits, move });

describe('the step off the map', () => {
  it('reports the room entered from a room the map placed surely', () => {
    const { place, located, rooms } = setup();
    place(located('az1', true), arrival('Low Mountain Paths', null));
    place({ status: 'unmapped' }, arrival('Beneath the Tempest', 'E', ['west', 'north']));
    expect(rooms).toEqual([
      { anchor: { roomId: 'az1', title: 'Low Mountain Paths' }, move: 'E', title: 'Beneath the Tempest', exits: ['west', 'north'] },
    ]);
  });

  it('reports only that one step: the rooms beyond have no sure anchor (E4)', () => {
    const { place, located, rooms } = setup();
    place(located('az1', true), arrival('A', null));
    place({ status: 'unmapped' }, arrival('B', 'E'));
    place({ status: 'unmapped' }, arrival('C', 'E'));
    expect(rooms).toHaveLength(1);
  });

  it.each([
    ['an unsure position', false],
  ])('does not report from %s (E4)', (_why, sure) => {
    const { place, located, rooms } = setup();
    place(located('az1', sure), arrival('A', null));
    place({ status: 'unmapped' }, arrival('B', 'E'));
    expect(rooms).toEqual([]);
  });

  it('does not report when no move led into the room, or the answer was not "unmapped"', () => {
    const { place, located, rooms } = setup();
    place(located('az1', true), arrival('A', null));
    place({ status: 'unmapped' }, arrival('B', null)); // looked at the room, did not walk
    place(located('az1', true), arrival('A', null));
    place({ status: 'ambiguous', areas: [] }, arrival('B', 'E'));
    place(located('az1', true), arrival('A', null));
    place({ status: 'unavailable', reason: 'offline', message: 'x' }, arrival('B', 'E'));
    expect(rooms).toEqual([]);
  });

  it('does not report an answer that carries no arrival ("I am here"), and an anchor placed that way is no anchor', () => {
    const { place, located, rooms } = setup();
    place(located('az1', true)); // setHere: nothing was observed
    place({ status: 'unmapped' }, arrival('B', 'E'));
    expect(rooms).toEqual([]);
    place(located('az1', true), arrival('A', null));
    place({ status: 'unmapped' }); // no observation
    expect(rooms).toEqual([]);
  });

  it('hands back the release of the position service', () => {
    const { stop, released } = setup();
    expect(stop).toBe(released);
  });
});
