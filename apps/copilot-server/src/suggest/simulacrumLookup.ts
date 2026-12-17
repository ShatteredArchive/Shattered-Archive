import type { LookupOutcome } from '@shatteredarchive/copilot-core';
import type { MonsterLookup } from '../fight/monsterLookup.js';
import type { World } from '../world/worlds.js';
import type { Lookup } from './router.js';

/**
 * G4: answers "where is this room, mob, item or shop, and how strong" for the Simulacrum from the MUD Builder's read API
 * (`GET /api/areas`, `GET /api/areas/:file`), the Simulacrum's own source. The DSL archive knows nothing about the Simulacrum's areas (and its
 * answers about same-named DSL rooms are wrong there), so in the `sandbox` world these lookups replace the archive's and never fall through to
 * it; in any other world they hand over to the archive lookup unchanged. No data (the Builder is down, a name is unknown) is "no facts", never a
 * guess (EG12): the router then asks the owner.
 */

export interface SimulacrumIndexOptions {
  /** The Builder's origin: the local dev stack only (see `isLocalBuilder`). */
  baseUrl: string;
  /** A key of the account that reads the Builder (any tier reads); sent only to the Builder. */
  token: string;
  fetch?: typeof fetch;
  /** Milliseconds between two requests: the edge limits the Builder's API (600 a minute, burst 60). Default 120. */
  gapMs?: number;
  /** How long a loaded index is trusted. Default ten minutes. */
  ttlMs?: number;
  /** How long to wait before asking again after a failed load. Default thirty seconds. */
  retryMs?: number;
  timeoutMs?: number;
  /** Area files the lookup never reads: the areas the training map withholds (the Lesser Impact), so a lookup cannot reveal what the map hides. */
  withhold?: readonly string[];
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface IndexedMob {
  vnum: number;
  keywords: string;
  name: string;
  level: number;
  aggressive: boolean;
  area: string;
  rooms: number[];
  shop: boolean;
}

export interface IndexedObject {
  vnum: number;
  keywords: string;
  name: string;
  type: string;
  cost: number;
  area: string;
  rooms: number[];
  /** Vnums of the mobs that carry or wear it (G and E resets). */
  carriedBy: number[];
}

export interface IndexedRoom {
  vnum: number;
  name: string;
  area: string;
  /** `door` is the engine's direction number; `closed` is an exit with a door on it. */
  exits: { door: number; to: number; closed: boolean }[];
}

export interface SimulacrumIndex {
  mobs: Map<number, IndexedMob>;
  objects: Map<number, IndexedObject>;
  rooms: Map<number, IndexedRoom>;
}

/** The Builder's own hosts: the local dev stack, never the production site. */
const LOCAL_BUILDER = /^(build\.shatteredarchive\.dev|localhost|127\.0\.0\.1)(:\d+)?$/;

export function isLocalBuilder(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.username === '' && LOCAL_BUILDER.test(parsed.host);
  } catch {
    return false;
  }
}

