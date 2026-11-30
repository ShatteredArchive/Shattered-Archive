// apps/game-client/src/features/worldmap/position/learnedLinks.ts
//
// Where the player's own walking showed an exit to lead: `learned|<world>|<room>|<direction>` -> room id, in the page's "mine" store.
// Written only by the map session, between two positions it was sure of. Read once per world into memory, because the locator looks links
// up synchronously. A store that cannot be read or written never stops the map: the links are then only remembered for this page.

import type { Direction } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';

export const LEARNED_PREFIX = 'learned|';

/** The learned links of one world. */
export interface WorldLearnedLinks {
  /** Reads what is stored, once; safe to call before every use. A failed read is tried again next time. */
  load(): Promise<void>;
  get(from: string, dir: Direction): string | undefined;
  set(from: string, dir: Direction, to: string): void;
  remove(from: string, dir: Direction): void;
}

export function createLearnedLinks(kv: KvStore, world: string): WorldLearnedLinks {
  const prefix = `${LEARNED_PREFIX}${world}|`;
  const links = new Map<string, string>();
  /** Changed since the page started: what is stored must not overwrite these when it is read later. */
  const touched = new Set<string>();
  let loading: Promise<void> | null = null;

  const write = (job: () => Promise<void>): void => {
    job().catch(() => console.warn('[worldMap] a learned link could not be saved'));
  };

  async function read(): Promise<void> {
    const keys = (await kv.keys()).filter((key) => key.startsWith(prefix));
    for (const key of keys) {
      const name = key.slice(prefix.length);
      const to = await kv.get<unknown>(key);
      if (typeof to === 'string' && !touched.has(name)) links.set(name, to);
    }
  }

  return {
    load() {
      loading ??= read().catch(() => {
        loading = null;
        console.warn('[worldMap] learned links could not be read');
      });
      return loading;
    },
    get: (from, dir) => links.get(`${from}|${dir}`),
    set(from, dir, to) {
      const name = `${from}|${dir}`;
      touched.add(name);
      if (links.get(name) === to) return;
      links.set(name, to);
      write(() => kv.set(prefix + name, to));
    },
    remove(from, dir) {
      const name = `${from}|${dir}`;
      touched.add(name);
      if (!links.delete(name)) return;
      write(() => kv.delete(prefix + name));
    },
  };
}
