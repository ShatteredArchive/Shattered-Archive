/**
 * Replays walks read from the game-server logs against the route search, to answer "would the route have sent the next move that was really
 * typed, and what happens at an exit the game refuses?". Pure: the log reading and the locator are `locate/replay.ts`, this file takes what that
 * hands out (arrivals with the room the locator is sure of, and refused moves) and the map, and counts.
 *
 *   recorder   turns views and failures into walks: a walk is a run of moves from a room the locator was sure of; a jump (a view with no move) or a
 *              room the locator is not sure of ends it. A refused move is a step of its own that leaves the player where they are.
 *   score      for each move that was made, the route from the room it was made in to the walk's last sure room is searched: did it send that move
 *              first, or was the move on some cheapest way; for each refused move, did the map offer that exit (a phantom), and when it did, is
 *              there a way round it.
 *
 * Nothing here knows a character, an account or a line of text from the game: room ids, titles of the map and directions only.
 */

import { buildIndex } from '../hierarchy.js';
import type { Direction, MapFile } from '../schema.js';
import type { ReplayFailure, ReplayView } from '../locate/replay.js';
import { findRoute } from './findRoute.js';
import { ROUTE_LIMITS, type RouteEdge, type RouteExpansion, type RouteGraph, type RouteOptions } from './graph.js';

/** The exits `from|DIR` a graph must leave out (the game refused them). */
export type BlockedExits = ReadonlySet<string>;

export const exitKey = (from: string, dir: string): string => `${from}|${dir.toUpperCase()}`;

/** The map as a route graph: every room with its mapped exits, minus the blocked ones. Rooms merged away are unmapped. */
export function routeGraphOfMap(map: MapFile, blocked: BlockedExits = new Set()): RouteGraph {
  const index = buildIndex(map);
  const nodes = new Map<string, RouteExpansion>();
  return {
    expand(roomId) {
      const known = nodes.get(roomId);
      if (known) return Promise.resolve(known);
      const placed = index.rooms.get(roomId);
      let result: RouteExpansion;
      if (placed === undefined || placed.room.aliasOf !== undefined) result = { ok: false, reason: 'unmapped' };
      else {
        const edges: RouteEdge[] = [];
        for (const [dir, linkId] of Object.entries(placed.room.exits) as [Direction, string][]) {
          const link = index.links.get(linkId);
          if (link === undefined || link.to === null || blocked.has(exitKey(roomId, dir))) continue;
          const edge: RouteEdge = { to: link.to, dir, kind: 'exit', state: link.state };
          if (link.door !== undefined) edge.door = link.door;
          edges.push(edge);
        }
        result = { ok: true, node: { id: roomId, areaId: placed.areaId, edges } };
      }
      // exits are only blocked in the graph that was asked for: the cache is per graph
      nodes.set(roomId, result);
      return Promise.resolve(result);
    },
  };
}

/** One move of a walk: made in `from`; it arrived in `to` (null: the locator was not sure) or it was refused. */
export interface WalkStep {
  from: string;
  move: Direction;
  to: string | null;
  refused?: ReplayFailure['kind'];
}

export interface Walk {
  /** The day the walk started, `YYYY-MM-DD`. */
  day: string;
  steps: WalkStep[];
}

export interface WalkRecorder {
  view(view: ReplayView): void;
  failure(failure: ReplayFailure): void;
  /** The walks so far, the one under way included, those with no step left out. */
  walks(): Walk[];
}

export function createWalkRecorder(): WalkRecorder {
  const done: Walk[] = [];
  let current: Walk | null = null;
  let at: string | null = null;

  function end(): void {
    if (current !== null && current.steps.length > 0) done.push(current);
    current = null;
  }

  return {
    view(view) {
      if (!view.arrival) return;
      const move = view.move ?? null;
      const sure = view.sureRoomId;
      if (move === null || at === null) {
        // a jump, or a first arrival: a walk starts here when the room is certain
        end();
        at = sure;
        if (sure !== null) current = { day: view.day, steps: [] };
        return;
      }
      current ??= { day: view.day, steps: [] };
      current.steps.push({ from: at, move, to: sure });
      at = sure;
      if (sure === null) end();
    },
    failure(failure) {
      if (failure.move === null || at === null) return;
      current ??= { day: failure.day, steps: [] };
      current.steps.push({ from: at, move: failure.move, to: null, refused: failure.kind });
    },
    walks() {
      const all = [...done];
      if (current !== null && current.steps.length > 0) all.push(current);
      return all;
    },
  };
}

