// apps/game-client/src/features/questing/pathCheck.ts
//
// Follows one of the quest tool's walks (a list of commands such as the way from the recall room to the task master) over the map, one step at
// a time, and says where the map cannot follow it. Nothing is sent to the game. A direction step needs an exit of that direction in the room
// the walk has reached; a step that is not a move (a spell, `open south`, a purchase) is listed and skipped; an `enter ...` step is a typed exit
// the graph must hold. A link the map is unsure of is a break (MAPID-06); one it only thinks likely is counted and followed.

import type { Direction, RouteGraph, RouteSignal } from '@shatteredarchive/shattered-maps-core';

const SHORT: Readonly<Record<string, Direction>> = {
  n: 'N',
  ne: 'NE',
  e: 'E',
  se: 'SE',
  s: 'S',
  sw: 'SW',
  w: 'W',
  nw: 'NW',
  u: 'U',
  d: 'D',
};

export type StepCheck =
  /** The step was followed to `to`; `sure` is false when the link is only likely. */
  | { kind: 'moved'; step: string; to: string; sure: boolean }
  /** Not a move: nothing to follow on the map. */
  | { kind: 'skipped'; step: string }
  /** The map cannot follow the step from `from`. */
  | { kind: 'break'; step: string; from: string; reason: 'no-exit' | 'unsure-link' | 'unmapped' | 'unreadable' };

export interface PathCheck {
  steps: StepCheck[];
  /** The index of the first step the map could not follow, or null when all could be. */
  firstBreak: number | null;
  /** The room reached after the last followed step (the start when none moved). */
  end: string;
  moves: number;
  skipped: number;
  /** Followed links the map only thinks likely. */
  unsure: number;
}

/** Follows `steps` from `startRoomId`; stops at the first step the map cannot follow, so `end` is the last room it did reach. */
export async function checkPath(
  graph: RouteGraph,
  startRoomId: string,
  steps: readonly string[],
  signal?: RouteSignal,
): Promise<PathCheck> {
  const out: StepCheck[] = [];
  let room = startRoomId;
  let moves = 0;
  let skipped = 0;
  let unsure = 0;
  let firstBreak: number | null = null;

  for (const raw of steps) {
    const step = raw.trim();
    const lower = step.toLowerCase();
    const dir = SHORT[lower];
    const typed = lower.startsWith('enter ');
    if (dir === undefined && !typed) {
      out.push({ kind: 'skipped', step });
      skipped++;
      continue;
    }
    const expanded = await graph.expand(room, signal);
    if (!expanded.ok) {
      out.push({
        kind: 'break',
        step,
        from: room,
        reason: expanded.reason === 'unmapped' ? 'unmapped' : 'unreadable',
      });
      firstBreak = out.length - 1;
      break;
    }
    const candidates = expanded.node.edges.filter((e) =>
      typed ? e.kind === 'typed' && e.command?.toLowerCase() === lower : e.kind === 'exit' && e.dir === dir,
    );
    const edge = candidates.find((e) => e.state !== 'unknown-target' && e.state !== 'conflict');
    if (edge === undefined) {
      out.push({ kind: 'break', step, from: room, reason: candidates.length > 0 ? 'unsure-link' : 'no-exit' });
      firstBreak = out.length - 1;
      break;
    }
    const sure = edge.state === undefined || edge.state === 'confirmed';
    if (!sure) unsure++;
    room = edge.to;
    moves++;
    out.push({ kind: 'moved', step, to: room, sure });
  }

  return { steps: out, firstBreak, end: room, moves, skipped, unsure };
}

/** One line for a result: "18 moves followed, 2 not moves, all links confirmed" or where it broke. */
export function describePathCheck(check: PathCheck): string {
  if (check.firstBreak !== null) {
    const stop = check.steps[check.firstBreak];
    const why =
      stop.kind === 'break'
        ? {
            'no-exit': 'the room has no such exit',
            'unsure-link': 'the map is not sure where that exit leads',
            unmapped: 'the room is not on the map',
            unreadable: 'the map could not be read',
          }[stop.reason]
        : '';
    return `Stops at step ${check.firstBreak + 1} ("${stop.step}"): ${why}. ${check.moves} move(s) were followed before it.`;
  }
  const parts = [`${check.moves} move(s) followed`];
  if (check.skipped > 0) parts.push(`${check.skipped} step(s) that are not moves`);
  parts.push(check.unsure > 0 ? `${check.unsure} link(s) the map only thinks likely` : 'every link confirmed');
  return parts.join(', ');
}
