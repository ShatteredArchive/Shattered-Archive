import { createDestinationStore } from './destination';
import { namedRouteDestination } from './namedRouteFollow';

const route = { id: 'x', name: 'Loop', rooms: ['a', 'b', 'c', 'd', 'a'], waypoints: ['c', 'a'], areaIds: ['z'] };

describe('a named route as a destination', () => {
  it('passes every room when the steps are exact', () => {
    expect(namedRouteDestination(route, 'exact')).toEqual({ roomIds: ['a'], via: route.rooms, exact: true, areaIds: ['z'], label: 'Loop', source: 'named' });
  });

  it('passes the start, the marked rooms in route order and the end otherwise', () => {
    expect(namedRouteDestination(route, 'waypoints').via).toEqual(['a', 'c', 'a']);
    expect(namedRouteDestination({ ...route, rooms: ['a', 'b', 'c'], waypoints: ['a'] }, 'waypoints').via).toEqual(['a', 'c']);
  });

  it('is kept whole by the destination store, and a change of mode is a new destination', () => {
    const store = createDestinationStore();
    let changes = 0;
    store.subscribe(() => (changes += 1));
    expect(store.set(namedRouteDestination(route, 'exact'))).toBe(true);
    expect(store.get()).toEqual(namedRouteDestination(route, 'exact'));
    store.set(namedRouteDestination(route, 'exact'));
    store.set(namedRouteDestination(route, 'waypoints'));
    expect(changes).toBe(2);
    store.set({ roomIds: ['a'], label: 'x', source: 'named', via: [], areaIds: ['z'] });
    expect(store.get()).not.toHaveProperty('via');
    store.set({ roomIds: ['b'], label: 'x', source: 'named', via: ['b'] });
    expect(store.get()).toMatchObject({ via: ['b'], areaIds: [], exact: false });
  });
});
