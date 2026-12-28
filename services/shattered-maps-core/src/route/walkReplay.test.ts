import type { Direction, Link, MapFile, Room } from '../schema.js';
import type { ReplayFailure, ReplayView } from '../locate/replay.js';
import {
  baselineOf,
  buildScenarios,
  compareToBaseline,
  createWalkRecorder,
  exitKey,
  routeGraphOfMap,
  scoreLines,
  scoreWalks,
  TRAVEL_MOVES,
  type Walk,
  type WalkStep,
} from './walkReplay.js';

// ── a small synthetic map ────────────────────────────────────────────────────

type Target = string | null | { to: string; door: 'door' | 'locked' };

interface Spec {
  id: string;
  to?: Partial<Record<Direction, Target>>;
  aliasOf?: string;
}

function mapOf(specs: Spec[]): MapFile {
  const links: Link[] = [];
  const rooms: Room[] = [];
  for (const spec of specs) {
    const exits: Room['exits'] = {};
    for (const [dir, target] of Object.entries(spec.to ?? {}) as [Direction, Target][]) {
      const id = `l-${spec.id}-${dir}`;
      exits[dir] = id;
      const to = target === null || typeof target === 'string' ? target : target.to;
      const door = target !== null && typeof target === 'object' ? target.door : undefined;
      links.push({
        id,
        from: spec.id,
        dir,
        to,
        state: to === null ? 'unknown-target' : 'confirmed',
        confidence: 1,
        offPage: false,
        traversals: 1,
        reverse: false,
        ...(door === undefined ? {} : { door }),
      });
    }
    const room: Room = { id: spec.id, title: spec.id, exits, sources: [] };
    if (spec.aliasOf !== undefined) room.aliasOf = spec.aliasOf;
    rooms.push(room);
  }
  return {
    version: 1,
    continents: [
      {
        id: 'world',
        name: 'World',
        areas: [{ id: 'area1', name: 'Area One', placement: null, subzones: [{ id: 'area1-s', name: 'Main', kind: 'consistent', rooms }] }],
      },
    ],
    links,
  };
}

// a top row a b c d (3 moves) and a way round below it a s1 s2 s3 d (4 moves); d leads on east to e, and e through a door to f
const RING = mapOf([
  { id: 'a', to: { E: 'b', S: 's1' } },
  { id: 'b', to: { E: 'c', W: 'a' } },
  { id: 'c', to: { E: 'd', W: 'b' } },
  { id: 'd', to: { E: 'e', W: 'c', S: 's3' } },
  { id: 'e', to: { W: 'd', E: { to: 'f', door: 'door' } } },
  { id: 'f', to: { W: 'e' } },
  { id: 's1', to: { N: 'a', E: 's2' } },
  { id: 's2', to: { W: 's1', E: 's3' } },
  { id: 's3', to: { W: 's2', N: 'd' } },
]);

const step = (from: string, move: Direction, to: string | null, refused?: WalkStep['refused']): WalkStep => ({
  from,
  move,
  to,
  ...(refused === undefined ? {} : { refused }),
});
const walk = (...steps: WalkStep[]): Walk => ({ day: '2026-01-02', steps });

// ── the graph ────────────────────────────────────────────────────────────────

describe('routeGraphOfMap', () => {
  it('offers the mapped exits with their doors, leaves out unknown targets, and takes a merged room for unmapped', async () => {
    const map = mapOf([
      { id: 'a', to: { E: 'b', N: null, S: { to: 'c', door: 'locked' } } },
      { id: 'b' },
      { id: 'c' },
      { id: 'gone', aliasOf: 'b' },
    ]);
    const graph = routeGraphOfMap(map);
    const a = await graph.expand('a');
    expect(a.ok && a.node.edges.map((e) => [e.dir, e.to, e.door])).toEqual([
      ['E', 'b', undefined],
      ['S', 'c', 'locked'],
    ]);
    expect(await graph.expand('gone')).toEqual({ ok: false, reason: 'unmapped' });
    expect(await graph.expand('nowhere')).toEqual({ ok: false, reason: 'unmapped' });
  });

  it('leaves out the blocked exits, by room and direction', async () => {
    const graph = routeGraphOfMap(RING, new Set([exitKey('a', 'e')]));
    const a = await graph.expand('a');
    expect(a.ok && a.node.edges.map((e) => e.dir)).toEqual(['S']);
    const b = await graph.expand('b');
    expect(b.ok && b.node.edges.map((e) => e.dir)).toEqual(['E', 'W']);
  });
});

