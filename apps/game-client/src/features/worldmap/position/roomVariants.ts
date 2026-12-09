// apps/game-client/src/features/worldmap/position/roomVariants.ts
//
// The other exit lists each room has shown: `variant|<world>|<room>` -> { v: 1, exits: [{ mask, n, days, last }] }, in the page's "mine"
// store. How they are counted and weighed is the core's rule (locate/variants.ts), which the replay uses too. Written only by the map
// session, for a room that was the only one fitting what the game showed. Read once per world into memory, because the locator is given them
// synchronously. A store that cannot be read or written never stops the map: what was seen is then only remembered for this page.

import { seeVariant, variantsFor, type ExitSighting } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';

export const VARIANT_PREFIX = 'variant|';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface StoredRoom {
  v: number;
  exits: ExitSighting[];
}

/** The exit lists of one world's rooms. */
export interface WorldRoomVariants {
  /** Reads what is stored, once; safe to call before every use. A failed read is tried again next time. */
  load(): Promise<void>;
  /** What the locator is told about a room on this day; nothing for a room that has shown no other list. */
  get(room: string, today: string): { mask: number; weight: number }[] | undefined;
  see(room: string, mask: number, today: string): void;
  /** Throws away everything seen in this world. */
  forget(): Promise<void>;
}

function isSighting(value: unknown): value is ExitSighting {
  const s = value as Partial<ExitSighting> | null;
  return (
    typeof s === 'object' &&
    s !== null &&
    Number.isInteger(s.mask) &&
    Number.isInteger(s.n) &&
    Array.isArray(s.days) &&
    s.days.every((day) => typeof day === 'string' && DAY.test(day)) &&
    typeof s.last === 'string' &&
    DAY.test(s.last)
  );
}

/** What a stored row holds, without the parts that are damaged; fields a later version added are kept. */
function readRoom(value: unknown): StoredRoom | null {
  const row = value as Partial<StoredRoom> | null;
  if (typeof row !== 'object' || row === null || !Array.isArray(row.exits)) return null;
  const exits = row.exits.filter(isSighting);
  return exits.length === 0 ? null : { ...row, v: 1, exits };
}

export function createRoomVariants(kv: KvStore, world: string): WorldRoomVariants {
  const prefix = `${VARIANT_PREFIX}${world}|`;
  const rooms = new Map<string, StoredRoom>();
  let loading: Promise<void> | null = null;
  /** Nothing is written before the stored rows are in memory: a new count must never replace an older, longer one. */
  let loaded = false;
  const warned = new Set<string>();

  function warn(what: string): void {
    if (warned.has(what)) return;
    warned.add(what);
    console.warn(`[worldMap] what rooms have shown could not be ${what}`);
  }

  async function read(): Promise<void> {
    const keys = (await kv.keys()).filter((key) => key.startsWith(prefix));
    for (const key of keys) {
      const row = readRoom(await kv.get<unknown>(key));
      const room = key.slice(prefix.length);
      // seen on this page before the read finished: what is stored is older and fuller, so the new list is added to it
      const early = rooms.get(room);
      if (!row) continue;
      for (const sighting of early?.exits ?? []) row.exits = seeVariant(row.exits, sighting.mask, sighting.last);
      rooms.set(room, row);
    }
    loaded = true;
  }

  return {
    load() {
      loading ??= read().catch(() => {
        loading = null;
        warn('read');
      });
      return loading;
    },
    get(room, today) {
      const row = rooms.get(room);
      return row && variantsFor(row.exits, today);
    },
    see(room, mask, today) {
      const old = rooms.get(room);
      const row: StoredRoom = { ...old, v: 1, exits: seeVariant(old?.exits ?? [], mask, today) };
      rooms.set(room, row);
      if (loaded) kv.set(prefix + room, row).catch(() => warn('saved'));
    },
    async forget() {
      rooms.clear();
      try {
        const keys = (await kv.keys()).filter((key) => key.startsWith(prefix));
        for (const key of keys) await kv.delete(key);
      } catch {
        warn('removed');
      }
    },
  };
}
