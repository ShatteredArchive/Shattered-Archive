import { FLOOR_KINDS } from '../contracts.js';
import { classifyCommand } from '../policy/classify.js';
import { LADDER, nextMarker, type MarkerResources } from './breadcrumbs.js';
import {
  DEFAULT_LIMITS,
  edgeKey,
  enter,
  nextStep,
  OPPOSITE,
  type Dir,
  type ExploreGraph,
  type ExploreRoom,
  type ExploreState,
  type ExploreVitals,
} from './frontier.js';

const calm: ExploreVitals = { hp: 100, maxHp: 100, inFight: false };
const fresh: ExploreState = { visits: new Map(), steps: 0 };

function graph(rooms: [string, Dir[]][], walked: [string, Dir, string][], refused: [string, Dir][] = []): ExploreGraph {
  return {
    rooms: new Map<string, ExploreRoom>(rooms.map(([id, exits]) => [id, { id, title: `Room ${id}`, exits }])),
    walked: new Map(walked.map(([from, dir, to]) => [edgeKey(from, dir), to])),
    refused: new Set(refused.map(([from, dir]) => edgeKey(from, dir))),
  };
}

describe('nextStep: what to walk next', () => {
  it('takes an unexplored exit of the room it is in, the first in compass order', () => {
    const g = graph([['a', ['S', 'E']]], []);
    expect(nextStep(g, 'a', fresh, calm)).toEqual({ kind: 'move', dir: 'E', reason: 'unexplored', toward: 'a', path: ['E'] });
  });

  it('skips an exit that was walked and one the game refused', () => {
    const g = graph(
      [
        ['a', ['N', 'E', 'S']],
        ['b', ['W']],
      ],
      [['a', 'N', 'b']],
      [['a', 'E']],
    );
    expect(nextStep(g, 'a', fresh, calm)).toMatchObject({ kind: 'move', dir: 'S', reason: 'unexplored' });
  });

  it('backs out of a dead end by the shortest way to the nearest unexplored exit', () => {
    const g = graph(
      [
        ['a', ['E', 'S']],
        ['b', ['W', 'E']],
        ['c', ['W']],
        ['d', ['N', 'S']],
      ],
      [
        ['a', 'E', 'b'],
        ['b', 'W', 'a'],
        ['b', 'E', 'c'],
        ['c', 'W', 'b'],
      ],
    );
    // standing in the dead end c: a has the unexplored S exit, two moves away
    expect(nextStep(g, 'c', fresh, calm)).toEqual({ kind: 'move', dir: 'W', reason: 'backtrack', toward: 'a', path: ['W', 'W'] });
  });

  it('chooses the nearer frontier, and the lower room id on a tie', () => {
    const g = graph(
      [
        ['m', ['N', 'S']],
        ['x', ['S']],
        ['y', ['N']],
      ],
      [
        ['m', 'N', 'y'],
        ['m', 'S', 'x'],
      ],
    );
    expect(nextStep(g, 'm', fresh, calm)).toMatchObject({ toward: 'x', dir: 'S' });
  });

  it('copes with a loop of walked rooms and ignores a walked exit to a room that is not in the graph', () => {
    const g = graph(
      [
        ['a', ['E']],
        ['b', ['E']],
        ['c', ['E', 'N', 'S']],
      ],
      [
        ['a', 'E', 'b'],
        ['b', 'E', 'c'],
        ['c', 'E', 'a'],
        ['c', 'N', 'ghost'],
      ],
    );
    expect(nextStep(g, 'a', fresh, calm)).toEqual({ kind: 'move', dir: 'E', reason: 'backtrack', toward: 'c', path: ['E', 'E'] });
  });

  it('is done when every exit was walked or refused, and when the walker is not in the graph', () => {
    const g = graph([['a', ['N']]], [], [['a', 'N']]);
    expect(nextStep(g, 'a', fresh, calm)).toEqual({ kind: 'done' });
    expect(nextStep(g, 'elsewhere', fresh, calm)).toEqual({ kind: 'done' });
  });
});

