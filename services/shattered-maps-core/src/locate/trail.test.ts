import type { Direction } from '../schema.js';
import {
  DEFAULT_RULES,
  EMPTY_LOCATOR_STATE,
  locate,
  type LocatorLookups,
  type LocatorMatch,
  type LocatorResult,
  type LocatorState,
  type LocatorView,
} from './locator.js';
import {
  lookAlikeShare,
  MAX_STEP_IDS,
  pinBack,
  pushStep,
  reanchor,
  TRAIL_MAX,
  trailDepth,
  type TrailFollow,
  type TrailStep,
} from './trail.js';

const rules = DEFAULT_RULES;
type Links = Record<string, string>;
const follows =
  (links: Links, trust = 1): TrailFollow =>
  (from, dir) =>
    links[`${from} ${dir}`] === undefined ? undefined : { to: links[`${from} ${dir}`], trust };

const step = (ids: string[] | null, move: Direction | null = 'E', stay = false): TrailStep => ({
  ids,
  move,
  stay,
  exits: ['E', 'W'],
});

// a corridor of look-alikes c1..c6 that ends in a room with another look
const corridor = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const east: Links = { 'c1 E': 'c2', 'c2 E': 'c3', 'c3 E': 'c4', 'c4 E': 'c5', 'c5 E': 'c6', 'c6 E': 'end' };

describe('reanchor', () => {
  const walk = (moves: number) => [step(corridor, null), ...Array.from({ length: moves }, () => step(corridor))];

  it('leaves only the rooms the whole run of moves can have led to', () => {
    const two = reanchor(walk(2), follows(east), rules, 16);
    // 'end' is only there by the one step that did not fit, with next to no weight
    const likely = (weights: Map<string, number>) => [...weights].filter(([, w]) => w > 0.02).map(([id]) => id);
    expect(likely(two.answer!.weights)).toEqual(['c3', 'c4', 'c5', 'c6']);
    expect([...two.answer!.weights.keys()]).toContain('end');
    const five = reanchor(walk(5), follows(east), rules, 16);
    expect(likely(five.answer!.weights)).toEqual(['c6']);
    expect(five.answer!.weights.get('c6')!).toBeGreaterThan(0.98);
    expect(five.answer).toMatchObject({ steps: 5, lastMissed: false });
    expect(five.capped).toBe(false);
  });

  it('follows only as many moves back as asked, from the earliest step that names its rooms', () => {
    expect(reanchor(walk(5), follows(east), rules, 2).answer!.steps).toBe(2);
    const crowded = [step(null, null), step(null), step(corridor), step(corridor)];
    expect(reanchor(crowded, follows(east), rules, 16).answer!.steps).toBe(1);
  });

  it('says nothing without two steps, or when none before the last names its rooms', () => {
    for (const trail of [[], [step(corridor, null)], [step(null, null), step(corridor)]])
      expect(reanchor(trail, follows(east), rules, 16)).toEqual({ answer: null, capped: false, work: 0 });
  });

  it('carries a room through a step of too many rooms', () => {
    const trail = [step(['c1'], null), step(null), step(corridor)];
    expect([...reanchor(trail, follows(east), rules, 16).answer!.weights.keys()]).toEqual(['c3']);
  });

  it('allows one step that does not fit in a run, and not two', () => {
    const trail = [step(['c1'], null), step(['c2']), step(['x']), step(['c4']), step(['c5'])];
    const once = reanchor(trail, follows(east), rules, 16);
    expect([...once.answer!.weights.keys()]).toEqual(['c5']);
    const twice = [step(['c1'], null), step(['x']), step(['y']), step(['c4'])];
    expect(reanchor(twice, follows(east), rules, 16).answer).toBeNull();
    const atTheEnd = reanchor([step(['c1'], null), step(['x'])], follows(east), rules, 16);
    expect(atTheEnd.answer!.lastMissed).toBe(true);
  });

  it('prefers the way that fits over the way that missed', () => {
    const links: Links = { 'a E': 'b', 'p E': 'q' };
    const trail = [step(['a', 'p'], null), step(['b'])];
    const { weights } = reanchor(trail, follows(links), rules, 16).answer!;
    expect(weights.get('b')!).toBeGreaterThan(0.98);
    expect(weights.get('q')!).toBeLessThan(0.02);
  });

  it('keeps a symmetric ring as one of several, with equal weights', () => {
    const ring: Links = { 'r1 E': 'r2', 'r2 E': 'r3', 'r3 E': 'r1' };
    const ids = ['r1', 'r2', 'r3'];
    const trail = [step(ids, null), step(ids), step(ids), step(ids), step(ids)];
    const { weights } = reanchor(trail, follows(ring), rules, 16).answer!;
    expect([...weights.values()]).toEqual([1 / 3, 1 / 3, 1 / 3]);
  });

  it('lets an unchanged view be the same room or the next one', () => {
    const trail = [step(['c1'], null), step(['c1', 'c2'], 'E', true)];
    const { weights } = reanchor(trail, follows(east), rules, 16).answer!;
    expect([...weights.keys()].sort()).toEqual(['c1', 'c2']);
    expect(weights.get('c2')!).toBeGreaterThan(weights.get('c1')!);
    const many = [step(['c1'], null), step(null, 'E', true)];
    expect([...reanchor(many, follows(east), rules, 16).answer!.weights.keys()].sort()).toEqual(['c1', 'c2']);
  });

  it('adds the ways that meet in one room, and ignores a link that is not believed at all', () => {
    const meet: Links = { 'a E': 'c', 'b E': 'c' };
    const trail = [step(['a', 'b'], null), step(['c'])];
    expect([...reanchor(trail, follows(meet), rules, 16).answer!.weights]).toEqual([['c', 1]]);
    expect(reanchor(trail, follows(meet, 0), rules, 16).answer).toBeNull();
  });

  it('gives no answer over its bounds, and says so', () => {
    const work = reanchor(walk(5), follows(east), { ...rules, maxWork: 3 }, 16);
    expect(work).toMatchObject({ answer: null, capped: true, work: 4 });
    const beam = reanchor(walk(1), follows(east), { ...rules, maxBeam: 2 }, 16);
    expect(beam).toMatchObject({ answer: null, capped: true });
  });

  it('answers the same for the same trail', () => {
    expect(reanchor(walk(3), follows(east), rules, 16)).toEqual(reanchor(walk(3), follows(east), rules, 16));
  });
});

