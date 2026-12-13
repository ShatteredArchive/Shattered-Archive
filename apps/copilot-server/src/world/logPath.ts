import { type Direction, type Link, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';

/**
 * Case 2 of the navigation scenario (A67): the operator's logs already show the area, so Copilot derives a candidate path from them, walks it, and records what it
 * confirms and what it finds different. Pure: a walked layer in (one world's, built by `replay:world`; this file never names a world and never reads a log),
 * a path or a reason out. Nothing here sends a command.
 *
 * A log is a HYPOTHESIS, never the truth, and never complete (ED8): a room seen once is low confidence (ED9), a title that repeats on the path (a maze such as
 * "Amidst the Ruin") is flagged because the log cannot tell those rooms apart, an exit the logs never followed is named as unseen, and a disagreement found by
 * walking is a finding, not an error.
 */

export type PathFailure = 'anchor-unknown' | 'anchor-ambiguous';

export interface HypothesisStep {
  dir: Direction;
  fromId: string;
  toId: string;
  fromTitle: string;
  toTitle: string;
  /** 0 to 1: the link's own confidence, capped by how often the logs showed the room it leads to. */
  confidence: number;
  /** The logs show this title in more than one room: the step may be a different room than the log's. */
  repeatedTitle: boolean;
  /** Times the logs showed the destination room. */
  visits: number;
}

export interface UnseenExit {
  roomId: string;
  title: string;
  dir: Direction;
}

export type LogPath =
  /** A route from the anchor to a room of the target title. */
  | { kind: 'found'; steps: HypothesisStep[]; unseen: UnseenExit[]; targetRooms: number; confidence: number }
  /**
   * The logs show no way to the target (the target room is in them but not reachable from the anchor, or in none of them: `targetSeen`): these are the nearest
   * places they stop, where the explorer must take over.
   */
  | { kind: 'partial'; targetSeen: boolean; frontier: { roomId: string; title: string; dirs: Direction[]; steps: HypothesisStep[] }[] }
  | { kind: 'none'; reason: PathFailure };

const norm = (title: string): string => title.trim().replace(/\s+/g, ' ').toLowerCase();

export function allRooms(layer: MapFile): Room[] {
  return layer.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
}

/** How far a room seen this often can be trusted (ED9): once is low. */
export function visitConfidence(visits: number): number {
  if (visits >= 3) return 1;
  if (visits === 2) return 0.7;
  return 0.4;
}

interface Edge {
  link: Link;
  to: string;
}

function edgesOf(layer: MapFile): Map<string, Edge[]> {
  const out = new Map<string, Edge[]>();
  for (const link of layer.links) {
    // a conflict link says the logs disagree about where it leads: it is not a way to follow
    if (link.to === null || link.state === 'conflict' || link.state === 'unknown-target') continue;
    const list = out.get(link.from) ?? [];
    list.push({ link, to: link.to });
    out.set(link.from, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.link.dir.localeCompare(b.link.dir) || a.to.localeCompare(b.to));
  return out;
}

function stepOf(edge: Edge, byId: Map<string, Room>, titleCount: Map<string, number>): HypothesisStep {
  const from = byId.get(edge.link.from);
  const to = byId.get(edge.to);
  const visits = to?.baseline?.visits ?? 1;
  return {
    dir: edge.link.dir,
    fromId: edge.link.from,
    toId: edge.to,
    fromTitle: from?.title ?? '',
    toTitle: to?.title ?? '',
    confidence: Math.min(edge.link.confidence, visitConfidence(visits)),
    repeatedTitle: (titleCount.get(norm(to?.title ?? '')) ?? 0) > 1,
    visits,
  };
}

/** Breadth-first from `start`; every reachable room with the steps that reach it (shortest first, ties by direction then room id). */
function reach(edges: Map<string, Edge[]>, start: string, byId: Map<string, Room>, titleCount: Map<string, number>): Map<string, HypothesisStep[]> {
  const paths = new Map<string, HypothesisStep[]>([[start, []]]);
  const queue = [start];
  for (let i = 0; i < queue.length; i += 1) {
    const here = queue[i];
    for (const edge of edges.get(here) ?? []) {
      if (paths.has(edge.to)) continue;
      paths.set(edge.to, [...(paths.get(here) ?? []), stepOf(edge, byId, titleCount)]);
      queue.push(edge.to);
    }
  }
  return paths;
}

/** Exits a room showed that no log followed (an unknown target): places the logs never showed. */
function unseenOf(layer: MapFile, roomId: string, byId: Map<string, Room>): UnseenExit[] {
  const room = byId.get(roomId);
  if (!room) return [];
  const unseen: UnseenExit[] = [];
  for (const link of layer.links) {
    if (link.from === roomId && (link.to === null || link.state === 'unknown-target')) unseen.push({ roomId, title: room.title, dir: link.dir });
  }
  return unseen.sort((a, b) => a.dir.localeCompare(b.dir));
}

const FRONTIER_LIMIT = 5;

/**
 * The route from the room titled `anchorTitle` to the nearest room titled `targetTitle` in `layer`. A title that appears in several rooms is not guessed: an anchor
 * that is ambiguous fails (the caller must say which room it stands in), a target that repeats is searched for the nearest one and `targetRooms` says how many there are.
 */
export function findLogPath(layer: MapFile, anchorTitle: string, targetTitle: string): LogPath {
  const rooms = allRooms(layer);
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const titleCount = new Map<string, number>();
  for (const r of rooms) titleCount.set(norm(r.title), (titleCount.get(norm(r.title)) ?? 0) + 1);

  const anchors = rooms.filter((r) => norm(r.title) === norm(anchorTitle));
  if (anchors.length === 0) return { kind: 'none', reason: 'anchor-unknown' };
  if (anchors.length > 1) return { kind: 'none', reason: 'anchor-ambiguous' };
  const targets = rooms.filter((r) => norm(r.title) === norm(targetTitle));

  const edges = edgesOf(layer);
  const paths = reach(edges, anchors[0].id, byId, titleCount);
  const hits = targets.filter((t) => paths.has(t.id)).sort((a, b) => (paths.get(a.id)?.length ?? 0) - (paths.get(b.id)?.length ?? 0) || a.id.localeCompare(b.id));
  if (hits.length > 0) {
    const steps = paths.get(hits[0].id) ?? [];
    const onPath = [anchors[0].id, ...steps.map((s) => s.toId)];
    return {
      kind: 'found',
      steps,
      unseen: onPath.flatMap((id) => unseenOf(layer, id, byId)),
      targetRooms: targets.length,
      confidence: steps.reduce((least, s) => Math.min(least, s.confidence), 1),
    };
  }

  // the logs never reached the target: the places they stop short are where the explorer takes over
  const frontier = [...paths.entries()]
    .map(([id, steps]) => ({ roomId: id, title: byId.get(id)?.title ?? '', dirs: unseenOf(layer, id, byId).map((u) => u.dir), steps }))
    .filter((f) => f.dirs.length > 0)
    .sort((a, b) => a.steps.length - b.steps.length || a.roomId.localeCompare(b.roomId))
    .slice(0, FRONTIER_LIMIT);
  return { kind: 'partial', targetSeen: targets.length > 0, frontier };
}

// ----------------------------------------------------------------------------------------------------------------------------------- confirming

/** What the walker sees on arriving at a step's destination. */
export interface ObservedRoom {
  title: string;
  exits: readonly Direction[];
  /** The titles the game's `exit` command named for each exit, when it was asked. */
  exitTitles?: Partial<Record<Direction, string>>;
}

export type Difference =
  /** The room is not the one the log said. */
  | { kind: 'title'; expected: string; seen: string }
  /** The log showed an exit this room no longer has. */
  | { kind: 'exit-gone'; dir: Direction }
  /** The room has an exit the log never showed. */
  | { kind: 'exit-new'; dir: Direction }
  /** The exit leads somewhere other than the log said, by the `exit` command's own words. */
  | { kind: 'exit-target'; dir: Direction; expected: string; seen: string };

export interface Finding {
  step: number;
  roomId: string;
  differences: Difference[];
}

export interface Confirmation {
  path: readonly HypothesisStep[];
  /** Steps walked and agreeing with the log. */
  confirmed: readonly number[];
  /** Steps whose room disagreed with the log: findings, never errors. */
  findings: readonly Finding[];
}

export function startConfirmation(path: readonly HypothesisStep[]): Confirmation {
  return { path, confirmed: [], findings: [] };
}

/**
 * Compares what was seen at step `index` (the destination room) with what the logs said, by title, exits and the `exit` command's target titles. No difference:
 * the step is confirmed. Any difference: a finding, and the path is no longer to be trusted past it (see `nextHypothesisStep`). The input is not changed.
 */
export function confirmStep(confirmation: Confirmation, layer: MapFile, index: number, observed: ObservedRoom): Confirmation {
  const step = confirmation.path[index];
  if (!step) return confirmation;
  const rooms = allRooms(layer);
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const expected = byId.get(step.toId);
  const differences: Difference[] = [];

  if (norm(observed.title) !== norm(step.toTitle)) differences.push({ kind: 'title', expected: step.toTitle, seen: observed.title });
  else if (expected) {
    const known = new Map<Direction, Link>();
    for (const link of layer.links) if (link.from === expected.id) known.set(link.dir, link);
    for (const dir of known.keys()) if (!observed.exits.includes(dir)) differences.push({ kind: 'exit-gone', dir });
    for (const dir of observed.exits) if (!known.has(dir)) differences.push({ kind: 'exit-new', dir });
    for (const [dir, seen] of Object.entries(observed.exitTitles ?? {}) as [Direction, string][]) {
      const link = known.get(dir);
      const target = link?.to ? byId.get(link.to) : undefined;
      if (target && norm(target.title) !== norm(seen)) differences.push({ kind: 'exit-target', dir, expected: target.title, seen });
    }
  }
  if (differences.length === 0) return { ...confirmation, confirmed: [...confirmation.confirmed, index] };
  return { ...confirmation, findings: [...confirmation.findings, { step: index, roomId: step.toId, differences }] };
}

export type NextHypothesis =
  | { kind: 'move'; dir: Direction; step: number }
  /** Every step was walked and agreed: the target is reached. */
  | { kind: 'arrived' }
  /** A step disagreed with the log: the path is no longer a guide from here, the explorer takes over. */
  | { kind: 'diverged'; finding: Finding };

/** The next move of the path after the steps confirmed so far, or why to stop following it. */
export function nextHypothesisStep(confirmation: Confirmation): NextHypothesis {
  const latest = confirmation.findings.at(-1);
  if (latest) return { kind: 'diverged', finding: latest };
  const index = confirmation.confirmed.length;
  const step = confirmation.path[index];
  return step ? { kind: 'move', dir: step.dir, step: index } : { kind: 'arrived' };
}