// ── the recorder ─────────────────────────────────────────────────────────────

function view(sure: string | null, move: Direction | null, extra: Partial<ReplayView> = {}): ReplayView {
  return { day: '2026-01-02', title: sure ?? 'unsure', exits: [], sureRoomId: sure, titled: [], arrival: true, move, ...extra };
}
const failure = (move: Direction | null, kind: ReplayFailure['kind'] = 'no-exit'): ReplayFailure => ({ day: '2026-01-02', move, kind });

describe('createWalkRecorder', () => {
  it('records a walk from a sure room, a refused move as a step that stays, and a jump as the start of another walk', () => {
    const recorder = createWalkRecorder();
    recorder.view(view('a', null)); // arrived by no move (a recall): a walk starts
    recorder.view(view('b', 'E'));
    recorder.view(view('b', null, { arrival: false })); // the repeat before a prompt: nothing
    recorder.failure(failure('E'));
    recorder.view(view('c', 'E'));
    recorder.view(view('s1', null)); // a jump
    recorder.view(view(null, 'E')); // not sure of where it arrived: the walk ends with that step
    expect(recorder.walks().map((w) => w.steps)).toEqual([
      [step('a', 'E', 'b'), step('b', 'E', null, 'no-exit'), step('b', 'E', 'c')],
      [step('s1', 'E', null)],
    ]);
  });

  it('ignores a refusal that no typed move waits for, one with no known room, and a walk with no step', () => {
    const recorder = createWalkRecorder();
    recorder.failure(failure('E')); // no room known yet
    recorder.view(view('a', null));
    recorder.failure(failure(null)); // no move waiting
    expect(recorder.walks()).toEqual([]);
  });

  it('starts again from a sure room after a stretch where the room was not known', () => {
    const recorder = createWalkRecorder();
    recorder.view(view(null, null)); // unsure and no move: nothing to follow
    recorder.view(view('a', 'E')); // a move into a room the recorder could not have left from: it only learns where it is
    recorder.view(view('b', 'E'));
    expect(recorder.walks().map((w) => w.steps)).toEqual([[step('a', 'E', 'b')]]);
  });

  it('counts the walk under way when it asks', () => {
    const recorder = createWalkRecorder();
    recorder.view(view('a', null));
    recorder.view(view('b', 'E'));
    expect(recorder.walks()).toHaveLength(1);
    recorder.view(view('c', 'E'));
    expect(recorder.walks()[0].steps).toHaveLength(2);
  });
});

// ── the score ────────────────────────────────────────────────────────────────