describe('nextStep: the stop rules', () => {
  const g = graph([['a', ['N']]], []);

  it('hands over to the fight gate first, even when health is low (ED10)', () => {
    expect(nextStep(g, 'a', fresh, { hp: 1, maxHp: 100, inFight: true })).toEqual({ kind: 'stop', reason: 'fight' });
  });

  it('stops below the health floor and not at it', () => {
    expect(nextStep(g, 'a', fresh, { hp: 49, maxHp: 100, inFight: false })).toEqual({ kind: 'stop', reason: 'low-hp' });
    expect(nextStep(g, 'a', fresh, { hp: 50, maxHp: 100, inFight: false })).toMatchObject({ kind: 'move' });
    expect(nextStep(g, 'a', fresh, { hp: 0, maxHp: 0, inFight: false })).toMatchObject({ kind: 'move' });
  });

  it('stops at the step cap', () => {
    const limits = { ...DEFAULT_LIMITS, maxSteps: 3 };
    expect(nextStep(g, 'a', { visits: new Map(), steps: 2 }, calm, limits)).toMatchObject({ kind: 'move' });
    expect(nextStep(g, 'a', { visits: new Map(), steps: 3 }, calm, limits)).toEqual({ kind: 'stop', reason: 'step-cap' });
  });

  it('stops when one room has been entered more often than the cap: a loop it cannot tell apart (ED4)', () => {
    let state = fresh;
    const ring = graph(
      [
        ['a', ['E']],
        ['b', ['E']],
        ['c', ['E', 'N']],
      ],
      [
        ['a', 'E', 'b'],
        ['b', 'E', 'c'],
        ['c', 'E', 'a'],
      ],
    );
    const limits = { ...DEFAULT_LIMITS, maxVisits: 2 };
    let stopped = 0;
    for (const room of ['a', 'b', 'c', 'a', 'b', 'c', 'a', 'b', 'c', 'a', 'b', 'c']) {
      const step = nextStep(ring, room, state, calm, limits);
      if (step.kind === 'stop') {
        stopped += 1;
        expect(step.reason).toBe('revisit-cap');
        break;
      }
      state = enter(state, room);
    }
    expect(stopped).toBe(1);
    expect(state.visits.get('a')).toBe(3);
  });

  it('enter counts a step and a visit and does not change its input', () => {
    const before: ExploreState = { visits: new Map([['a', 1]]), steps: 4 };
    const after = enter(before, 'a');
    expect(after.steps).toBe(5);
    expect(after.visits.get('a')).toBe(2);
    expect(before.visits.get('a')).toBe(1);
    expect(before.steps).toBe(4);
  });

  it('knows the opposite of every direction', () => {
    for (const [d, o] of Object.entries(OPPOSITE)) expect(OPPOSITE[o as Dir]).toBe(d);
  });
});

describe('nextMarker: the loop-guard ladder', () => {
  const rich: MarkerResources = { mana: 200, roseCost: 30, manaReserve: 50, silver: 10, gold: 10, roses: 0 };

  it('starts with one rose: cast, then drop', () => {
    expect(nextMarker([], rich)).toEqual({ kind: 'marker', marker: LADDER[0], commands: ["cast 'create rose'", 'drop rose'], needsOwner: true });
  });

  it('goes up the ladder: two roses need two casts and a counted drop; roses already carried save casts', () => {
    const two = nextMarker(['rose-1'], rich);
    expect(two).toMatchObject({ kind: 'marker', marker: { id: 'rose-2' }, commands: ["cast 'create rose'", "cast 'create rose'", 'drop 2 rose'] });
    const carried = nextMarker(['rose-1'], { ...rich, roses: 2 });
    expect(carried).toMatchObject({ commands: ['drop 2 rose'] });
  });

  it('keeps the mana reserve (ED5): exactly cost plus reserve is allowed, one less moves on to coins', () => {
    expect(nextMarker([], { ...rich, mana: 80 })).toMatchObject({ marker: { id: 'rose-1' } });
    expect(nextMarker([], { ...rich, mana: 79 })).toMatchObject({ marker: { id: 'silver-1' }, commands: ['drop 1 silver'] });
  });

  it('skips a rung it cannot pay for and tries the next', () => {
    expect(nextMarker(['rose-1', 'rose-2', 'rose-3', 'silver-1'], { ...rich, silver: 1 })).toMatchObject({ marker: { id: 'gold-1' } });
    expect(nextMarker(['rose-1', 'rose-2', 'rose-3', 'silver-1', 'silver-2', 'gold-1'], rich)).toMatchObject({ marker: { id: 'gold-2' }, commands: ['drop 2 gold'] });
  });

  it('says why it has nothing: out of money and mana, or the whole ladder spent (ED6)', () => {
    expect(nextMarker([], { mana: 0, roseCost: 30, manaReserve: 50, silver: 0, gold: 0, roses: 0 })).toEqual({ kind: 'none', reason: 'no-resources' });
    expect(nextMarker(LADDER.map((m) => m.id), rich)).toEqual({ kind: 'none', reason: 'ladder-used' });
    expect(new Set(LADDER.map((m) => m.id)).size).toBe(7);
  });

  it('every marker command is held to the classifier: drops are spend-or-lose, the floor, and always ask the owner (ED7)', () => {
    expect(FLOOR_KINDS).toContain('spend-or-lose');
    for (const used of [[], ['rose-1'], ['rose-1', 'rose-2', 'rose-3'], ['rose-1', 'rose-2', 'rose-3', 'silver-1', 'silver-2']]) {
      const plan = nextMarker(used, rich);
      if (plan.kind !== 'marker') throw new Error('expected a marker');
      expect(plan.needsOwner).toBe(true);
      for (const command of plan.commands) {
        const kind = classifyCommand(command, { inFight: false });
        if (command.startsWith('drop')) expect(kind).toBe('spend-or-lose');
        else expect(kind).toBe('ability');
      }
    }
  });
});
