// apps/game-client/src/features/worldmap/route/questMaster.ts
//
// Finding the task master's room from the quest bot's own walk (features/questMasterPath.ts): the walk starts at the recall room, which the map does not
// know, so the recall room is learned from the player's own `recall` and the walk's directions are followed from it over the map.
//
//   recall tracker   a sent `recall` starts a short wait; the next arrival the locator is SURE of is the recall room (MAPID-02: an unsure place is
//                    never remembered; the room the player stood in when recall was sent is not it either, the game repeats a room after any command). The game's own answer to a `bind` ("You will now recall to this room.") makes the room the player stands in the
//                    recall room at once, when the locator is sure of it. A move sent first, a sent `bind`, a session that went down or another world
//                    forgets what was learned, and every later `recall` or bind replaces it, so a rebound recall point is picked up.
//   followDirections walks the list over the route graph one exit at a time; a link the map is unsure of is never crossed (MAPID-06) and a step with no
//                    such exit, or a room the map does not have, gives no room rather than a guess. Nothing is sent to the game.

import type { Direction, RouteGraph, RouteSignal } from '@shatteredarchive/shattered-maps-core';
import { subscribeSession } from '../../connection/sessionGate';
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import { classifyMovement } from '../../movement/classifyMovement';
import type { QuestMasterPath } from '../../questMasterPath';
import type { PositionService } from '../position/positionService';
import { createRoomTextBuffer } from '../position/roomTextBuffer';
import { isRecallBound } from './questLine';

/** How long after a sent `recall` an arrival still counts as the recall room. */
export const RECALL_WINDOW_MS = 15_000;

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

/**
 * The room reached by taking each direction in turn from `startRoomId`, or null when a step has no confirmed or likely exit that way, leads over a link the
 * map is unsure of, or is in a room the map does not have (or could not read).
 */
export async function followDirections(
  graph: RouteGraph,
  startRoomId: string,
  directions: readonly string[],
  signal?: RouteSignal,
): Promise<string | null> {
  let room = startRoomId;
  for (const step of directions) {
    const dir = SHORT[step.trim().toLowerCase()];
    if (dir === undefined) return null;
    const expanded = await graph.expand(room, signal);
    if (!expanded.ok) return null;
    const edge = expanded.node.edges.find(
      (e) => e.kind === 'exit' && e.dir === dir && e.state !== 'unknown-target' && e.state !== 'conflict',
    );
    if (edge === undefined) return null;
    room = edge.to;
  }
  return room;
}

/** Where the recall room is kept between page loads and logins, for the character in the game (see recallStore.ts). */
export interface RecallStore {
  /** The room kept for this world and the character in the game, or null (none kept, or no character in the game). */
  load(world: string): string | null;
  /** Keeps the room, or forgets it with null. Does nothing when no character is in the game. */
  save(world: string, roomId: string | null): void;
}

export interface RecallTrackerDeps {
  position: Pick<PositionService, 'onPlaced'>;
  /** Keeps what was learned between sessions: the recall room is the character's, and it does not change when the page is loaded again. */
  saved?: RecallStore;
  /** The world shown now: a room id of one world means nothing in another. */
  world: () => string;
  now?: () => number;
}

export interface RecallTracker {
  /** Starts listening; returns the release. */
  bind(): () => void;
  /** The room the character's last recall left them in, or null when not known (never recalled here, rebound, another world). A new session keeps what the character's earlier ones learned. */
  recallRoomId(): string | null;
}

const RECALL = /^recall$/i;
const BIND = /^bind(\s|$)/i;