/** What the map said about one move made in a room, against what the game did. */
export type MoveClass =
  | 'as-mapped' // the map's exit leads where the player arrived
  | 'unmapped-exit' // the player moved through an exit the map does not have
  | 'other-target'; // the map's exit leads somewhere else than where the player arrived

export type ExampleKind = 'phantom' | 'phantom-no-way-round' | 'shut-without-door' | 'unmapped-exit' | 'other-target';

export interface ReplayExample {
  walkDay: string;
  from: string;
  move: Direction;
  kind: ExampleKind;
}

export interface PredictionCounts {
  scored: number;
  sameFirstMove: number;
  onACheapestWay: number;
  /** Not on a cheapest way and not a step back along the move before. */
  detours: number;
  /** The move undid the move before it (n then s). */
  stepsBack: number;
  noRoute: number;
}

/** A walk of this many moves or more is a trip. */
export const TRAVEL_MOVES = 8;

export interface WalkScore {
  walks: number;
  /** Walks scored: at least two moves that arrived in a room the locator was sure of. */
  scoredWalks: number;
  moves: number;
  /** Moves that arrived in a sure room, from a sure room. */
  arrived: number;
  mapped: Record<MoveClass, number>;
  /** Of the as-mapped moves with a route to the walk's goal: the route's first move was the move made. */
  predicted: PredictionCounts;
  /** The same counts over the walks of at least `TRAVEL_MOVES` moves: a trip somewhere, not combing a room or two. */
  travel: PredictionCounts;
  /** Refused moves made in a sure room. */
  refusals: {
    total: number;
    noExit: { total: number; mapHadExit: number; withWayRound: number; withoutWayRound: number; notLaterReached: number };
    shut: { total: number; mapHadDoor: number; mapHadExitWithoutDoor: number; mapHadNoExit: number };
    other: number;
  };
  examples: ReplayExample[];
}

/** Examples kept for each kind. */
const MAX_EXAMPLES = 12;

function emptyPrediction(): PredictionCounts {
  return { scored: 0, sameFirstMove: 0, onACheapestWay: 0, detours: 0, stepsBack: 0, noRoute: 0 };
}

const OPPOSITE: Readonly<Record<string, Direction>> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
  NE: 'SW',
  SW: 'NE',
  NW: 'SE',
  SE: 'NW',
  U: 'D',
  D: 'U',
};

function emptyScore(): WalkScore {
  return {
    walks: 0,
    scoredWalks: 0,
    moves: 0,
    arrived: 0,
    mapped: { 'as-mapped': 0, 'unmapped-exit': 0, 'other-target': 0 },
    predicted: emptyPrediction(),
    travel: emptyPrediction(),
    refusals: {
      total: 0,
      noExit: { total: 0, mapHadExit: 0, withWayRound: 0, withoutWayRound: 0, notLaterReached: 0 },
      shut: { total: 0, mapHadDoor: 0, mapHadExitWithoutDoor: 0, mapHadNoExit: 0 },
      other: 0,
    },
    examples: [],
  };
}

export interface ScoreOptions {
  route?: RouteOptions;
  /** Sets `at` of the examples; none when absent. */
  examples?: boolean;
}

/** The cost of one hop as the search counts it: an exit costs 1, one with a door more. */
function hopCost(edge: RouteEdge, doorCost: number): number {
  return 1 + (edge.door !== undefined ? doorCost : 0) + (edge.cost ?? 0);
}

