/**
 * A found path as steps a client can show or send: the direction, the word the game takes for it, whether a door is on the way, whether the
 * step changes floor, and the shortcut when the step is one. A typed exit has no direction and sends its own command. Pure.
 */

import type { Direction, Door, LinkState } from '../schema.js';
import type { RoutePath, RouteShortcut } from './graph.js';

/** The command word the game takes for each exit slot. */
export const DIRECTION_COMMANDS: Readonly<Record<Direction, string>> = {
  N: 'n',
  NE: 'ne',
  E: 'e',
  SE: 'se',
  S: 's',
  SW: 'sw',
  W: 'w',
  NW: 'nw',
  U: 'u',
  D: 'd',
};

export interface RouteStep {
  from: string;
  to: string;
  /** `null` for a shortcut and for a typed exit. */
  dir: Direction | null;
  /** The line to send: a direction word, the shortcut's own command, or the typed exit's command. */
  command: string;
  /** A door on this exit: open it first (a `locked` one only appears when the route was allowed to cross it). */
  door: Door | null;
  /** The step goes up or down. */
  floorChange: 'up' | 'down' | null;
  shortcut: RouteShortcut | null;
  /** For a typed exit only, the map's evidence for the link (a candidate was seen to work but is not confirmed). Absent for every other step. */
  typedState?: LinkState;
}

export function routeSteps(path: RoutePath): RouteStep[] {
  return path.hops.map(({ from, to, edge }) => {
    const dir = edge.dir;
    return {
      from,
      to,
      dir,
      command: edge.shortcut ? edge.shortcut.command : (edge.command ?? (dir === null ? '' : DIRECTION_COMMANDS[dir])),
      door: edge.door ?? null,
      floorChange: dir === 'U' ? 'up' : dir === 'D' ? 'down' : null,
      shortcut: edge.shortcut ?? null,
      ...(edge.kind === 'typed' && edge.state !== undefined ? { typedState: edge.state } : {}),
    };
  });
}
