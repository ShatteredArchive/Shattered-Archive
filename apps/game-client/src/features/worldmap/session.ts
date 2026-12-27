// apps/game-client/src/features/worldmap/session.ts
//
// Where on the published map is the player? The game's room data carries a title and the exit list, no room number, so one view is rarely
// enough. The session finds the map rooms with that title (in the area the player was last in without any request, otherwise by asking the
// site) and gives them to the shared locator (shattered-maps-core locate), which follows the exits taken from the rooms it believed before.
// The answer is every room it could be, each with a confidence; it never guesses one of several.
//
// The session holds the walk's state, so each arrival must reach it exactly once, in order: only the position service calls it.

import {
  EMPTY_LOCATOR_STATE,
  exitMask,
  hashText,
  isExitVariant,
  locate,
  lookAlikeShare,
  normalizeDescription,
  pinBack,
  roomTitleKeys,
  trailDepth,
  type Direction,
  type LocatedRoom,
  type LocatorState,
  type MapFile,
  type Room,
  type TrailFollow,
  type TrailStep,
} from '@shatteredarchive/shattered-maps-core';
import { exitsToSet } from '../movement/classifyMovement';
import type { ApiError, LoadedArea, SearchHit, WorldMapApi } from './api';
import type { WorldLearnedLinks } from './position/learnedLinks';
import type { WorldRoomVariants } from './position/roomVariants';

export interface Observation {
  title: string;
  exits: string[];
  /** The description printed for this arrival, when it was read. */
  description?: string;
  /** The movement command that led here; absent or null when none is known. */
  move?: Direction | null;
  /** The room data differs from the previous one (default: it does). */
  changed?: boolean;
}

export type Location =
  | { status: 'unavailable'; reason: 'offline' | 'error' | 'not-published'; message: string }
  | { status: 'unmapped' }
  | { status: 'ambiguous'; areas: { id: string; name: string; count: number }[] }
  | {
      status: 'located';
      area: LoadedArea;
      /** Best first. */
      roomIds: string[];
      rooms: LocatedRoom[];
      /** The floor of the likeliest room. */
      z: number;
      /** Every room shown has the same exits as the game showed. */
      exact: boolean;
      /** Exactly one room, and confidently so. */
      sure: boolean;
    };

export interface ObserveOptions {
  /** True when a newer arrival is already waiting: the site is then not searched for this one. */
  skipSearch?: () => boolean;
  /** True when a newer arrival is already waiting: the trail is then followed for that one instead. */
  hurried?: () => boolean;
}

export interface WorldMapSession {
  /** Null when the call was cancelled or skipped: the caller ignores it. */
  observe(observation: Observation, signal: AbortSignal, options?: ObserveOptions): Promise<Location | null>;
  /** The player says they are in this room. Null when the room does not carry the title of the room they are in. */
  setHere(area: LoadedArea, roomId: string): Location | null;
  /** Forget the walk and the last area (a new character, a reconnect). */
  reset(): void;
  /** Also forget what was learned in this world: the links walked and what rooms have shown. */
  forget(): Promise<void>;
}

/** The most areas a title search may name before the session stops loading them to compare. */
const MAX_AREAS_TO_COMPARE = 4;

export function normalizeTitle(title: string): string {
  return String(title ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function roomsOf(map: MapFile): Room[] {
  return map.continents
    .flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)))
    .filter((r) => r.aliasOf === undefined);
}

interface AreaIndex {
  rooms: Map<string, Room>;
  links: Map<string, MapFile['links'][number]>;
  /** The kind of the part of the area each room is in. */
  kinds: Map<string, string>;
  /** How many moves back are worth following here; worked out when first asked. */
  depth?: number;
}

const indexes = new WeakMap<LoadedArea, AreaIndex>();

function indexOf(area: LoadedArea): AreaIndex {
  let index = indexes.get(area);
  if (!index) {
    index = {
      rooms: new Map(roomsOf(area.map).map((r) => [r.id, r])),
      links: new Map(area.map.links.map((l) => [l.id, l])),
      kinds: new Map(
        area.map.continents
          .flatMap((c) => c.areas.flatMap((a) => a.subzones))
          .flatMap((s) => s.rooms.map((r) => [r.id, s.kind] as const)),
      ),
    };
    indexes.set(area, index);
  }
  return index;
}