export async function scoreWalks(map: MapFile, walks: readonly Walk[], options: ScoreOptions = {}): Promise<WalkScore> {
  const graph = routeGraphOfMap(map);
  const score = emptyScore();
  const routeOptions = options.route ?? {};
  const doorCost = routeOptions.doorCost ?? ROUTE_LIMITS.doorCost;
  const costs = new Map<string, Promise<number | null>>();

  const cost = (from: string, goal: string): Promise<number | null> => {
    const key = `${from}>${goal}`;
    let known = costs.get(key);
    if (known === undefined) {
      known = findRoute(graph, [from], [goal], routeOptions).then((r) => (r.ok ? r.cost : null));
      costs.set(key, known);
    }
    return known;
  };

  const edgeOf = async (from: string, dir: Direction): Promise<RouteEdge | undefined> => {
    const node = await graph.expand(from);
    return node.ok ? node.node.edges.find((e) => e.dir === dir) : undefined;
  };

  const note = (walk: Walk, from: string, move: Direction, kind: ExampleKind): void => {
    if (options.examples !== true || score.examples.filter((e) => e.kind === kind).length >= MAX_EXAMPLES) return;
    score.examples.push({ walkDay: walk.day, from, move, kind });
  };

  score.walks = walks.length;
  for (const walk of walks) {
    score.moves += walk.steps.length;
    const arrivals = walk.steps.filter((s) => s.to !== null);
    const goal = arrivals.length >= 2 ? (arrivals[arrivals.length - 1].to as string) : null;
    if (goal !== null) score.scoredWalks += 1;

    for (let i = 0; i < walk.steps.length; i += 1) {
      const step = walk.steps[i];
      const edge = await edgeOf(step.from, step.move);

      if (step.refused !== undefined) {
        score.refusals.total += 1;
        if (step.refused === 'no-exit') {
          const r = score.refusals.noExit;
          r.total += 1;
          if (edge === undefined) continue;
          r.mapHadExit += 1;
          note(walk, step.from, step.move, 'phantom');
          // is the goal reached later in this walk, and is there a way to it from here without the refused exit?
          const reachedLater = goal !== null && walk.steps.slice(i + 1).some((s) => s.to === goal);
          if (!reachedLater || goal === null) {
            r.notLaterReached += 1;
            continue;
          }
          const round = await findRoute(routeGraphOfMap(map, new Set([exitKey(step.from, step.move)])), [step.from], [goal], routeOptions);
          if (round.ok) r.withWayRound += 1;
          else {
            r.withoutWayRound += 1;
            note(walk, step.from, step.move, 'phantom-no-way-round');
          }
        } else if (step.refused === 'shut') {
          const r = score.refusals.shut;
          r.total += 1;
          if (edge === undefined) r.mapHadNoExit += 1;
          else if (edge.door !== undefined) r.mapHadDoor += 1;
          else {
            r.mapHadExitWithoutDoor += 1;
            note(walk, step.from, step.move, 'shut-without-door');
          }
        } else score.refusals.other += 1;
        continue;
      }

      if (step.to === null) continue;
      score.arrived += 1;
      const cls: MoveClass = edge === undefined ? 'unmapped-exit' : edge.to === step.to ? 'as-mapped' : 'other-target';
      score.mapped[cls] += 1;
      if (cls !== 'as-mapped') note(walk, step.from, step.move, cls);
      if (cls !== 'as-mapped' || goal === null || edge === undefined) continue;

      const here = await cost(step.from, goal);
      const next = await cost(step.to, goal);
      const counted = walk.steps.length >= TRAVEL_MOVES ? [score.predicted, score.travel] : [score.predicted];
      const before = i > 0 ? walk.steps[i - 1] : undefined;
      const back = before !== undefined && before.refused === undefined && OPPOSITE[before.move] === step.move;
      for (const c of counted) c.scored += 1;
      if (here === null || next === null) {
        for (const c of counted) c.noRoute += 1;
        continue;
      }
      const cheapest = next + hopCost(edge, doorCost) === here;
      const first = await findRoute(graph, [step.from], [goal], routeOptions);
      const sameFirst = first.ok && first.path.hops[0]?.edge.dir === step.move;
      for (const c of counted) {
        if (cheapest) c.onACheapestWay += 1;
        else if (back) c.stepsBack += 1;
        else c.detours += 1;
        if (sameFirst) c.sameFirstMove += 1;
      }
    }
  }
  return score;
}

