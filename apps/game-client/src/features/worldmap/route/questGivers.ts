// apps/game-client/src/features/worldmap/route/questGivers.ts
//
// Where quests have been given: the rooms in which a quest master spoke a quest to the player. There are several task masters and the nearest one is the way
// back, so the route guide keeps this list (per world, in this browser only, never logged or synced) and sets every usable room as a goal; the route takes
// the nearest. A room is learned only when the quest master's own speech arrives while the locator is SURE of the position (MAPID-02), and whether or not
// "guide me" is on. Nothing here sends to the game.

import type { KvStore } from '../../autoleveling/autoleveling-idb';
import { subscribeSession } from '../../connection/sessionGate';
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import type { PositionService } from '../position/positionService';
import { createRoomTextBuffer } from '../position/roomTextBuffer';
import { isQuestGiven } from './questLine';

export interface QuestGiver {
  roomId: string;
  /** How many quests were given here. */
  count: number;
  /** When the last one was given (ms since the epoch). */
  lastSeen: number;
}

/** The list keeps this many rooms: the one with the fewest quests (then the one given longest ago) leaves first. */
export const MAX_GIVERS = 20;
/** A room whose last quest was longer ago than this is kept but not used as a goal: the quest master may have moved. */
export const USABLE_DAYS = 180;
const DAY_MS = 86_400_000;

export interface QuestGiverStore {
  /** Every valid entry of the world, usable or not. */
  list(world: string): Promise<QuestGiver[]>;
  /** The entries seen within the last 180 days. */
  usable(world: string, now?: number): Promise<QuestGiver[]>;
  /** A quest was given in this room: raises its count and date, or adds it. */
  learn(world: string, roomId: string, now?: number): Promise<void>;
  subscribe(listener: () => void): () => void;
}

function isGiver(value: unknown): value is QuestGiver {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.roomId === 'string' &&
    r.roomId !== '' &&
    Number.isInteger(r.count) &&
    (r.count as number) >= 1 &&
    Number.isFinite(r.lastSeen)
  );
}

export function createQuestGiverStore(kv: KvStore): QuestGiverStore {
  const listeners = new Set<() => void>();
  /** Writes wait for each other: two read-then-write jobs at once would drop one entry. */
  let queue: Promise<unknown> = Promise.resolve();
  const keyOf = (world: string): string => `quest-givers:v1:${world}`;

  async function read(world: string): Promise<QuestGiver[]> {
    const stored = await kv.get<unknown>(keyOf(world));
    if (!Array.isArray(stored)) return [];
    // a damaged row is left out, and a room listed twice counts once (the first)
    const seen = new Set<string>();
    return stored.filter(isGiver).filter((g) => {
      if (seen.has(g.roomId)) return false;
      seen.add(g.roomId);
      return true;
    });
  }

  return {
    list: (world) => read(world),
    async usable(world, now = Date.now()) {
      return (await read(world)).filter((g) => now - g.lastSeen <= USABLE_DAYS * DAY_MS);
    },
    learn(world, roomId, now = Date.now()) {
      const job = queue.then(async () => {
        if (roomId === '') return;
        const all = await read(world);
        const before = all.find((g) => g.roomId === roomId);
        const entry: QuestGiver = { roomId, count: (before?.count ?? 0) + 1, lastSeen: now };
        let next = [...all.filter((g) => g.roomId !== roomId), entry];
        if (next.length > MAX_GIVERS) {
          // the room just learned is never the one dropped
          const others = next.filter((g) => g !== entry).sort((a, b) => a.count - b.count || a.lastSeen - b.lastSeen);
          const drop = others[0];
          next = next.filter((g) => g !== drop);
        }
        await kv.set(keyOf(world), next);
        listeners.forEach((listener) => listener());
      });
      queue = job.catch(() => undefined);
      return job;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** A quest is spoken in two lines a moment apart (the stolen item, then the place): both are one giving. */
export const SAME_GIVING_MS = 5_000;

export interface QuestGiverLearnerDeps {
  store: Pick<QuestGiverStore, 'learn'>;
  position: Pick<PositionService, 'onPlaced'>;
  /** The world shown now: a room id of one world means nothing in another. */
  world: () => string;
  now?: () => number;
}

export interface QuestGiverLearner {
  /** Starts listening; returns the release. */
  bind(): () => void;
  /** Resolves when the last giving seen has been written. */
  whenSettled(): Promise<void>;
}

export function createQuestGiverLearner(deps: QuestGiverLearnerDeps): QuestGiverLearner {
  const now = deps.now ?? Date.now;
  /** The room the locator was last sure of, and the world it was in. */
  let here: { roomId: string; world: string } | null = null;
  let running: Promise<void> = Promise.resolve();
  /** When the last giving was counted, and in which room. */
  let last: { roomId: string; world: string; at: number } | null = null;

  function onLine(line: string): void {
    if (!isQuestGiven(line)) return;
    const world = deps.world();
    if (here === null || here.world !== world) return;
    const at = now();
    if (last !== null && last.roomId === here.roomId && last.world === world && at - last.at < SAME_GIVING_MS) return;
    last = { roomId: here.roomId, world, at };
    running = deps.store.learn(world, here.roomId, at).catch(() => undefined);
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
          { key: 'route-givers::raw-data' },
        ),
        deps.position.onPlaced((location) => {
          here =
            location.status === 'located' && location.sure
              ? { roomId: location.roomIds[0], world: deps.world() }
              : null;
        }),
        subscribeSession((change) => {
          if (change.state !== 'down') return;
          buffer.clear();
          here = null;
          last = null;
        }),
      ];
      return () => {
        stops.forEach((stop) => stop());
        here = null;
        last = null;
      };
    },
    whenSettled: () => running,
  };
}
