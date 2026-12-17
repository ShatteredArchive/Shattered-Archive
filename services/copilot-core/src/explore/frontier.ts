// services/copilot-core/src/explore/frontier.ts
//
// What to walk next in a place nobody has mapped. Pure: a small graph of what has been seen (rooms, the exits each showed, where an exit was found to
// lead), the room the walker is in, how much of the budget is spent, and the walker's health; out comes ONE step (a move toward the nearest unexplored
// exit, or a stop with the reason). Nothing here sends a command: the caller turns a `move` into an ordinary suggestion, which goes through every gate
// (approve, correct, reject, the hard floor, the fight gate). The package has no dependency on the map package, so the graph is its own small type and
// the caller adapts its personal layer to it.

export const DIRS = ['N', 'E', 'S', 'W', 'U', 'D', 'NE', 'SE', 'SW', 'NW'] as const;
export type Dir = (typeof DIRS)[number];

export const OPPOSITE: Readonly<Record<Dir, Dir>> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
  U: 'D',
  D: 'U',
  NE: 'SW',
  SW: 'NE',
  NW: 'SE',
  SE: 'NW',
};

export interface ExploreRoom {
  id: string;
  title: string;
  /** The exits the room showed. */
  exits: readonly Dir[];
}

export interface ExploreGraph {
  rooms: ReadonlyMap<string, ExploreRoom>;
  /** `from|dir` -> the room that exit was walked to. An exit with no entry has not been walked. */
  walked: ReadonlyMap<string, string>;
  /** `from|dir` the game refused ("Alas, you cannot go that way", a locked door): never tried again. */
  refused?: ReadonlySet<string>;
}

export const edgeKey = (from: string, dir: Dir): string => `${from}|${dir}`;

export interface ExploreState {
  /** Times each room has been entered. */
  visits: ReadonlyMap<string, number>;
  /** Steps taken in this exploration. */
  steps: number;
}

export interface ExploreLimits {
  /** Stop after this many steps. */
  maxSteps: number;
  /** Stop when the walker has entered one room more than this many times (a loop the room identities cannot tell apart). */
  maxVisits: number;
  /** Stop below this fraction of health (0..1). */
  minHpFraction: number;
}

export const DEFAULT_LIMITS: Readonly<ExploreLimits> = { maxSteps: 150, maxVisits: 4, minHpFraction: 0.5 };

export interface ExploreVitals {
  hp: number;
  maxHp: number;
  /** A fight is on: the fight gate owns the next command, the explorer proposes nothing. */
  inFight: boolean;
}

export type StopReason = 'fight' | 'low-hp' | 'step-cap' | 'revisit-cap';

export type NextStep =
  /** Walk `dir` now. `toward` is the room with the unexplored exit; `path` is every move to reach it (the first is `dir`). */
  | { kind: 'move'; dir: Dir; reason: 'unexplored' | 'backtrack'; toward: string; path: Dir[] }
  /** Every reachable exit has been walked or refused. */
  | { kind: 'done' }
  | { kind: 'stop'; reason: StopReason };

function unexplored(graph: ExploreGraph, room: ExploreRoom): Dir[] {
  return DIRS.filter((d) => room.exits.includes(d) && !graph.walked.has(edgeKey(room.id, d)) && !graph.refused?.has(edgeKey(room.id, d)));
}

/** The nearest room (fewest moves, ties by room id) that has an unexplored exit, with the moves that reach it. Walked exits are followed both ways. */
function nearestFrontier(graph: ExploreGraph, here: string): { room: ExploreRoom; path: Dir[] } | null {
  const start = graph.rooms.get(here);
  if (!start) return null;
  const seen = new Set<string>([here]);
  let layer: { room: ExploreRoom; path: Dir[] }[] = [{ room: start, path: [] }];
  while (layer.length > 0) {
    const hits: { room: ExploreRoom; path: Dir[] }[] = [];
    const next: { room: ExploreRoom; path: Dir[] }[] = [];
    for (const node of layer) {
      if (unexplored(graph, node.room).length > 0) hits.push(node);
      for (const d of DIRS) {
        const to = graph.walked.get(edgeKey(node.room.id, d));
        const target = to === undefined ? undefined : graph.rooms.get(to);
        if (target && !seen.has(target.id)) {
          seen.add(target.id);
          next.push({ room: target, path: [...node.path, d] });
        }
      }
    }
    if (hits.length > 0) return hits.sort((x, y) => x.room.id.localeCompare(y.room.id))[0];
    layer = next;
  }
  return null;
}

/** One step of the exploration. See the stop rules: a fight and low health hand over before anything else; then the caps; then the frontier. */
export function nextStep(
  graph: ExploreGraph,
  here: string,
  state: ExploreState,
  vitals: ExploreVitals,
  limits: Readonly<ExploreLimits> = DEFAULT_LIMITS,
): NextStep {
  if (vitals.inFight) return { kind: 'stop', reason: 'fight' };
  if (vitals.maxHp > 0 && vitals.hp / vitals.maxHp < limits.minHpFraction) return { kind: 'stop', reason: 'low-hp' };
  if (state.steps >= limits.maxSteps) return { kind: 'stop', reason: 'step-cap' };
  if ((state.visits.get(here) ?? 0) > limits.maxVisits) return { kind: 'stop', reason: 'revisit-cap' };
  const found = nearestFrontier(graph, here);
  if (!found) return { kind: 'done' };
  if (found.path.length === 0) {
    const dir = unexplored(graph, found.room)[0];
    return { kind: 'move', dir, reason: 'unexplored', toward: found.room.id, path: [dir] };
  }
  return { kind: 'move', dir: found.path[0], reason: 'backtrack', toward: found.room.id, path: found.path };
}

/** The state after entering `roomId` (one more step and one more visit); the input is not changed. */
export function enter(state: ExploreState, roomId: string): ExploreState {
  const visits = new Map(state.visits);
  visits.set(roomId, (visits.get(roomId) ?? 0) + 1);
  return { visits, steps: state.steps + 1 };
}