const percent = (part: number, whole: number): string => (whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)}%`);

/** Counts and percentages as lines of text; no room titles, no ids. */
export function scoreLines(score: WalkScore): string[] {
  const p = score.predicted;
  const t = score.travel;
  const n = score.refusals.noExit;
  const s = score.refusals.shut;
  return [
    `walks ${score.walks} (scored ${score.scoredWalks}) · moves ${score.moves} · arrived in a sure room from a sure room ${score.arrived}`,
    `the map's exit against the game: as mapped ${score.mapped['as-mapped']} (${percent(score.mapped['as-mapped'], score.arrived)}), ` +
      `an exit the map lacks ${score.mapped['unmapped-exit']}, an exit that leads elsewhere ${score.mapped['other-target']}`,
    `the next move, every walk, over ${p.scored} mapped moves: the route's first move was the move made ${p.sameFirstMove} (${percent(p.sameFirstMove, p.scored)}), ` +
      `on a cheapest way ${p.onACheapestWay} (${percent(p.onACheapestWay, p.scored)}), a step back ${p.stepsBack}, another detour ${p.detours}, no route ${p.noRoute}`,
    `the next move, trips of ${TRAVEL_MOVES} moves or more, over ${t.scored} mapped moves: first move ${t.sameFirstMove} (${percent(t.sameFirstMove, t.scored)}), ` +
      `on a cheapest way ${t.onACheapestWay} (${percent(t.onACheapestWay, t.scored)}), a step back ${t.stepsBack}, another detour ${t.detours}, no route ${t.noRoute}`,
    `refused moves ${score.refusals.total}: "no such exit" ${n.total} (the map offered the exit ${n.mapHadExit}; a way round it ${n.withWayRound}, none ${n.withoutWayRound}, the walk never reached its end ${n.notLaterReached}), ` +
      `"is closed" ${s.total} (the map had a door ${s.mapHadDoor}, an exit with no door ${s.mapHadExitWithoutDoor}, no exit ${s.mapHadNoExit}), other ${score.refusals.other}`,
  ];
}

/** One area of a scenario: the rooms (id and sector only) and the links among them, as the game client's area pages carry them. */
export interface ScenarioArea {
  name: string;
  rooms: { id: string; sector?: string }[];
  links: { from: string; dir: Direction; to: string; door?: string; state: string }[];
}

/**
 * A walk lifted out of the logs as a small world to play again. The truth is what the game did in the logs: the exits it refused ("no such
 * exit") and the ones it answered "is closed" until opened. A client that walks the scenario must arrive, and must not send more than
 * `limits.moves` moves; a `trip` has no refusal, so its route must be exactly `optimalMoves` long.
 */
export interface WalkScenario {
  name: string;
  kind: 'phantom' | 'shut' | 'trip';
  day: string;
  start: string;
  goal: string;
  areas: Record<string, ScenarioArea>;
  /** Exits (`room|DIR`) the map has and the game refuses. */
  blocked: string[];
  /** Exits (`room|DIR`) with no door in the map that the game answers "is closed" until `open <dir>`. */
  shut: string[];
  /** The moves of the cheapest route with every blocked exit already known; null when there is none (the walk can only end with a line). */
  optimalMoves: number | null;
  /** What the player typed in the log, refusals included, from the scenario's start to its goal. */
  playerMoves: number;
}

export interface ScenarioOptions {
  /** At most this many scenarios of each kind (default 5). */
  perKind?: number;
  /** Rooms within this many exits of a room on the cheapest route (with and without the refused exits) are kept (default 3). */
  radius?: number;
  route?: RouteOptions;
}

const DEFAULT_PER_KIND = 5;
const DEFAULT_RADIUS = 3;
const TRIP_MIN_MOVES = 8;

