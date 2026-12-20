/**
 * The graph a route is searched over. Pure types and constants: how a map becomes a `RouteGraph` is the caller's job (the game client builds
 * one over the published area pages, a test builds one from a table), and the search in `findRoute.ts` only asks it for one room at a time.
 *
 * The search never trusts a link the map is unsure of: an edge whose `state` is `unknown-target` or `conflict` is not traversed whatever the
 * graph builder did (classifier MAPID-06), and an edge of kind `shortcut` is honoured only when it leaves a start room (MAPID-07). An edge of kind
 * `typed` is an ordinary edge of its own room (cost 1, judged by the avoid rules like an exit) whose step sends a typed command (MAPID-13).
 */

import type { Direction, Door, LinkState, SubzoneKind } from '../schema.js';

/** The transport spells a shortcut can be. */
export const SHORTCUT_SPELLS = ['gate', 'portal', 'nexus'] as const;
export type ShortcutSpell = (typeof SHORTCUT_SPELLS)[number];

/** What using a shortcut means: the spell, a label for the panel and the exact line to send (kept byte for byte by the sender). */
export interface RouteShortcut {
  spell: ShortcutSpell;
  label: string;
  command: string;
  /** A second line that completes it (`enter portal`), also kept byte for byte. */
  then?: string;
}

export interface RouteEdge {
  to: string;
  /** The exit slot; `null` for a shortcut and for a typed exit. */
  dir: Direction | null;
  kind: 'exit' | 'shortcut' | 'typed';
  /** The line a `typed` edge sends (`enter tempest`), kept byte for byte by the sender. */
  command?: string;
  /** The map's evidence for the link. Absent means confirmed. `unknown-target` and `conflict` are never traversed. */
  state?: LinkState;
  /** The exit has a door, or a door recorded as locked. */
  door?: Door;
  /** Extra cost of this edge on top of the base cost, for a shortcut (the cost of casting). Exits cost 1. */
  cost?: number;
  shortcut?: RouteShortcut;
}

export interface RouteNode {
  id: string;
  areaId: string;
  /** Unknown is neutral: a rule matches only a kind that is known (RUNLOOP-10). */
  subzoneKind?: SubzoneKind;
  /** The terrain word the game sent for the room, when known. Unknown is neutral. */
  sector?: string;
  z?: number;
  edges: readonly RouteEdge[];
}

/** The part of an AbortSignal the search reads; this package has no DOM types, and a real AbortSignal fits. */
export interface RouteSignal {
  readonly aborted: boolean;
}

/** `unmapped`: the room is not on the map (not crossed). `error`: it could not be read. `limit`: the graph's own load cap was reached. */
export type RouteExpansion = { ok: true; node: RouteNode } | { ok: false; reason: 'unmapped' | 'error' | 'limit' };

export interface RouteGraph {
  /** One room with its exits. Called at most once per room by a search. */
  expand(roomId: string, signal?: RouteSignal): Promise<RouteExpansion>;
}

/** A shortcut offered from the start rooms only: where it lands and what it costs. */
export interface RouteShortcutEdge {
  to: string;
  cost: number;
  shortcut: RouteShortcut;
}

export interface RouteOptions {
  /** Terrain words the route must not cross (water, ocean, ...). A room with no sector is never matched. */
  avoidSectors?: readonly string[];
  /** Areas the route must not cross (kingdoms, dangerous areas). The areas of the start and goal rooms are exempt. */
  avoidAreas?: readonly string[];
  /** Subzone kinds the route must not cross (`maze`, `teleport`, `loop`). A room with no kind is never matched. */
  avoidSubzoneKinds?: readonly SubzoneKind[];
  /** Cross a locked door as if it could be opened. Off by default. */
  allowLocked?: boolean;
  /** Extra cost of an exit with a door. */
  doorCost?: number;
  /** Rooms the search may expand before it gives up with `limit`. */
  maxExpanded?: number;
  /** Areas of the goal rooms, which the avoid rule for areas does not apply to (the caller knows the destination's area). */
  goalAreas?: readonly string[];
  /**
   * Areas where every room is a goal, for a destination too big to list room by room (a continent). As with a listed goal, the room arrived in is
   * judged by no avoid rule.
   */
  goalWithin?: readonly string[];
  /** Shortcuts that leave the start rooms; the search offers them from there and nowhere else. */
  shortcuts?: readonly RouteShortcutEdge[];
}

export const ROUTE_LIMITS = {
  /** The whole published world holds about 24,000 rooms; a search past this is lost, not thorough. */
  maxExpanded: 60_000,
  doorCost: 3,
} as const;

/** One step of a found path: the edge taken from one room to the next. */
export interface RouteHop {
  from: string;
  to: string;
  edge: RouteEdge;
}

export interface RoutePath {
  start: string;
  goal: string;
  hops: RouteHop[];
}

/** What the search skipped on the way, so a caller can say why there is no route. Counts of expanded rooms and edges. */
export interface RouteSkips {
  /** Rooms reached but not crossed, by the avoid rule that matched. */
  sector: number;
  area: number;
  subzone: number;
  /** Exits with a locked door that were not used. */
  locked: number;
  /** Exits whose link the map is unsure of (`unknown-target`, `conflict`) that were not used. */
  unreliable: number;
}

export type RouteResult =
  | { ok: true; path: RoutePath; cost: number; expanded: number; skips: RouteSkips }
  | {
      ok: false;
      reason: 'no-route' | 'limit' | 'start-unmapped' | 'error' | 'aborted';
      expanded: number;
      skips: RouteSkips;
    };
