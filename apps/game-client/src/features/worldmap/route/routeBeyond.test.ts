// The route's own path past the edge of the area on screen: it follows the route, stops where the route comes back, and never names a room fog hides.
import type { BeyondRoom, RouteStep } from '@shatteredarchive/shattered-maps-core';
import type { RouteSummary } from './routeService';
import { ROUTE_BEYOND_DEPTH, withRouteBeyond } from './routeBeyond';

const step = (from: string, to: string, dir: RouteStep['dir']): RouteStep => ({
  from,
  to,
  dir,
  command: String(dir).toLowerCase(),
  door: null,
  floorChange: null,
  shortcut: null,
});
/** A route a0 > a1 (in the area) > b1 > b2 > b3 (past its edge), with titles for the rooms past the edge. */
const route = (over: Partial<RouteSummary> = {}): RouteSummary => ({
  start: 'a0',
  goal: 'b3',
  rooms: ['a0', 'a1', 'b1', 'b2', 'b3'],
  titles: { b1: 'Gate Road', b2: 'Mill Lane', a1: 'Inside' },
  areaNames: {},
  steps: [step('a0', 'a1', 'E'), step('a1', 'b1', 'N'), step('b1', 'b2', 'N'), step('b2', 'b3', 'E')],
  cost: 4,
  expanded: 4,
  areaIds: ['a', 'b'],
  skips: { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 },
  ...over,
});
const drawn = new Set(['a0', 'a1']);
const listed: BeyondRoom[] = [
  { id: 'b1', title: 'Gate Road', areaName: 'Next Zone', next: [{ dir: 'S', title: 'Site chain' }] },
  { id: 'z9', title: 'Elsewhere', areaName: 'Other Zone', next: [{ dir: 'W', title: 'Other chain' }] },
];

describe('withRouteBeyond', () => {
  it('marks the room the route lands in and gives it the route’s own chain, with the names it knows', () => {
    const out = withRouteBeyond(listed, route(), 0, drawn, null);
    expect(out[0]).toEqual({
      id: 'b1',
      title: 'Gate Road',
      areaName: 'Next Zone',
      route: true,
      next: [
        { dir: 'N', title: 'Mill Lane', route: true },
        { dir: 'E', title: '', route: true }, // the goal has no title of its own: the destination's label names it
      ],
    });
    expect(out[1]).toBe(listed[1]); // a room off the route keeps the site's chain
    expect(listed[0].next).toEqual([{ dir: 'S', title: 'Site chain' }]); // nothing is changed in place
  });

  it('keeps the site’s rooms untouched when there is no route, no rooms past the edge, or the route never leaves the area', () => {
    expect(withRouteBeyond(listed, null, 0, drawn, null)).toBe(listed);
    expect(withRouteBeyond([], route(), 0, drawn, null)).toEqual([]);
    const inside = route({ rooms: ['a0', 'a1'], steps: [step('a0', 'a1', 'E')] });
    expect(withRouteBeyond(listed, inside, 0, drawn, null)).toBe(listed);
  });

  it('draws nothing for a route that has already left the edge behind it, and for a landing room the site did not list', () => {
    expect(withRouteBeyond(listed, route(), 2, drawn, null)).toBe(listed); // the player is past the edge already
    const unlisted = [{ id: 'q1', title: 'Q', areaName: 'Q' }];
    expect(withRouteBeyond(unlisted, route(), 0, drawn, null)).toBe(unlisted);
  });

  it('stops where the route comes back into the area on screen, and at a shortcut', () => {
    const back = route({
      rooms: ['a0', 'a1', 'b1', 'b2', 'a0'],
      steps: [step('a0', 'a1', 'E'), step('a1', 'b1', 'N'), step('b1', 'b2', 'N'), step('b2', 'a0', 'W')],
    });
    expect(withRouteBeyond(listed, back, 0, drawn, null)[0].next).toEqual([
      { dir: 'N', title: 'Mill Lane', route: true },
    ]);
    const jump = route({
      steps: [step('a0', 'a1', 'E'), step('a1', 'b1', 'N'), step('b1', 'b2', null), step('b2', 'b3', 'E')],
    });
    expect(withRouteBeyond(listed, jump, 0, drawn, null)[0].next).toEqual([]);
  });

  it('never names a room fog of war hides, but keeps its direction (C2)', () => {
    const out = withRouteBeyond(listed, route(), 0, drawn, new Set(['b3']));
    expect(out[0].next).toEqual([
      { dir: 'N', title: '', route: true },
      { dir: 'E', title: '', route: true },
    ]);
    expect(JSON.stringify(out)).not.toContain('Mill Lane');
    const seen = withRouteBeyond(listed, route(), 0, drawn, new Set(['b2']));
    expect(seen[0].next?.[0]).toEqual({ dir: 'N', title: 'Mill Lane', route: true });
  });

  it('draws no more rooms than the renderer can', () => {
    const names = Array.from({ length: 10 }, (_, i) => `c${i}`);
    const rooms = ['a0', 'a1', 'b1', ...names];
    const long = route({
      rooms,
      steps: rooms.slice(0, -1).map((id, i) => step(id, rooms[i + 1], i === 0 ? 'E' : 'N')),
      titles: {},
    });
    expect(withRouteBeyond(listed, long, 0, drawn, null)[0].next).toHaveLength(ROUTE_BEYOND_DEPTH);
  });
});
