import { areaFact, areasOf, creatureFact, creaturesInRoom } from './archiveFacts.js';
import type { Lookup } from './router.js';

export interface HttpLookupOptions {
  /** The archive's base URL, for example `https://shatteredarchive.com`. */
  baseUrl: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

const MAX_FACTS = 3;
/** How many search results are read to find the rooms of exactly this title. */
const ROOM_SEARCH_LIMIT = 50;

/**
 * Lookups against the archive's public agent API (read-only JSON), for the room the character stands in: `fighting` gets the creatures
 * recorded in a room of that title, `world` the same creatures (their level decides what is safe) and the areas those rooms belong to. `interaction` and `things` have none yet. Any failure (a
 * timeout, a bad answer) is "no facts": the producer then works from the log alone.
 */
export function httpLookup(options: HttpLookupOptions): Lookup {
  const doFetch = options.fetch ?? fetch;
  const base = options.baseUrl.replace(/\/+$/, '');
  return async (sphere, situation, signal) => {
    const room = situation.game.room?.name;
    if ((sphere !== 'world' && sphere !== 'fighting') || room === undefined) return [];
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 5000);
    const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const get = async (path: string): Promise<unknown> => {
      const res = await doFetch(`${base}${path}`, { signal: both });
      return res.ok ? res.json() : undefined;
    };
    try {
      const here = creaturesInRoom(await get(`/api/agent/bestiary?q=${encodeURIComponent(room)}&limit=${ROOM_SEARCH_LIMIT}`), room);
      const facts = here.slice(0, MAX_FACTS).map(creatureFact);
      if (sphere === 'fighting') return facts;
      for (const name of areasOf(here).slice(0, MAX_FACTS)) {
        // without the area record the area's name is still a fact
        const reply = await get(`/api/agent/areas?q=${encodeURIComponent(name)}&limit=${ROOM_SEARCH_LIMIT}`).catch(() => undefined);
        facts.push(areaFact(name, reply));
      }
      return facts;
    } catch {
      return [];
    }
  };
}