describe('pinBack', () => {
  it('names the rooms the earlier steps must have been in, while only one can have led on', () => {
    const trail = [step(corridor, null), step(corridor), step(corridor)];
    expect(pinBack(trail, 'c5', follows(east)).map((p) => p.room)).toEqual(['c3', 'c4', 'c5']);
    expect(pinBack(trail, 'c5', follows(east))[0].step).toBe(trail[0]);
  });

  it('stops where two rooms lead there, where none does, and at a step of too many rooms', () => {
    const two: Links = { 'a E': 'c', 'b E': 'c', 'c E': 'd' };
    const trail = [step(['a', 'b'], null), step(['c']), step(['d'])];
    expect(pinBack(trail, 'd', follows(two)).map((p) => p.room)).toEqual(['c', 'd']);
    expect(pinBack(trail, 'z', follows(two)).map((p) => p.room)).toEqual(['z']);
    expect(pinBack([step(null, null), step(['d'])], 'd', follows(two))).toHaveLength(1);
    expect(pinBack([step(['c'], null), step(['d'], null)], 'd', follows(two))).toHaveLength(1);
    expect(pinBack([], 'd', follows(two))).toEqual([]);
  });

  it('takes the same room across an unchanged view only when nothing else led there', () => {
    const trail = [step(['c1', 'c2'], null), step(['c2'], 'E', true)];
    expect(pinBack(trail, 'c2', follows(east))).toHaveLength(1); // c1 by the link, or c2 itself
    expect(pinBack(trail, 'c2', follows({})).map((p) => p.room)).toEqual(['c2', 'c2']);
  });
});

describe('the ring and the depth', () => {
  it('keeps at most the last steps', () => {
    let trail: TrailStep[] = [];
    for (let i = 0; i < TRAIL_MAX + 5; i += 1) trail = pushStep(trail, step([`r${i}`]));
    expect(trail).toHaveLength(TRAIL_MAX);
    expect(trail[0].ids).toEqual(['r5']);
  });

  it('follows further where more rooms look alike', () => {
    const room = (title: string, description?: string) => ({ title, mask: 5, description });
    expect(lookAlikeShare([])).toBe(0);
    expect(lookAlikeShare([room('A'), room('a'), room('B'), room('C', 'x'), room('C', 'y')])).toBe(0.4);
    expect([trailDepth(0), trailDepth(0.049), trailDepth(0.05), trailDepth(0.249), trailDepth(0.25)]).toEqual([
      4, 4, 8, 8, 16,
    ]);
  });
});

