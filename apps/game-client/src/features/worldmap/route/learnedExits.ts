// apps/game-client/src/features/worldmap/route/learnedExits.ts
//
// The exits the map lists that the game refused ("Alas, you cannot go that way."), kept between sessions: `blocked|<world>` -> { v: 1, items: [{ room,
// dir, at }] }. Without this every session walks into the same phantom exit again and searches around it afresh. An entry fades after 30 days (a map the
// owner corrected no longer lists the exit, so a stale entry is harmless, but one the game later allows must not block for ever) and at most 200 are
// kept, the oldest dropped first. A store that cannot be read or written never stops the map: the exits are then only remembered for this page.

import type { KvStore } from '../../autoleveling/autoleveling-idb';

export const LEARNED_EXIT_DAYS = 30;
export const MAX_LEARNED_EXITS = 200;
const DAY_MS = 86_400_000;

interface Item {
  room: string;
  /** Lower case, as the route service keeps it. */
  dir: string;
  /** When it was last seen refused (ms). */
  at: number;
}

export interface LearnedExits {
  /** The refused exits still believed: room id to the directions. Empty when nothing is stored or the store fails. */
  load(): Promise<Map<string, Set<string>>>;
  /** Remembers a refusal (or renews one already kept). */
  add(roomId: string, dir: string): Promise<void>;
}

function isItem(value: unknown): value is Item {
  const v = value as Partial<Item> | null;
  return typeof v === 'object' && v !== null && typeof v.room === 'string' && typeof v.dir === 'string' && typeof v.at === 'number' && Number.isFinite(v.at);
}

export function createLearnedExits(store: KvStore, world: string, now: () => number = Date.now): LearnedExits {
  const key = `blocked|${world}`;

  async function read(): Promise<Item[]> {
    try {
      const stored = await store.get<{ v?: number; items?: unknown }>(key);
      if (stored === null || stored.v !== 1 || !Array.isArray(stored.items)) return [];
      const cutoff = now() - LEARNED_EXIT_DAYS * DAY_MS;
      return stored.items.filter(isItem).filter((item) => item.at >= cutoff);
    } catch {
      return [];
    }
  }

  return {
    async load() {
      const map = new Map<string, Set<string>>();
      for (const { room, dir } of await read()) {
        const dirs = map.get(room) ?? new Set<string>();
        dirs.add(dir);
        map.set(room, dirs);
      }
      return map;
    },
    async add(roomId, dir) {
      const wanted = dir.trim().toLowerCase();
      if (roomId === '' || wanted === '') return;
      const kept = (await read()).filter((item) => !(item.room === roomId && item.dir === wanted));
      kept.push({ room: roomId, dir: wanted, at: now() });
      try {
        await store.set(key, { v: 1, items: kept.slice(-MAX_LEARNED_EXITS) });
      } catch {
        // kept for this page only
      }
    },
  };
}
