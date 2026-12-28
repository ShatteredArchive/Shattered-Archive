import { DIRECTIONS } from '../schema.js';
import type { RouteEdge, RoutePath } from './graph.js';
import { DIRECTION_COMMANDS, routeSteps } from './steps.js';

const hop = (from: string, to: string, edge: Partial<RouteEdge>): RoutePath['hops'][number] => ({
  from,
  to,
  edge: { to, dir: null, kind: 'exit', ...edge },
});

describe('routeSteps', () => {
  it('has a command word for every exit slot', () => {
    expect(DIRECTIONS.map((d) => DIRECTION_COMMANDS[d])).toEqual([
      'n',
      'ne',
      'e',
      'se',
      's',
      'sw',
      'w',
      'nw',
      'u',
      'd',
    ]);
  });

  it('turns each hop into a step with its command, door and floor change', () => {
    const path: RoutePath = {
      start: 'a',
      goal: 'e',
      hops: [
        hop('a', 'b', { dir: 'N' }),
        hop('b', 'c', { dir: 'E', door: 'door' }),
        hop('c', 'd', { dir: 'U' }),
        hop('d', 'e', { dir: 'D', door: 'locked' }),
      ],
    };
    expect(routeSteps(path)).toEqual([
      { from: 'a', to: 'b', dir: 'N', command: 'n', door: null, floorChange: null, shortcut: null },
      { from: 'b', to: 'c', dir: 'E', command: 'e', door: 'door', floorChange: null, shortcut: null },
      { from: 'c', to: 'd', dir: 'U', command: 'u', door: null, floorChange: 'up', shortcut: null },
      { from: 'd', to: 'e', dir: 'D', command: 'd', door: 'locked', floorChange: 'down', shortcut: null },
    ]);
  });

  it('sends the command of a typed exit, with no direction, shortcut or floor change', () => {
    const [step] = routeSteps({ start: 'a', goal: 'b', hops: [hop('a', 'b', { kind: 'typed', command: 'enter tempest' })] });
    expect(step).toEqual({ from: 'a', to: 'b', dir: null, command: 'enter tempest', door: null, floorChange: null, shortcut: null });
  });

  it('carries the evidence state of a typed exit, and of no other step', () => {
    const steps = routeSteps({
      start: 'a',
      goal: 'c',
      hops: [hop('a', 'b', { kind: 'typed', command: 'enter tempest', state: 'candidate' }), hop('b', 'c', { dir: 'N', state: 'candidate' })],
    });
    expect(steps[0].typedState).toBe('candidate');
    expect('typedState' in steps[1]).toBe(false);
  });

  it('sends nothing for an edge with no direction and no command, rather than guess one', () => {
    const [step] = routeSteps({ start: 'a', goal: 'b', hops: [hop('a', 'b', { kind: 'typed' })] });
    expect(step.command).toBe('');
  });

  it('carries a shortcut with its own command and no direction', () => {
    const shortcut = { spell: 'portal' as const, label: 'portal to a guard', command: 'cast portal guard' };
    const [step] = routeSteps({ start: 'a', goal: 'b', hops: [hop('a', 'b', { kind: 'shortcut', shortcut })] });
    expect(step).toMatchObject({ dir: null, command: 'cast portal guard', shortcut, floorChange: null });
  });

  it('is empty for a path with no hops', () => {
    expect(routeSteps({ start: 'a', goal: 'a', hops: [] })).toEqual([]);
  });

  it('gives an empty command for an edge with neither a direction nor a shortcut (never produced by the search)', () => {
    expect(routeSteps({ start: 'a', goal: 'b', hops: [hop('a', 'b', {})] })[0].command).toBe('');
  });
});