export function createRecallTracker(deps: RecallTrackerDeps): RecallTracker {
  const now = deps.now ?? Date.now;
  /** A recall was sent and its arrival is awaited until this time. */
  let waitingUntil: number | null = null;
  let known: { roomId: string; world: string } | null = null;
  /** The room the locator was last sure of. */
  let here: string | null = null;
  /** The room the player stood in when the recall was sent: the game sends the room again after any command, and that is not the recall room. */
  let leftFrom: string | null = null;

  /** What was learned, in memory and (for the character in the game) kept for the next session. */
  function learn(roomId: string | null): void {
    known = roomId === null ? null : { roomId, world: deps.world() };
    deps.saved?.save(deps.world(), roomId);
  }

  /** The game said the recall point is this room: the one the player stands in, or nothing when the locator is not sure of it. */
  function onLine(line: string): void {
    if (!isRecallBound(line)) return;
    waitingUntil = null;
    learn(here);
  }

  function onSend(text: string): void {
    const line = text.trim();
    if (RECALL.test(line)) {
      waitingUntil = now() + RECALL_WINDOW_MS;
      leftFrom = here;
    } else if (BIND.test(line)) {
      // the recall point may be about to change: what was learned no longer says where recall leads
      waitingUntil = null;
      learn(null);
    } else if (waitingUntil !== null && classifyMovement(line).isMove) {
      waitingUntil = null;
    }
  }

  return {
    bind() {
      const buffer = createRoomTextBuffer();
      const stops = [
        ListenEvent<{ text?: string; fromUserScript?: boolean }>(
          'shatteredarchive:raw-data',
          (payload) => {
            if (payload?.fromUserScript) return;
            buffer.push(String(payload?.text ?? ''));
            buffer.take().forEach(onLine);
          },
          { key: 'route-recall::raw-data' },
        ),
        // the one point every line leaves by, typed or automatic (the bot also recalls)
        ListenEvent<{ text?: string }>(
          'shatteredarchive:command-sent',
          (payload) => onSend(String(payload?.text ?? '')),
          { key: 'route-recall::sent' },
        ),
        deps.position.onPlaced((location) => {
          here = location.status === 'located' && location.sure ? location.roomIds[0] : null;
          if (waitingUntil === null) return;
          if (now() > waitingUntil) {
            waitingUntil = null;
            return;
          }
          // the same room again is the game repeating it (or a recall that did not happen): keep waiting for the room recall leads to
          if (here === null || here === leftFrom) return;
          waitingUntil = null;
          learn(here);
        }),
        subscribeSession((change) => {
          if (change.state !== 'down') return;
          buffer.clear();
          waitingUntil = null;
          known = null;
          here = null;
        }),
      ];
      return () => {
        stops.forEach((stop) => stop());
        here = null;
      };
    },
    recallRoomId: () =>
      known !== null && known.world === deps.world() ? known.roomId : (deps.saved?.load(deps.world()) ?? null),
  };
}

export interface TaskMasterSources {
  /** The directions the quest bot walks from the recall room to the task master, when the bot has shared them. */
  path: () => QuestMasterPath | null;
  /** The room the character's last recall left them in, when known. */
  recallRoomId: () => string | null;
  /** The rooms where quests were given within the last 180 days. */
  givers: () => Promise<readonly string[]>;
  /** The route graph, or null when the map cannot be read. */
  graph: (signal: AbortSignal) => Promise<RouteGraph | null>;
}

/** The room the home's walk leads to from the recall room, or null when the walk, the recall room or the map does not give one. */
export async function findHomeTaskMaster(
  sources: Omit<TaskMasterSources, 'givers'>,
  signal: AbortSignal,
): Promise<string | null> {
  const path = sources.path();
  const recall = sources.recallRoomId();
  if (path === null || recall === null) return null;
  const graph = await sources.graph(signal);
  return graph === null ? null : followDirections(graph, recall, path.directions, signal);
}

export interface TaskMasterRooms {
  /** Every room a task master is known to be in: where quests were given, then the room the path leads to (when it was followed). No repeats. */
  roomIds: string[];
  /** The path the quest bot walks, to name in words when nothing else is known. */
  path: QuestMasterPath | null;
  /** The recall room is known (the path can be followed from it). */
  recallKnown: boolean;
}

/**
 * Every room a task master is known to be in. The rooms where quests were given come first and the path's room is added to them, never in their
 * place: a path that cannot be followed (E2) or a home the player never chose (E10) costs one goal, not the learned ones. Nothing is learned
 * here: the path's room is a guess and would otherwise confirm itself at every pickup (E15).
 */
export async function findTaskMasters(sources: TaskMasterSources, signal: AbortSignal): Promise<TaskMasterRooms> {
  const roomIds = [...(await sources.givers())];
  const path = sources.path();
  const recall = sources.recallRoomId();
  if (path !== null && recall !== null && !signal.aborted) {
    const graph = await sources.graph(signal);
    const found = graph === null ? null : await followDirections(graph, recall, path.directions, signal);
    if (found !== null && !roomIds.includes(found)) roomIds.push(found);
  }
  return { roomIds, path, recallKnown: recall !== null };
}