describe('scoreWalks', () => {
  it('counts a walk by the cheapest way as the route would send it', async () => {
    const score = await scoreWalks(RING, [walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', 'd'))]);
    expect(score.mapped['as-mapped']).toBe(3);
    expect(score.predicted).toEqual({ scored: 3, sameFirstMove: 3, onACheapestWay: 3, detours: 0, stepsBack: 0, noRoute: 0 });
    expect(score.scoredWalks).toBe(1);
  });

  it('counts a longer way as a detour for its first move only, and a move that undoes the one before as a step back', async () => {
    const round = await scoreWalks(RING, [walk(step('a', 'S', 's1'), step('s1', 'E', 's2'), step('s2', 'E', 's3'), step('s3', 'N', 'd'))]);
    expect(round.predicted).toEqual({ scored: 4, sameFirstMove: 3, onACheapestWay: 3, detours: 1, stepsBack: 0, noRoute: 0 });

    const back = await scoreWalks(RING, [
      walk(step('a', 'E', 'b'), step('b', 'W', 'a'), step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', 'd')),
    ]);
    expect(back.predicted.stepsBack).toBe(1);
    expect(back.predicted.onACheapestWay).toBe(4);
    expect(back.predicted.sameFirstMove).toBe(4);
  });

  it('sets the trips of TRAVEL_MOVES or more apart from the short walks', async () => {
    const chain = mapOf(Array.from({ length: TRAVEL_MOVES + 2 }, (_, i) => ({ id: `n${i}`, to: { E: `n${i + 1}` } })));
    const steps = Array.from({ length: TRAVEL_MOVES }, (_, i) => step(`n${i}`, 'E', `n${i + 1}`));
    const long = await scoreWalks(chain, [walk(...steps)]);
    expect(long.travel.scored).toBe(TRAVEL_MOVES);
    expect(long.travel.onACheapestWay).toBe(TRAVEL_MOVES);
    const short = await scoreWalks(chain, [walk(...steps.slice(0, TRAVEL_MOVES - 1))]);
    expect(short.travel.scored).toBe(0);
    expect(short.predicted.scored).toBe(TRAVEL_MOVES - 1);
  });

  it('names a move through an exit the map lacks and one the map leads elsewhere, and leaves them out of the prediction', async () => {
    const score = await scoreWalks(
      RING,
      [walk(step('a', 'N', 'b'), step('a', 'E', 'c'), step('b', 'E', 'c'), step('c', 'E', 'd'))],
      { examples: true },
    );
    expect(score.mapped).toEqual({ 'as-mapped': 2, 'unmapped-exit': 1, 'other-target': 1 });
    expect(score.predicted.scored).toBe(2);
    expect(score.examples.map((e) => [e.kind, e.from, e.move])).toEqual([
      ['unmapped-exit', 'a', 'N'],
      ['other-target', 'a', 'E'],
    ]);
  });

  it('keeps no examples unless asked', async () => {
    const score = await scoreWalks(RING, [walk(step('a', 'N', 'b'), step('b', 'E', 'c'))]);
    expect(score.examples).toEqual([]);
  });

  it('judges the refused moves: a phantom exit with and without a way round, one that never reached its end, and a missing exit', async () => {
    const score = await scoreWalks(
      RING,
      [
        // a phantom exit at a; the way round below reaches d
        walk(step('a', 'E', null, 'no-exit'), step('a', 'S', 's1'), step('s1', 'E', 's2'), step('s2', 'E', 's3'), step('s3', 'N', 'd')),
        // the only way on from d to e is refused, and e is reached later all the same
        walk(step('c', 'E', 'd'), step('d', 'E', null, 'no-exit'), step('d', 'E', 'e')),
        // refused after the last arrival: the walk never reached an end past it
        walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', null, 'no-exit')),
        // the map has no such exit: the map was right
        walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('d', 'N', null, 'no-exit')),
      ],
      { examples: true },
    );
    expect(score.refusals.total).toBe(4);
    expect(score.refusals.noExit).toEqual({ total: 4, mapHadExit: 3, withWayRound: 1, withoutWayRound: 1, notLaterReached: 1 });
    expect(score.examples.map((e) => e.kind)).toEqual(expect.arrayContaining(['phantom', 'phantom-no-way-round']));
  });

  it('judges the refusals of a shut way by whether the map knew a door, and counts any other refusal apart', async () => {
    const score = await scoreWalks(
      RING,
      [
        walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('e', 'E', null, 'shut'), step('d', 'E', null, 'shut'), step('a', 'N', null, 'shut')),
        walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', null, 'other')),
      ],
      { examples: true },
    );
    expect(score.refusals.shut).toEqual({ total: 3, mapHadDoor: 1, mapHadExitWithoutDoor: 1, mapHadNoExit: 1 });
    expect(score.refusals.other).toBe(1);
    expect(score.refusals.total).toBe(4);
    expect(score.examples.map((e) => [e.kind, e.from])).toEqual([['shut-without-door', 'd']]);
  });

  it('caps the examples of each kind', async () => {
    const many = Array.from({ length: 30 }, () => walk(step('a', 'N', 'b'), step('b', 'E', 'c')));
    const score = await scoreWalks(RING, many, { examples: true });
    expect(score.examples.filter((e) => e.kind === 'unmapped-exit')).toHaveLength(12);
  });

  it('says in lines what it counted, with percentages and no room names', async () => {
    const score = await scoreWalks(RING, [walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', 'd'))]);
    const lines = scoreLines(score);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe('walks 1 (scored 1) · moves 3 · arrived in a sure room from a sure room 3');
    expect(lines[1]).toContain('as mapped 3 (100.0%)');
    expect(lines[2]).toContain('the route\'s first move was the move made 3 (100.0%)');
    expect(scoreLines(await scoreWalks(RING, []))[1]).toContain('as mapped 0 (-)');
  });
});

// ── the scenarios ────────────────────────────────────────────────────────────

describe('buildScenarios', () => {
  const phantomWalk = walk(
    step('a', 'E', null, 'no-exit'),
    step('a', 'S', 's1'),
    step('s1', 'E', 's2'),
    step('s2', 'E', 's3'),
    step('s3', 'N', 'd'),
  );

  it('lifts a phantom exit out of the walk, with the exits the logs showed as the truth and the cheapest way round as the target', async () => {
    const [scenario] = await buildScenarios(RING, [phantomWalk]);
    expect(scenario).toMatchObject({
      kind: 'phantom',
      start: 'a',
      goal: 'd',
      blocked: ['a|E'],
      shut: [],
      optimalMoves: 4,
      playerMoves: 5,
    });
    const rooms = Object.values(scenario.areas).flatMap((a) => a.rooms.map((r) => r.id));
    expect(rooms).toEqual(expect.arrayContaining(['a', 'b', 'c', 'd', 's1', 's2', 's3']));
    const links = Object.values(scenario.areas).flatMap((a) => a.links.map((l) => `${l.from}|${l.dir}`));
    expect(links).toContain('a|E');
  });

  it('lifts a shut exit with no door in the map, and not one the map marks with a door', async () => {
    const shut = walk(step('c', 'E', 'd'), step('d', 'E', null, 'shut'), step('d', 'E', 'e'));
    const doored = walk(step('d', 'E', 'e'), step('e', 'E', null, 'shut'), step('e', 'E', 'f'));
    const scenarios = await buildScenarios(RING, [shut, doored]);
    expect(scenarios.map((s) => [s.kind, s.shut])).toEqual([['shut', ['d|E']]]);
    expect(scenarios[0]).toMatchObject({ start: 'c', goal: 'e', optimalMoves: 2 });
  });

  it('starts a scenario at the room the exit leaves when the cheapest way does not cross it, and aims at where the exit leads', async () => {
    // the player went on west from s3, and the cheapest way to where they ended does not use the refused exit north: the scenario is the exit itself
    const odd = walk(step('s3', 'N', null, 'no-exit'), step('s3', 'W', 's2'), step('s2', 'W', 's1'));
    const [scenario] = await buildScenarios(RING, [odd]);
    expect(scenario).toMatchObject({ kind: 'phantom', start: 's3', goal: 'd', blocked: ['s3|N'] });
    // round the refused exit: s3 west, west, north, then east three times
    expect(scenario.optimalMoves).toBe(6);
  });

  it('records a goal with no way round as one the walk can only end on a line about', async () => {
    const dead = walk(step('d', 'E', null, 'no-exit'), step('d', 'W', 'c'), step('c', 'W', 'b'));
    const [scenario] = await buildScenarios(RING, [dead]);
    expect(scenario).toMatchObject({ kind: 'phantom', start: 'd', goal: 'e', blocked: ['d|E'], optimalMoves: null });
  });

  it('lifts a trip made by the cheapest way, and not one that wandered or was refused', async () => {
    const chain = mapOf(Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, to: { E: `n${i + 1}`, W: i > 0 ? `n${i - 1}` : null } })));
    const trip = walk(...Array.from({ length: 9 }, (_, i) => step(`n${i}`, 'E', `n${i + 1}`)));
    const wandered = walk(
      step('n0', 'E', 'n1'),
      step('n1', 'W', 'n0'),
      ...Array.from({ length: 9 }, (_, i) => step(`n${i}`, 'E', `n${i + 1}`)),
    );
    const refused = walk(...Array.from({ length: 9 }, (_, i) => step(`n${i}`, 'E', `n${i + 1}`)), step('n9', 'E', null, 'other'));
    const scenarios = await buildScenarios(chain, [trip, wandered, refused, trip]);
    expect(scenarios.map((s) => [s.kind, s.start, s.goal, s.optimalMoves, s.playerMoves])).toEqual([['trip', 'n0', 'n9', 9, 9]]);
    expect(scenarios[0].blocked).toEqual([]);
  });

  it('makes no more than the number asked for of a kind', async () => {
    const chain = mapOf(Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, to: { E: `n${i + 1}` } })));
    const trips = Array.from({ length: 4 }, (_, k) => walk(...Array.from({ length: 9 }, (_, i) => step(`n${i + k}`, 'E', `n${i + k + 1}`))));
    expect(await buildScenarios(chain, trips, { perKind: 2 })).toHaveLength(2);
  });
});

