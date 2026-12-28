import type { RouteEdge, RouteExpansion, RouteGraph } from '@shatteredarchive/shattered-maps-core';
import { checkPath, describePathCheck } from './pathCheck';

/** A graph from a table: room id to its edges; a room not in the table is unmapped, one listed in `broken` cannot be read. */
function graphOf(table: Record<string, RouteEdge[]>, broken: string[] = []): RouteGraph & { expanded: string[] } {
  const expanded: string[] = [];
  return {
    expanded,
    expand: async (id): Promise<RouteExpansion> => {
      expanded.push(id);
      if (broken.includes(id)) return { ok: false, reason: 'error' };
      const edges = table[id];
      return edges ? { ok: true, node: { id, areaId: 'a', edges } } : { ok: false, reason: 'unmapped' };
    },
  };
}
const exit = (dir: RouteEdge['dir'], to: string, state?: RouteEdge['state']): RouteEdge => ({
  to,
  dir,
  kind: 'exit',
  ...(state ? { state } : {}),
});

describe('checkPath: a path the map can follow', () => {
  it('follows every move to the end room and counts them', async () => {
    const g = graphOf({ a: [exit('N', 'b')], b: [exit('E', 'c')], c: [] });
    const result = await checkPath(g, 'a', ['n', 'e']);
    expect(result).toMatchObject({ firstBreak: null, end: 'c', moves: 2, skipped: 0, unsure: 0 });
    expect(result.steps).toEqual([
      { kind: 'moved', step: 'n', to: 'b', sure: true },
      { kind: 'moved', step: 'e', to: 'c', sure: true },
    ]);
    expect(describePathCheck(result)).toBe('2 move(s) followed, every link confirmed');
  });

  it('lists a step that is not a move and skips it without leaving the room', async () => {
    const g = graphOf({ a: [exit('N', 'b')], b: [] });
    const result = await checkPath(g, 'a', ['c fly', 'open north', 'n', 'buy blue']);
    expect(result.steps.map((s) => s.kind)).toEqual(['skipped', 'skipped', 'moved', 'skipped']);
    expect(result).toMatchObject({ firstBreak: null, end: 'b', moves: 1, skipped: 3 });
    expect(describePathCheck(result)).toContain('3 step(s) that are not moves');
  });

  it('follows a link the map only thinks likely and counts it', async () => {
    const g = graphOf({ a: [exit('S', 'b', 'candidate')], b: [] });
    const result = await checkPath(g, 'a', ['s']);
    expect(result.steps[0]).toEqual({ kind: 'moved', step: 's', to: 'b', sure: false });
    expect(result.unsure).toBe(1);
    expect(describePathCheck(result)).toContain('1 link(s) the map only thinks likely');
  });

  it('follows a typed exit the graph holds, whatever the case of the step', async () => {
    const g = graphOf({ a: [{ to: 'b', dir: null, kind: 'typed', command: 'enter mirror' }], b: [] });
    const result = await checkPath(g, 'a', ['Enter Mirror']);
    expect(result).toMatchObject({ firstBreak: null, end: 'b', moves: 1 });
  });

  it('an empty path ends where it began', async () => {
    const result = await checkPath(graphOf({ a: [] }), 'a', []);
    expect(result).toMatchObject({ firstBreak: null, end: 'a', moves: 0, steps: [] });
  });

  it('ignores a shortcut edge in the direction of the step', async () => {
    const g = graphOf({ a: [{ to: 'z', dir: null, kind: 'shortcut' }, exit('N', 'b')], b: [] });
    expect((await checkPath(g, 'a', ['n'])).end).toBe('b');
  });
});

describe('checkPath: where the map cannot follow', () => {
  it('stops at a room with no exit that way and reports the step and the room', async () => {
    const g = graphOf({ a: [exit('N', 'b')], b: [exit('E', 'c')], c: [] });
    const result = await checkPath(g, 'a', ['n', 'w', 'e']);
    expect(result.firstBreak).toBe(1);
    expect(result.steps[1]).toEqual({ kind: 'break', step: 'w', from: 'b', reason: 'no-exit' });
    expect(result.steps).toHaveLength(2); // the walk stops: nothing after the break is guessed
    expect(result.end).toBe('b');
    expect(describePathCheck(result)).toBe(
      'Stops at step 2 ("w"): the room has no such exit. 1 move(s) were followed before it.',
    );
  });

  it('never crosses a link the map is unsure of (unknown target or conflict)', async () => {
    for (const state of ['unknown-target', 'conflict'] as const) {
      const g = graphOf({ a: [exit('N', 'b', state)], b: [] });
      const result = await checkPath(g, 'a', ['n']);
      expect(result.steps[0]).toEqual({ kind: 'break', step: 'n', from: 'a', reason: 'unsure-link' });
      expect(describePathCheck(result)).toContain('not sure where that exit leads');
    }
  });

  it('breaks when the start room is not on the map', async () => {
    const result = await checkPath(graphOf({}), 'nowhere', ['n']);
    expect(result.steps[0]).toEqual({ kind: 'break', step: 'n', from: 'nowhere', reason: 'unmapped' });
    expect(describePathCheck(result)).toContain('not on the map');
  });

  it('breaks when a room cannot be read', async () => {
    const result = await checkPath(graphOf({ a: [] }, ['a']), 'a', ['n']);
    expect(result.steps[0]).toMatchObject({ kind: 'break', reason: 'unreadable' });
    expect(describePathCheck(result)).toContain('could not be read');
  });

  it('breaks on a typed exit the graph does not hold, and on a direction word it does not know as a move', async () => {
    const g = graphOf({ a: [exit('N', 'b')], b: [] });
    const missing = await checkPath(g, 'a', ['enter tower']);
    expect(missing.steps[0]).toMatchObject({ kind: 'break', reason: 'no-exit' });
    const odd = await checkPath(g, 'a', ['north']);
    expect(odd.steps[0]).toEqual({ kind: 'skipped', step: 'north' });
  });

  it('asks the graph for a room only as the walk reaches it', async () => {
    const g = graphOf({ a: [exit('N', 'b')], b: [] });
    await checkPath(g, 'a', ['c fly', 'n', 'x']);
    expect(g.expanded).toEqual(['a']);
  });
});