function depthOf(index: AreaIndex): number {
  index.depth ??= trailDepth(
    lookAlikeShare(
      [...index.rooms.values()].map((r) => ({
        title: r.title,
        mask: exitMask(exitsOf(r)),
        ...(r.description === undefined ? {} : { description: r.description }),
      })),
    ),
  );
  return index.depth;
}

/** The rooms of an area with this title: a room answers to its own title and to the older ones the game used to print for it (`altTitles`). */
export function titledRooms(area: LoadedArea, titleKey: string): Room[] {
  return [...indexOf(area).rooms.values()].filter((r) => roomTitleKeys(r).includes(titleKey));
}

/** A search hit is a room of this title when its current title is, or the older title the site matched is. */
function hitHasTitle(hit: SearchHit, titleKey: string): boolean {
  return (
    normalizeTitle(hit.title) === titleKey ||
    (typeof hit.matchedTitle === 'string' && normalizeTitle(hit.matchedTitle) === titleKey)
  );
}

function exitsOf(room: Room): Direction[] {
  return Object.keys(room.exits) as Direction[];
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function failure(error: ApiError): Location | null {
  switch (error.kind) {
    case 'aborted':
      return null;
    case 'offline':
      return { status: 'unavailable', reason: 'offline', message: 'The map could not be reached.' };
    case 'http':
      return { status: 'unavailable', reason: 'error', message: error.message };
    default:
      return { status: 'unavailable', reason: 'error', message: 'The map answer was not understood.' };
  }
}

interface Pool {
  area: LoadedArea;
  rooms: Room[];
}

export interface SessionMemory {
  /** The exit lists rooms have shown: told to the locator, and added to from a room only it can be. */
  variants?: WorldRoomVariants;
  /** `YYYY-MM-DD`; the clock, injected. */
  today?: () => string;
}

export function createWorldMapSession(
  api: WorldMapApi,
  learned?: WorldLearnedLinks,
  { variants, today = () => new Date().toISOString().slice(0, 10) }: SessionMemory = {},
): WorldMapSession {
  /** The area the player was last placed in. */
  let last: LoadedArea | null = null;
  let state: LocatorState = EMPTY_LOCATOR_STATE;
  /** The areas holding the current candidates: where their links are read from. */
  let context: LoadedArea[] = [];
  /** The room the last answer was sure of: the start of a link that can be learned. */
  let sureRoom: string | null = null;
  let current: { titleKey: string; exits: ReadonlySet<string> } | null = null;
  /** Every area seen, by id: a learned link to a room none of them holds is kept but not followed. */
  const seen = new Map<string, LoadedArea>();
  /** Title search answers, kept until the published map changes. */
  const searches = new Map<string, SearchHit[]>();
  let searchedVersion = '';
  let generation = 0;

  function lose(): void {
    state = EMPTY_LOCATOR_STATE;
    context = [];
    sureRoom = null;
  }

  function known(roomId: string): boolean {
    for (const area of seen.values()) if (indexOf(area).rooms.has(roomId)) return true;
    return false;
  }

  function linkOf(areas: readonly LoadedArea[], from: string, dir: Direction) {
    for (const area of areas) {
      const index = indexOf(area);
      const link = index.links.get(index.rooms.get(from)?.exits[dir] ?? '');
      if (link && link.to !== null) return { to: link.to, state: link.state };
    }
    return undefined;
  }

  /** The area, of those seen, that holds a room. */
  function holder(roomId: string): AreaIndex | undefined {
    return [...seen.values()].map(indexOf).find((index) => index.rooms.has(roomId));
  }

  /** A description other than the map's, printed in a room only it can be: counted, for a room that has one of its own to differ from. */
  function learnText(id: string, room: Room | undefined, printed: string | undefined, day: string): void {
    const text = normalizeDescription(printed);
    if (
      !variants ||
      !room ||
      text === '' ||
      room.description === undefined ||
      normalizeDescription(room.description) === text
    )
      return;
    variants.seeText(id, hashText(text), day);
  }

  /**
   * The walk behind a position that has just become sure: each room it must have been in teaches where an exit leads (where the map is not
   * certain of it) and what the room shows.
   */
  function learnTrail(trail: readonly TrailStep[], end: string, follow: TrailFollow, day: string): void {
    const pinned = pinBack(trail, end, follow);
    for (let i = 0; i < pinned.length - 1; i += 1) {
      const { room: from, step } = pinned[i];
      const next = pinned[i + 1];
      const move = next.step.move as Direction;
      if (!next.step.stay && linkOf([...seen.values()], from, move)?.state !== 'confirmed')
        learned?.set(from, move, next.room);
      const room = holder(from)?.rooms.get(from);
      if (room && isExitVariant(step.exits, exitsOf(room))) variants?.see(from, exitMask(step.exits), day);
      learnText(from, room, step.description, day);
    }
  }

  /** The move can only have left the area: then its rooms of this title are not the ones to compare. */
  function leaves(area: LoadedArea, move: Direction | null): boolean {
    if (move === null) return false;
    const targets = state.candidates
      .map((c) => linkOf(context, c.id, move)?.to)
      .filter((to): to is string => to !== undefined);
    return targets.length > 0 && !targets.some((to) => indexOf(area).rooms.has(to));
  }

  /** The areas and rooms with this title, from the site; a Location when that is the answer. */
  async function ask(
    title: string,
    titleKey: string,
    signal: AbortSignal,
    options: ObserveOptions,
  ): Promise<Pool[] | Location | null> {
    await api.checkFresh(signal);
    if (signal.aborted) return null;
    const index = await api.getIndex(signal);
    if (!index.ok) return failure(index.error);
    if (!index.value.available || index.value.areas.length === 0) {
      return { status: 'unavailable', reason: 'not-published', message: 'No map has been published yet.' };
    }
    if (index.value.versionId !== searchedVersion) {
      searches.clear();
      searchedVersion = index.value.versionId;
    }
    let hits = searches.get(titleKey);
    if (!hits) {
      if (options.skipSearch?.()) return null;
      const found = await api.search(title.trim().slice(0, 100), signal);
      if (!found.ok) return failure(found.error);
      hits = found.value.results.filter((h) => hitHasTitle(h, titleKey));
      searches.set(titleKey, hits);
    }
    if (hits.length === 0) return { status: 'unmapped' };

    const byArea = new Map<string, { id: string; name: string; count: number }>();
    for (const hit of hits) {
      const entry = byArea.get(hit.areaId) ?? { id: hit.areaId, name: hit.areaName, count: 0 };
      entry.count += 1;
      byArea.set(hit.areaId, entry);
    }
    const named = [...byArea.values()];
    if (named.length > MAX_AREAS_TO_COMPARE) return { status: 'ambiguous', areas: named };

    const pools: Pool[] = [];
    for (const candidate of named) {
      const loaded = await api.getArea(candidate.id, signal);
      if (!loaded.ok) return failure(loaded.error);
      const rooms = titledRooms(loaded.value, titleKey);
      if (rooms.length > 0) pools.push({ area: loaded.value, rooms });
    }
    return pools.length > 0 ? pools : { status: 'unmapped' };
  }

  /** `rooms` are rooms of `area`; `exits` is what the game showed. */
  function located(area: LoadedArea, rooms: LocatedRoom[], sure: boolean, exits: ReadonlySet<string>): Location {
    last = area;
    const index = indexOf(area);
    const room = (id: string): Room => index.rooms.get(id) as Room;
    return {
      status: 'located',
      area,
      roomIds: rooms.map((r) => r.id),
      rooms,
      z: room(rooms[0].id).coords?.z ?? 0,
      exact: rooms.every((r) => sameSet(new Set(Object.keys(room(r.id).exits)), exits)),
      sure,
    };
  }

  /** Records what two sure positions and the move between them show, or drops what they disprove. */
  function learn(from: string | null, move: Direction | null, sure: string | null, rooms: LocatedRoom[]): void {
    if (!learned || from === null || move === null) return;
    if (sure !== null) learned.set(from, move, sure);
    else {
      const was = learned.get(from, move);
      if (was !== undefined && !rooms.some((r) => r.id === was)) learned.contradict(from, move);
    }
  }

  function reset(): void {
    generation += 1;
    last = null;
    current = null;
    searches.clear();
    lose();
  }

  return {
    reset,

    async forget() {
      reset();
      await Promise.all([learned?.forget(), variants?.forget()]);
    },

    setHere(area, roomId) {
      if (!current || !titledRooms(area, current.titleKey).some((r) => r.id === roomId)) return null;
      generation += 1;
      state = { candidates: [{ id: roomId, weight: 1 }], trust: 1 };
      context = [area];
      seen.set(area.id, area);
      sureRoom = roomId;
      return located(area, [{ id: roomId, confidence: 1 }], true, current.exits);
    },

    async observe(observation, signal, options = {}) {
      const mine = generation;
      const stale = (): boolean => mine !== generation || signal.aborted;
      const titleKey = normalizeTitle(observation.title);
      const exits = new Set<Direction>(exitsToSet(observation.exits));
      const move = observation.move ?? null;
      current = { titleKey, exits };
      if (titleKey.length < 2) {
        lose();
        return { status: 'unmapped' };
      }
      await Promise.all([learned?.load(), variants?.load()]);
      if (stale()) return null;

      // 1. the area the player was last in: no request
      let pools: Pool[] | null = null;
      if (last && !leaves(last, move)) {
        const rooms = titledRooms(last, titleKey);
        if (rooms.length > 0) pools = [{ area: last, rooms }];
      }
      // 2. ask the site
      if (!pools) {
        const asked = await ask(observation.title, titleKey, signal, options);
        if (stale()) return null;
        if (!Array.isArray(asked)) {
          lose(); // not placed: the next arrival is matched from what it shows
          return asked;
        }
        pools = asked;
      }

      for (const pool of pools) seen.set(pool.area.id, pool.area);
      const links = [...context, ...pools.map((p) => p.area)];
      const day = today();
      const seenExits = [...exits];
      const lookups = {
        link: (from: string, dir: Direction) => linkOf(links, from, dir) ?? linkOf([...seen.values()], from, dir),
        learned: (from: string, dir: Direction) => {
          const to = learned?.get(from, dir);
          return to !== undefined && known(to) ? to : undefined;
        },
        depthFor: (roomIds: readonly string[]) =>
          Math.max(4, ...roomIds.map((id) => holder(id)).map((index) => (index ? depthOf(index) : 4))),
        kindOf: (roomId: string) => holder(roomId)?.kinds.get(roomId),
      };
      const out = locate(
        state,
        {
          exits: seenExits,
          move,
          changed: observation.changed ?? true,
          hurried: options.hurried?.() === true,
          ...(observation.description === undefined ? {} : { description: observation.description }),
        },
        pools.flatMap((p) =>
          p.rooms.map((r) => {
            const shown = variants?.get(r.id, day);
            const said = variants?.texts(r.id, day);
            return {
              id: r.id,
              exits: exitsOf(r),
              ...(r.description === undefined ? {} : { description: r.description }),
              ...(shown === undefined ? {} : { variants: shown }),
              ...(said === undefined ? {} : { texts: said }),
            };
          }),
        ),
        lookups,
      );

      if (variants && out.result.kind === 'unique') {
        // the only room that can be meant: what it shows is its own, even where the map says otherwise
        const id = out.result.rooms[0].id;
        const room = pools.flatMap((p) => p.rooms).find((r) => r.id === id) as Room;
        if (isExitVariant(seenExits, exitsOf(room))) variants.see(id, exitMask(seenExits), day);
        learnText(id, room, observation.description, day);
      }

      const sure = out.result.sure ? out.result.rooms[0].id : null;
      learn(sureRoom, move, sure, out.result.rooms);
      if (sure !== null && sureRoom === null) {
        const follow: TrailFollow = (from, dir) => {
          const to = lookups.learned(from, dir) ?? lookups.link(from, dir)?.to;
          return to === undefined ? undefined : { to, trust: 1 };
        };
        learnTrail(out.state.trail ?? [], sure, follow, day);
      }
      state = out.state;
      sureRoom = sure;

      const candidates = new Set(out.result.rooms.map((r) => r.id));
      const holding = pools.filter((p) => p.rooms.some((r) => candidates.has(r.id)));
      context = holding.map((p) => p.area);
      // a sure answer is in one area, whatever small chance is left of another
      const shown = sure === null ? holding : holding.filter((p) => p.rooms.some((r) => r.id === sure));
      if (shown.length > 1) {
        last = null; // the next room is looked for in every area that has it, not only where the player was
        return {
          status: 'ambiguous',
          areas: shown.map((p) => ({
            id: p.area.id,
            name: p.area.name,
            count: p.rooms.filter((r) => candidates.has(r.id)).length,
          })),
        };
      }
      const here = new Set(shown[0].rooms.map((r) => r.id));
      const listed = out.result.rooms.filter((r) => here.has(r.id));
      return located(shown[0].area, listed, out.result.sure, exits);
    },
  };
}