describe('the baseline', () => {
  const good = [walk(step('a', 'E', 'b'), step('b', 'E', 'c'), step('c', 'E', 'd'))];
  const bad = [walk(step('a', 'N', 'b'), step('a', 'E', 'c'), step('c', 'W', 'b'), step('b', 'E', 'c'))];

  it('keeps the shares of a replay and finds nothing worse in the same replay', async () => {
    const score = await scoreWalks(RING, good);
    const baseline = baselineOf(score, 'logs of a test');
    expect(baseline).toEqual({
      about: 'logs of a test',
      arrived: 3,
      asMapped: 3,
      predicted: { scored: 3, sameFirstMove: 3, onACheapestWay: 3, noRoute: 0 },
      travel: { scored: 0, sameFirstMove: 0, onACheapestWay: 0, noRoute: 0 },
    });
    expect(compareToBaseline(score, baseline)).toEqual([]);
  });

  it('names each share that fell by more than the tolerance, and only those', async () => {
    const baseline = baselineOf(await scoreWalks(RING, good), 'x');
    const worse = await scoreWalks(RING, bad);
    const problems = compareToBaseline(worse, baseline);
    expect(problems.some((p) => p.startsWith('moves as the map has them fell from 100.0% to '))).toBe(true);
    expect(problems.some((p) => p.startsWith('moves on a cheapest way (every walk) fell'))).toBe(true);
    // the same fall is allowed when the tolerance is wide enough
    expect(compareToBaseline(worse, baseline, 1)).toEqual([]);
  });

  it('names moves that lost their route', async () => {
    const baseline = baselineOf(await scoreWalks(RING, good), 'x');
    const cut = mapOf([{ id: 'a', to: { E: 'b' } }, { id: 'b', to: { E: 'c' } }, { id: 'c' }, { id: 'd' }]);
    const score = await scoreWalks(cut, good);
    expect(compareToBaseline(score, baseline).some((p) => p.startsWith("moves that have a route to the walk's end fell"))).toBe(true);
  });
});