const AGGRESSIVE = 1 << 5; // merc.h ACT_AGGRESSIVE (F)
const MAX_FACTS = 3;
const MAX_FACT_CHARS = 240;

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (typeof value === 'object' && value !== null ? (value as Rec) : {});
const list = (value: unknown): Rec[] => (Array.isArray(value) ? value.map(rec) : []);
const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
/** A name as the game shows it: the area file's colour codes ({R, {x) are not part of it, and GMCP leaves them out too. */
const plain = (value: unknown): string => str(value).replace(/\{./g, '').trim();

/** Folds one area (`{sections:[{kind, <kind>: [...]}]}`) into the index. */
export function addArea(index: SimulacrumIndex, file: string, area: unknown): void {
  const sections = list(rec(area).sections);
  const of = (kind: string): Rec[] => sections.filter((s) => s.kind === kind).flatMap((s) => list(s[kind]));
  const areaName = file.replace(/\.are$/, '');
  for (const r of of('rooms')) {
    const exits = list(r.exits).map((e) => ({ door: num(e.door), to: num(e.toVnum), closed: num(e.locks) !== 0 }));
    index.rooms.set(num(r.vnum), { vnum: num(r.vnum), name: plain(r.name), area: areaName, exits });
  }
  for (const m of of('mobiles')) {
    index.mobs.set(num(m.vnum), {
      vnum: num(m.vnum), keywords: str(m.name), name: plain(m.shortDescr), level: num(m.level),
      aggressive: (num(m.act) & AGGRESSIVE) !== 0, area: areaName, rooms: [], shop: false,
    });
  }
  for (const o of of('objects')) {
    index.objects.set(num(o.vnum), {
      vnum: num(o.vnum), keywords: str(o.name), name: plain(o.shortDescr), type: str(o.itemType), cost: num(o.cost), area: areaName, rooms: [], carriedBy: [],
    });
  }
  for (const s of of('shops')) {
    const keeper = index.mobs.get(num(s.keeper));
    if (keeper) keeper.shop = true;
  }
  // resets: M puts a mob in a room; G and E give the object to the last M's mob; O puts an object in a room
  let last: IndexedMob | undefined;
  for (const r of of('resets')) {
    const command = str(r.command);
    if (command === 'M') {
      last = index.mobs.get(num(r.arg1));
      last?.rooms.push(num(r.arg3));
    } else if (command === 'G' || command === 'E') {
      const item = index.objects.get(num(r.arg1));
      if (item && last) item.carriedBy.push(last.vnum);
    } else if (command === 'O') {
      index.objects.get(num(r.arg1))?.rooms.push(num(r.arg3));
    }
  }
}

/**
 * The index of every area the Builder holds, loaded lazily on first use and refreshed when older than `ttlMs`. One load at a time. A failed load
 * leaves the old index (or an empty one) and is not retried for `retryMs`.
 */
export function createSimulacrumIndex(options: SimulacrumIndexOptions): SimulacrumSource {
  if (!isLocalBuilder(options.baseUrl)) throw new Error('the Simulacrum lookup reads only the local Builder (build.shatteredarchive.dev, localhost or 127.0.0.1)');
  const doFetch = options.fetch ?? fetch;
  const base = new URL(options.baseUrl).origin;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const gap = options.gapMs ?? 120;
  const withheld = new Set(options.withhold ?? []);
  let current: SimulacrumIndex = { mobs: new Map(), objects: new Map(), rooms: new Map() };
  let loadedAt: number | undefined;
  let nextTryAt = 0;
  let loading: Promise<void> | undefined;

  async function call(path: string, signal?: AbortSignal): Promise<unknown> {
    if (gap > 0) await sleep(gap);
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 10_000);
    const res = await doFetch(`${base}${path}`, { headers: { authorization: `Bearer ${options.token}` }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.json();
  }

  async function load(signal?: AbortSignal): Promise<void> {
    try {
      const fresh: SimulacrumIndex = { mobs: new Map(), objects: new Map(), rooms: new Map() };
      const files = list(rec(await call('/api/areas', signal)).areas).map((a) => str(a.file)).filter((f) => f !== '' && !withheld.has(f));
      for (const file of files) addArea(fresh, file, rec(await call(`/api/areas/${encodeURIComponent(file)}`, signal)).area);
      current = fresh;
      loadedAt = now();
    } catch {
      nextTryAt = now() + (options.retryMs ?? 30_000);
    }
  }

  return {
    async get(signal) {
      const stale = loadedAt === undefined || now() - loadedAt > (options.ttlMs ?? 600_000);
      if (stale && now() >= nextTryAt) {
        loading ??= load(signal).finally(() => {
          loading = undefined;
        });
      }
      if (loading && loadedAt === undefined) await loading;
      return current;
    },
  };
}

export interface SimulacrumSource {
  get: (signal?: AbortSignal) => Promise<SimulacrumIndex>;
}

/** The area files the DSL's mirror is written to (the copilot-train skill, lib/mirror.mjs). */
export const MIRROR_AREA_PREFIX = 'arkane_';

/** Whether the Simulacrum rooms of this name are all mirrored from the DSL. Without the Builder's data, or for a name it does not hold, they are not. */
export async function isMirroredRoom(source: SimulacrumSource | undefined, name: string, signal?: AbortSignal): Promise<boolean> {
  if (source === undefined) return false;
  const rooms = [...(await source.get(signal)).rooms.values()].filter((r) => r.name === name);
  return rooms.length > 0 && rooms.every((r) => r.area.startsWith(MIRROR_AREA_PREFIX));
}

/** A fact as JSON within the limit: entries come off the end of its longest list until it fits, so nothing is ever cut in the middle. */
export function fitFact(fact: Record<string, unknown>): string {
  let current = fact;
  let line = JSON.stringify(current);
  while (line.length > MAX_FACT_CHARS) {
    const lists = Object.entries(current).filter((e): e is [string, unknown[]] => Array.isArray(e[1]) && e[1].length > 0);
    const longest = lists.sort((a, b) => JSON.stringify(b[1]).length - JSON.stringify(a[1]).length)[0];
    if (longest === undefined) break;
    current = { ...current, [longest[0]]: longest[1].slice(0, -1) };
    line = JSON.stringify(current);
  }
  return line;
}

function whereMob(index: SimulacrumIndex, mob: IndexedMob): { room: string; area: string }[] {
  return mob.rooms.slice(0, 3).map((vnum) => ({ room: index.rooms.get(vnum)?.name ?? `room ${vnum}`, area: index.rooms.get(vnum)?.area ?? mob.area }));
}

function mobFact(index: SimulacrumIndex, mob: IndexedMob): string {
  return fitFact({ world: 'simulacrum', kind: 'mob', name: mob.name, level: mob.level, aggressive: mob.aggressive, shop: mob.shop, where: whereMob(index, mob) });
}

/** The first word of a typed keyword is a prefix of one of the creature's own keywords (the game matches a typed word as a prefix). */
function namesKeyword(keywords: string, keyword: string): boolean {
  const wanted = keyword.trim().toLowerCase();
  return wanted !== '' && keywords.toLowerCase().split(/\s+/).some((word) => word.startsWith(wanted));
}

/** Mobs placed in the rooms that carry this name (room names repeat across a mirrored continent, so at most the first three rooms). */
function mobsInRoom(index: SimulacrumIndex, roomName: string): { mob: IndexedMob; room: IndexedRoom }[] {
  const rooms = [...index.rooms.values()].filter((r) => r.name === roomName);
  const hits: { mob: IndexedMob; room: IndexedRoom }[] = [];
  for (const mob of index.mobs.values()) {
    const room = rooms.find((r) => mob.rooms.includes(r.vnum));
    if (room) hits.push({ mob, room });
  }
  return hits;
}

/**
 * Facts for the Simulacrum from the Builder's data. `world` is the connection's world: only `sandbox` is answered here (no Builder, no facts); any
 * other world (or an unknown one) goes to `fallback`, the archive lookup, so the DSL is unchanged.
 */
export function simulacrumLookup(index: SimulacrumSource | undefined, world: () => World | undefined, fallback: Lookup): Lookup {
  return async (sphere, situation, signal) => {
    if (world() !== 'sandbox') return fallback(sphere, situation, signal);
    const roomName = situation.game.room?.name;
    if (index === undefined || roomName === undefined || (sphere !== 'world' && sphere !== 'fighting')) return [];
    const data = await index.get(signal);
    if (sphere === 'fighting') return mobsInRoom(data, roomName).slice(0, MAX_FACTS).map(({ mob }) => mobFact(data, mob));
    const rooms = [...data.rooms.values()].filter((r) => r.name === roomName);
    if (rooms.length === 0) return [];
    const here = mobsInRoom(data, roomName);
    /** What the shopkeepers standing in this room carry to sell. */
    const sells = (vnum: number): string[] => {
      const keepers = new Set(here.filter((h) => h.room.vnum === vnum && h.mob.shop).map((h) => h.mob.vnum));
      return [...data.objects.values()].filter((o) => o.carriedBy.some((keeper) => keepers.has(keeper))).map((o) => o.name).slice(0, 5);
    };
    return rooms.slice(0, MAX_FACTS).map((room) =>
      fitFact({
        world: 'simulacrum', kind: 'room', name: room.name, area: room.area,
        ...(sells(room.vnum).length > 0 ? { sells: sells(room.vnum) } : {}),
        mobs: here.filter((h) => h.room.vnum === room.vnum).map((h) => ({ name: h.mob.name, level: h.mob.level, shop: h.mob.shop })).slice(0, 5),
        items: [...data.objects.values()].filter((o) => o.rooms.includes(room.vnum)).map((o) => o.name).slice(0, 5),
      }),
    );
  };
}

/** One monster by the word a player types for it, from the Builder's mobs in the sandbox world; the archive's answer otherwise. */
export function simulacrumMonsterLookup(index: SimulacrumSource | undefined, world: () => World | undefined, fallback: MonsterLookup | undefined): MonsterLookup {
  return async (keyword, signal) => {
    const notFound: LookupOutcome = { found: false, facts: [] };
    if (world() !== 'sandbox') return fallback ? fallback(keyword, signal) : notFound;
    if (index === undefined) return notFound;
    const data = await index.get(signal);
    const matching = [...data.mobs.values()].filter((m) => namesKeyword(m.keywords, keyword));
    if (matching.length === 0) return notFound;
    return { found: true, facts: matching.slice(0, MAX_FACTS).map((m) => mobFact(data, m)) };
  };
}