describe('locate with a trail', () => {
  const match = (id: string, exits: Direction[] = ['E', 'W'], description?: string): LocatorMatch =>
    description === undefined ? { id, exits } : { id, exits, description };
  const rooms = corridor.map((id) => match(id));
  const start = match('gate', ['E']);
  const links: Links = { 'gate E': 'c1', ...east };

  function lookups(over: Partial<LocatorLookups> = {}): LocatorLookups {
    return {
      link: jest.fn((from: string, dir: Direction) =>
        links[`${from} ${dir}`] ? { to: links[`${from} ${dir}`], state: 'confirmed' as const } : undefined,
      ),
      learned: () => undefined,
      depthFor: jest.fn(() => 16),
      ...over,
    };
  }
  const view = (over: Partial<LocatorView> = {}): LocatorView => ({
    exits: ['E', 'W'],
    move: 'E',
    changed: true,
    ...over,
  });

  /** The gate, then `moves` rooms of the corridor. */
  function walk(moves: number, look: LocatorLookups, over: (i: number) => Partial<LocatorView> = () => ({})) {
    let state: LocatorState = EMPTY_LOCATOR_STATE;
    const results: LocatorResult[] = [];
    const first = locate(state, view({ exits: ['E'], move: null }), [start], look);
    state = first.state;
    results.push(first.result);
    for (let i = 0; i < moves; i += 1) {
      const out = locate(state, view(over(i)), rooms, look);
      state = out.state;
      results.push(out.result);
    }
    return { state, results };
  }

  it('keeps no trail without a depth, so a caller that gives none is answered as before', () => {
    const { state, results } = walk(5, lookups({ depthFor: undefined }));
    expect(state.trail).toBeUndefined();
    expect(results.every((r) => r.refined === undefined && r.capped === undefined)).toBe(true);
    expect(results[5].sure).toBe(false);
  });

  it('becomes sure in a run of look-alikes once the trail has followed enough moves', () => {
    const { state, results } = walk(4, lookups());
    expect(results.map((r) => r.sure)).toEqual([true, false, false, true, true]);
    expect(results[3]).toMatchObject({ refined: true, rooms: [{ id: 'c3', confidence: 1 }] });
    expect(state.trail).toHaveLength(5);
  });

  it('never makes a room sure over an unchanged view on the way', () => {
    const { results } = walk(4, lookups(), (i) => (i === 1 ? { changed: false } : {}));
    expect(results.slice(1).some((r) => r.sure)).toBe(false);
  });

  it('does not follow the trail for a sure arrival', () => {
    const look = lookups();
    const first = locate(EMPTY_LOCATOR_STATE, view({ exits: ['E'], move: null }), [start], look);
    const second = locate(first.state, view({ exits: ['E'] }), [start], look);
    expect(second.result.sure).toBe(true);
    expect(look.depthFor).not.toHaveBeenCalled();
    expect(second.state.trail).toHaveLength(2);
  });

  it('keeps the trail but does not follow it while a newer arrival waits', () => {
    const look = lookups();
    const { state, results } = walk(3, look, () => ({ hurried: true }));
    expect(look.depthFor).not.toHaveBeenCalled();
    expect(results[3].sure).toBe(false);
    expect(locate(state, view(), rooms, look).result).toMatchObject({ sure: true, rooms: [{ id: 'c4' }] });
  });

  it('starts the trail again after a move with no direction, and leaves it alone when nothing happened', () => {
    const { state } = walk(2, lookups());
    expect(locate(state, view({ move: null, changed: false }), rooms, lookups()).state.trail).toHaveLength(3);
    expect(locate(state, view({ move: null }), rooms, lookups()).state.trail).toHaveLength(1);
    expect(locate(state, view(), [], lookups()).state.trail).toEqual([]);
  });

  it('drops the trail on entering a part that shuffles, and follows nothing out of one', () => {
    const { state } = walk(2, lookups());
    const maze = lookups({ kindOf: () => 'maze' });
    expect(locate(state, view(), rooms, maze).state.trail).toEqual([]);
    const through = lookups({ kindOf: (id) => (id === 'c1' ? 'teleport' : 'consistent') });
    expect(walk(4, through).results[4].refined).toBeUndefined();
  });

  it('says when it met a bound, and leaves the quick answer standing', () => {
    let state = walk(2, lookups()).state;
    const quick = locate(state, view(), rooms, lookups({ depthFor: undefined })).result;
    const out = locate(state, view(), rooms, lookups(), { ...rules, maxWork: 1 });
    state = out.state;
    expect(out.result).toEqual({ ...quick, capped: true });
    expect(state.trail).toHaveLength(4);
  });

  it('keeps the quick answer when the trail names no room of the title shown', () => {
    const { state } = walk(2, lookups());
    const other = [match('x'), match('y')];
    const out = locate(state, view(), other, lookups());
    expect(out.result.refined).toBeUndefined();
    expect(out.result.rooms.map((r) => r.id)).toEqual(['x', 'y']);
  });

  it('does not take a step of more rooms than it can hold as a place to start', () => {
    const crowd = Array.from({ length: MAX_STEP_IDS + 1 }, (_, i) => match(`m${i}`));
    const first = locate(EMPTY_LOCATOR_STATE, view({ move: null }), crowd, lookups());
    expect(first.state.trail![0].ids).toBeNull();
    expect(first.state.trail![0].description).toBeUndefined();
    const described = locate(EMPTY_LOCATOR_STATE, view({ move: null, description: 'Sand.' }), crowd, lookups());
    expect(described.state.trail![0].description).toBe('Sand.');
  });
});