/** Scenarios from the walks: the first of each distinct phantom and unflagged shut exit that has a way round, then efficient trips. */
export async function buildScenarios(map: MapFile, walks: readonly Walk[], options: ScenarioOptions = {}): Promise<WalkScenario[]> {
  const index = buildIndex(map);
  const perKind = options.perKind ?? DEFAULT_PER_KIND;
  const radius = options.radius ?? DEFAULT_RADIUS;
  const routeOptions = options.route ?? {};

  // what the logs showed about the exits, over every walk
  const phantoms = new Set<string>();
  const shuts = new Set<string>();
  for (const walk of walks) {
    for (const step of walk.steps) {
      if (step.refused === undefined) continue;
      const link = index.links.get(index.rooms.get(step.from)?.room.exits[step.move] ?? '');
      if (link === undefined || link.to === null) continue;
      if (step.refused === 'no-exit') phantoms.add(exitKey(step.from, step.move));
      else if (step.refused === 'shut' && link.door === undefined) shuts.add(exitKey(step.from, step.move));
    }
  }

  const neighbours = (id: string): string[] => (index.linksFrom.get(id) ?? []).flatMap((l) => (l.to === null ? [] : [l.to]));
  const within = (from: readonly string[], limit: number): Set<string> => {
    const seen = new Set(from);
    let edge = [...from];
    for (let depth = 0; depth < radius && edge.length > 0 && seen.size < limit; depth += 1) {
      const next: string[] = [];
      for (const id of edge)
        for (const to of neighbours(id)) {
          if (seen.has(to)) continue;
          seen.add(to);
          next.push(to);
        }
      edge = next;
    }
    return seen;
  };

  const sliceOf = async (start: string, goal: string, blocked: ReadonlySet<string>): Promise<Record<string, ScenarioArea>> => {
    // the rooms of the cheapest way as the map has it and as the game allows it, with a margin to walk round in
    const seeds = new Set([start, goal]);
    for (const refused of [new Set<string>(), blocked]) {
      const found = await findRoute(routeGraphOfMap(map, refused), [start], [goal], routeOptions);
      if (found.ok) for (const hop of found.path.hops) seeds.add(hop.from).add(hop.to);
    }
    const keep = within([...seeds], 2000);
    const areas: Record<string, ScenarioArea> = {};
    for (const id of keep) {
      const placed = index.rooms.get(id);
      if (placed === undefined || placed.room.aliasOf !== undefined) continue;
      const area = (areas[placed.areaId] ??= { name: index.areas.get(placed.areaId)?.area.name ?? placed.areaId, rooms: [], links: [] });
      area.rooms.push({ id, ...(placed.room.sector === undefined ? {} : { sector: placed.room.sector }) });
      for (const link of index.linksFrom.get(id) ?? []) {
        if (link.to === null || !keep.has(link.to)) continue;
        area.links.push({ from: id, dir: link.dir, to: link.to, ...(link.door === undefined ? {} : { door: link.door }), state: link.state });
      }
    }
    return areas;
  };

  const inSlice = (set: ReadonlySet<string>, areas: Record<string, ScenarioArea>): string[] => {
    const ids = new Set(Object.values(areas).flatMap((a) => a.rooms.map((r) => r.id)));
    return [...set].filter((key) => ids.has(key.split('|')[0]));
  };

  const optimal = async (start: string, goal: string, blocked: ReadonlySet<string>): Promise<number | null> => {
    const result = await findRoute(routeGraphOfMap(map, blocked), [start], [goal], routeOptions);
    return result.ok ? result.path.hops.length : null;
  };

  const out: WalkScenario[] = [];
  const made = { phantom: new Set<string>(), shut: new Set<string>(), trip: new Set<string>() };

  for (const walk of walks) {
    const arrivals = walk.steps.map((s, i) => ({ s, i })).filter((x) => x.s.to !== null);
    if (arrivals.length < 2) continue;
    for (let i = 0; i < walk.steps.length; i += 1) {
      const step = walk.steps[i];
      if (step.refused === undefined) continue;
      const key = exitKey(step.from, step.move);
      const kind = step.refused === 'no-exit' && phantoms.has(key) ? 'phantom' : step.refused === 'shut' && shuts.has(key) ? 'shut' : null;
      if (kind === null || made[kind].has(key) || made[kind].size >= perKind) continue;
      const later = walk.steps.slice(i + 1).filter((s) => s.to !== null);
      // where the player went on to, or else the room the refused exit was meant to lead to
      const meant = index.links.get(index.rooms.get(step.from)?.room.exits[step.move] ?? '')?.to ?? null;
      let goal = later.length > 0 ? (later[Math.min(later.length - 1, 8)].to as string) : meant;
      if (goal === null) continue;
      let start = walk.steps[Math.max(0, i - 6)].from;
      // the scenario must send the walker to the exit: when the cheapest way as the map has it does not cross it, the walk is from the room it leaves
      const asMapped = await findRoute(routeGraphOfMap(map), [start], [goal], routeOptions);
      const crosses = asMapped.ok && asMapped.path.hops.some((h) => h.from === step.from && h.edge.dir === step.move);
      if (!crosses) {
        if (meant === null) continue;
        start = step.from;
        goal = meant;
      }
      const areas = await sliceOf(start, goal, phantoms);
      const blocked = new Set(inSlice(phantoms, areas));
      const shut = new Set(inSlice(shuts, areas));
      const moves = await optimal(start, goal, blocked);
      made[kind].add(key);
      out.push({
        name: kind === 'phantom' ? 'an exit the map has and the game refuses' : 'an exit with no door in the map that is shut',
        kind,
        day: walk.day,
        start,
        goal,
        areas,
        blocked: [...blocked].sort(),
        shut: [...shut].sort(),
        optimalMoves: moves,
        playerMoves: walk.steps.length,
      });
    }
  }

  for (const walk of walks) {
    if (made.trip.size >= perKind) break;
    if (walk.steps.length < TRIP_MIN_MOVES || walk.steps.some((s) => s.refused !== undefined || s.to === null)) continue;
    const start = walk.steps[0].from;
    const goal = walk.steps[walk.steps.length - 1].to as string;
    const moves = await optimal(start, goal, new Set());
    if (moves === null || moves !== walk.steps.length) continue; // an efficient trip: the player took the cheapest way
    const key = `${start}>${goal}`;
    if (made.trip.has(key)) continue;
    made.trip.add(key);
    out.push({
      name: 'a trip the player made by the cheapest way',
      kind: 'trip',
      day: walk.day,
      start,
      goal,
      areas: await sliceOf(start, goal, new Set()),
      blocked: [],
      shut: [],
      optimalMoves: moves,
      playerMoves: walk.steps.length,
    });
  }
  return out;
}

