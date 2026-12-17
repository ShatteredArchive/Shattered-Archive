// apps/game-client/src/features/worldmap/position/learnedLinks.ts
//
// Where the player's own walking showed an exit to lead, with the evidence for it: `learned2|<world>|<room>|<direction>` -> { v: 1, targets:
// [{ to, n, last, c, cday }] } in the page's "mine" store (n: the days it was seen on, last: the latest, c: the days on which something
// disproved it). The older rows `learned|<world>|<room>|<direction>` -> room id are still read, each as one sighting, and are never rewritten.
// Written only by the map session. Read once per world into memory, because the locator looks links up synchronously. A store that cannot be
// read or written never stops the map: the links are then only remembered for this page.
//
// A link is believed while its weight, the days it was seen on halved for each day something disproved it and for each half-life since it was
// last seen, stays at one or more. So one wrong step does not unseat a link walked for months, and a change that stays is taken over when the
// new target is seen on separate days. Nothing is deleted until the weight has gone.

import type { Direction } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';

export const LEARNED_PREFIX = 'learned|';
export const LEARNED_EVIDENCE_PREFIX = 'learned2|';

/** A link counts while its weight is at least this. */
export const TRUSTED_WEIGHT = 1;
/** Below this a link is dropped. */
const GONE_WEIGHT = 0.1;
const MAX_DAYS = 60;
const MAX_TARGETS = 3;
/** Links are rarely walked, so they fade slowly. */
export const LINK_HALF_LIFE_DAYS = 180;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface Evidence {
  to: string;
  n: number;
  /** `YYYY-MM-DD`; null for a row from before evidence was kept (it does not fade). */
  last: string | null;
  c: number;
  cday: string | null;
}

/** The learned links of one world. */
export interface WorldLearnedLinks {
  /** Reads what is stored, once; safe to call before every use. A failed read is tried again next time. */
  load(): Promise<void>;
  get(from: string, dir: Direction): string | undefined;
  /** Where a sure step showed the exit to lead; anything else the exit was believed to reach is counted against. */
  set(from: string, dir: Direction, to: string): void;
  /** A sure step showed the exit does not lead where it was believed to. */
  contradict(from: string, dir: Direction): void;
  /** Throws away every link learned in this world. */
  forget(): Promise<void>;
}

function weightOf(e: Evidence, today: string): number {
  const days = e.last === null ? 0 : (Date.parse(today) - Date.parse(e.last)) / 86_400_000;
  const halves = days > 0 ? Math.floor(days / LINK_HALF_LIFE_DAYS) : 0;
  return e.n * 0.5 ** (e.c + halves);
}

function isEvidence(value: unknown): value is Evidence {
  const e = value as Partial<Evidence> | null;
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof e.to === 'string' &&
    Number.isInteger(e.n) &&
    Number.isInteger(e.c) &&
    (e.last === null || (typeof e.last === 'string' && DAY.test(e.last))) &&
    (e.cday === null || (typeof e.cday === 'string' && DAY.test(e.cday)))
  );
}

export function createLearnedLinks(
  kv: KvStore,
  world: string,
  today: () => string = () => new Date().toISOString().slice(0, 10),
): WorldLearnedLinks {
  const old = `${LEARNED_PREFIX}${world}|`;
  const prefix = `${LEARNED_EVIDENCE_PREFIX}${world}|`;
  const links = new Map<string, Evidence[]>();
  /** Changed since the page started: what is stored must not overwrite these when it is read later. */
  const touched = new Set<string>();
  let loading: Promise<void> | null = null;

  const write = (job: () => Promise<void>): void => {
    job().catch(() => console.warn('[worldMap] a learned link could not be saved'));
  };

  function save(name: string): void {
    const list = links.get(name) ?? [];
    // an empty row is kept: it says that an older row of the same exit, which is never rewritten, no longer counts
    write(() => kv.set(prefix + name, { v: 1, targets: list }));
  }

  async function read(): Promise<void> {
    const keys = await kv.keys();
    const stored = new Map<string, Evidence[]>();
    for (const key of keys.filter((k) => k.startsWith(prefix))) {
      const row = (await kv.get<{ targets?: unknown }>(key)) as { targets?: unknown } | undefined;
      stored.set(key.slice(prefix.length), Array.isArray(row?.targets) ? row.targets.filter(isEvidence) : []);
    }
    for (const key of keys.filter((k) => k.startsWith(old))) {
      const name = key.slice(old.length);
      const to = await kv.get<unknown>(key);
      if (typeof to === 'string' && !stored.has(name)) stored.set(name, [{ to, n: 1, last: null, c: 0, cday: null }]);
    }
    for (const [name, list] of stored) if (!touched.has(name) && list.length > 0) links.set(name, list);
  }

  function best(list: readonly Evidence[], day: string): Evidence | undefined {
    return list.reduce<Evidence | undefined>(
      (top, e) => (top === undefined || weightOf(e, day) > weightOf(top, day) ? e : top),
      undefined,
    );
  }

  /** Counts a disproof against an entry, once for each day. Whether anything changed. */
  function against(e: Evidence, day: string): boolean {
    if (e.cday === day) return false;
    e.c += 1;
    e.cday = day;
    return true;
  }

  /** Keeps the entries that still weigh something, the heaviest few. */
  function tidy(name: string, list: readonly Evidence[], day: string): void {
    const kept = list
      .filter((e) => weightOf(e, day) >= GONE_WEIGHT)
      .sort((a, b) => weightOf(b, day) - weightOf(a, day))
      .slice(0, MAX_TARGETS);
    if (kept.length === 0) links.delete(name);
    else links.set(name, kept);
  }

  return {
    load() {
      loading ??= read().catch(() => {
        loading = null;
        console.warn('[worldMap] learned links could not be read');
      });
      return loading;
    },
    get(from, dir) {
      const day = today();
      const found = best(links.get(`${from}|${dir}`) ?? [], day);
      return found && weightOf(found, day) >= TRUSTED_WEIGHT ? found.to : undefined;
    },
    set(from, dir, to) {
      const name = `${from}|${dir}`;
      const day = today();
      touched.add(name);
      const list = links.get(name) ?? [];
      let changed = false;
      let mine = list.find((e) => e.to === to);
      if (!mine) {
        mine = { to, n: 1, last: day, c: 0, cday: null };
        list.push(mine);
        changed = true;
      } else if (mine.last !== day) {
        mine.n = Math.min(mine.n + 1, MAX_DAYS);
        mine.last = day;
        changed = true;
      }
      for (const other of list) if (other !== mine && against(other, day)) changed = true;
      links.set(name, list);
      tidy(name, list, day);
      if (changed) save(name);
    },
    contradict(from, dir) {
      const name = `${from}|${dir}`;
      const day = today();
      touched.add(name);
      const list = links.get(name);
      const found = list && best(list, day);
      if (!list || !found || !against(found, day)) return;
      tidy(name, list, day);
      save(name);
    },
    async forget() {
      links.clear();
      touched.clear();
      try {
        for (const key of await kv.keys()) if (key.startsWith(prefix) || key.startsWith(old)) await kv.delete(key);
      } catch {
        console.warn('[worldMap] learned links could not be removed');
      }
    },
  };
}