/** The shares of a replay worth keeping to compare a later one with: counts of what the logs and the map did, never a name. */
export interface WalkBaseline {
  /** The log days and the map version the numbers are of, as text for a reader. */
  about: string;
  arrived: number;
  asMapped: number;
  predicted: { scored: number; sameFirstMove: number; onACheapestWay: number; noRoute: number };
  travel: { scored: number; sameFirstMove: number; onACheapestWay: number; noRoute: number };
}

export function baselineOf(score: WalkScore, about: string): WalkBaseline {
  const pick = (p: PredictionCounts): WalkBaseline['predicted'] => ({
    scored: p.scored,
    sameFirstMove: p.sameFirstMove,
    onACheapestWay: p.onACheapestWay,
    noRoute: p.noRoute,
  });
  return {
    about,
    arrived: score.arrived,
    asMapped: score.mapped['as-mapped'],
    predicted: pick(score.predicted),
    travel: pick(score.travel),
  };
}

const share = (part: number, whole: number): number => (whole === 0 ? 1 : part / whole);

/**
 * What got worse against the baseline, as lines; none when nothing did. A share may fall by `tolerance` (default one point) before it is named,
 * and the moves with no route may not grow beyond the same share of the scored moves.
 */
export function compareToBaseline(score: WalkScore, baseline: WalkBaseline, tolerance = 0.01): string[] {
  const now = baselineOf(score, baseline.about);
  const problems: string[] = [];
  const check = (what: string, was: number, is: number): void => {
    if (is < was - tolerance) problems.push(`${what} fell from ${(100 * was).toFixed(1)}% to ${(100 * is).toFixed(1)}%`);
  };
  check('moves as the map has them', share(baseline.asMapped, baseline.arrived), share(now.asMapped, now.arrived));
  check('moves the route sent first (every walk)', share(baseline.predicted.sameFirstMove, baseline.predicted.scored), share(now.predicted.sameFirstMove, now.predicted.scored));
  check('moves on a cheapest way (every walk)', share(baseline.predicted.onACheapestWay, baseline.predicted.scored), share(now.predicted.onACheapestWay, now.predicted.scored));
  check('moves on a cheapest way (trips)', share(baseline.travel.onACheapestWay, baseline.travel.scored), share(now.travel.onACheapestWay, now.travel.scored));
  const noRouteWas = 1 - share(baseline.predicted.noRoute, baseline.predicted.scored);
  const noRouteNow = 1 - share(now.predicted.noRoute, now.predicted.scored);
  check('moves that have a route to the walk\'s end', noRouteWas, noRouteNow);
  return problems;
}
