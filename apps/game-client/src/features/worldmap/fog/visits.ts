// apps/game-client/src/features/worldmap/fog/visits.ts
//
// The rooms a player has stood in, for fog of war: one record per (world, account, character, room), kept in IndexedDB (the page's mine store).
// A record is a lean key and nothing else (no titles, no times):
//   visit|world|account|character|room    a visit the map was sure of (the value is 1)
//   visitc|world|account|character|room   a visit it was less sure of (the value is how sure, below 1); gone once the room is surely visited
// How sure a room is only ever goes up. The first use of an (world, account) reads its records once into memory; after that, asking is free.
// Two levels are asked from the same records: the user level is every character of the account, the character level is one. Worlds never mix.

import type { KvStore } from '../../autoleveling/autoleveling-idb';
import type { Scope } from './identity';

export const VISIT_PREFIX = 'visit|';
export const TENTATIVE_PREFIX = 'visitc|';
/** A visit the map was sure of. */
export const SURE_VISIT = 1;
/** A less sure visit is never written as sure, however close. */
const MAX_TENTATIVE = 0.99;

export type VisitLevel = 'user' | 'character';

/** A room and how sure it is that it was visited (1: sure). */
export type VisitEntry = readonly [roomId: string, confidence: number];

export interface VisitStore {
  /**
   * Records a visit; `confidence` below 1 is a less sure one. Resolves true when something changed: the room is new, or surer than
   * before. A room id that is not an id, or a confidence of 0 or less, is refused (false).
   */
  record(scope: Scope, roomId: string, confidence?: number): Promise<boolean>;
  /** Several rooms at once, written together. Resolves with the ids that changed. */
  recordMany(scope: Scope, entries: readonly VisitEntry[]): Promise<string[]>;
  /** Reads what is stored for the (world, account) if it has not been read yet. */
  load(scope: Scope): Promise<void>;
  /** The rooms visited at that level and how sure each is, as far as they are loaded (empty before `load`). The map is a copy. */
  visited(scope: Scope, level: VisitLevel): ReadonlyMap<string, number>;
  /** Every character's surely visited rooms for the (world, account), as far as loaded (the backup's input). Lists are copies, sorted. */
  byCharacter(scope: Scope): Record<string, string[]>;
  /** Every character's less surely visited rooms, with how sure. Characters with none are left out. */
  tentativeByCharacter(scope: Scope): Record<string, Record<string, number>>;
  /**
   * Adds rooms visited elsewhere (the backup coming back), per character; ids that are not ids are skipped and nothing is ever made less
   * sure. Resolves with how many rooms became surely visited here.
   */
  addMany(
    scope: Scope,
    byCharacter: Readonly<Record<string, readonly string[]>>,
    tentative?: Readonly<Record<string, Readonly<Record<string, number>>>>,
  ): Promise<number>;
  subscribe(listener: () => void): () => void;
}

const enc = (part: string): string => encodeURIComponent(part);
const ROOM_ID = /^[a-z0-9][a-z0-9._:-]{0,63}$/;
const WRITE_GROUP = 500;

interface Bucket {
  /** character -> room id -> how sure */
  byCharacter: Map<string, Map<string, number>>;
}

interface Change {
  character: string;
  roomId: string;
  confidence: number;
  /** A less sure record exists and is to be removed. */
  replaces: boolean;
}

async function inGroups<T>(items: readonly T[], job: (item: T) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < items.length; i += WRITE_GROUP) await Promise.all(items.slice(i, i + WRITE_GROUP).map(job));
}

export function createVisitStore(kv: KvStore): VisitStore {
  const buckets = new Map<string, Bucket>();
  const loading = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();

  const bucketKey = (scope: Scope): string => `${enc(scope.world)}|${enc(scope.account)}`;
  const keyOf = (prefix: string, scope: Scope, character: string, roomId: string): string =>
    `${prefix}${bucketKey(scope)}|${enc(character)}|${enc(roomId)}`;
  const bucketOf = (scope: Scope): Bucket => {
    const key = bucketKey(scope);
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = { byCharacter: new Map() };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  /** Takes a room into memory when it is new or surer; what has to be written, else null. */
  const add = (bucket: Bucket, character: string, roomId: string, wanted: number): Change | null => {
    if (!ROOM_ID.test(roomId) || !(wanted > 0)) return null;
    const confidence = wanted >= SURE_VISIT ? SURE_VISIT : Math.min(MAX_TENTATIVE, wanted);
    let rooms = bucket.byCharacter.get(character);
    if (rooms === undefined) {
      rooms = new Map();
      bucket.byCharacter.set(character, rooms);
    }
    const before = rooms.get(roomId);
    if (before !== undefined && before >= confidence) return null;
    rooms.set(roomId, confidence);
    return { character, roomId, confidence, replaces: confidence === SURE_VISIT && before !== undefined };
  };

  const write = async (scope: Scope, changes: readonly Change[]): Promise<void> => {
    await inGroups(changes, async (change) => {
      if (change.confidence === SURE_VISIT) {
        await kv.set(keyOf(VISIT_PREFIX, scope, change.character, change.roomId), 1);
        if (change.replaces) await kv.delete(keyOf(TENTATIVE_PREFIX, scope, change.character, change.roomId));
      } else await kv.set(keyOf(TENTATIVE_PREFIX, scope, change.character, change.roomId), change.confidence);
    });
    if (changes.length > 0) for (const listener of [...listeners]) listener();
  };

  /** The (character, room) a stored key names under a prefix, or null when it is not a key of this shape. */
  const parts = (stored: string, prefix: string): [string, string] | null => {
    if (!stored.startsWith(prefix)) return null;
    const [character, roomId, extra] = stored.slice(prefix.length).split('|');
    if (extra !== undefined || roomId === undefined) return null;
    try {
      return [decodeURIComponent(character), decodeURIComponent(roomId)];
    } catch {
      return null; // a key that is not valid text is not a visit
    }
  };

  async function read(scope: Scope): Promise<void> {
    const keys = await kv.keys();
    const bucket = bucketOf(scope);
    const sure = `${VISIT_PREFIX}${bucketKey(scope)}|`;
    const tentative = `${TENTATIVE_PREFIX}${bucketKey(scope)}|`;
    const less: [string, string, string][] = [];
    for (const stored of keys) {
      const visit = parts(stored, sure);
      if (visit) add(bucket, visit[0], visit[1], SURE_VISIT);
      const guess = parts(stored, tentative);
      if (guess) less.push([stored, guess[0], guess[1]]);
    }
    await inGroups(less, async ([stored, character, roomId]) => {
      const value = await kv.get<unknown>(stored);
      if (typeof value === 'number' && value < SURE_VISIT) add(bucket, character, roomId, value);
    });
    for (const listener of [...listeners]) listener();
  }

  function load(scope: Scope): Promise<void> {
    const key = bucketKey(scope);
    let pending = loading.get(key);
    if (pending === undefined) {
      pending = read(scope);
      loading.set(key, pending);
    }
    return pending;
  }

  async function recordMany(scope: Scope, entries: readonly VisitEntry[]): Promise<string[]> {
    await load(scope);
    const bucket = bucketOf(scope);
    const changes = entries
      .map(([roomId, confidence]) => add(bucket, scope.character, roomId, confidence))
      .filter((change): change is Change => change !== null);
    await write(scope, changes);
    return changes.map((change) => change.roomId);
  }

  return {
    load,
    recordMany,

    async record(scope, roomId, confidence = SURE_VISIT) {
      return (await recordMany(scope, [[roomId, confidence]])).length > 0;
    },

    byCharacter(scope) {
      const out: Record<string, string[]> = {};
      for (const [character, rooms] of buckets.get(bucketKey(scope))?.byCharacter ?? []) {
        const sure = [...rooms].filter(([, c]) => c === SURE_VISIT).map(([id]) => id);
        if (sure.length > 0) out[character] = sure.sort();
      }
      return out;
    },

    tentativeByCharacter(scope) {
      const out: Record<string, Record<string, number>> = {};
      for (const [character, rooms] of buckets.get(bucketKey(scope))?.byCharacter ?? []) {
        const less = [...rooms].filter(([, c]) => c < SURE_VISIT).sort(([a], [b]) => a.localeCompare(b));
        if (less.length > 0) out[character] = Object.fromEntries(less);
      }
      return out;
    },

    async addMany(scope, incoming, tentative = {}) {
      await load(scope);
      const bucket = bucketOf(scope);
      const changes: Change[] = [];
      const take = (character: string, roomId: string, confidence: number): void => {
        const change = add(bucket, character, roomId, confidence);
        if (change) changes.push(change);
      };
      for (const [character, ids] of Object.entries(incoming)) for (const id of ids) take(character, id, SURE_VISIT);
      const sure = changes.length;
      for (const [character, rooms] of Object.entries(tentative)) {
        for (const [id, confidence] of Object.entries(rooms)) if (confidence < SURE_VISIT) take(character, id, confidence);
      }
      await write(scope, changes);
      return sure;
    },

    visited(scope, level) {
      const out = new Map<string, number>();
      const bucket = buckets.get(bucketKey(scope));
      if (bucket === undefined) return out;
      const sets =
        level === 'character' ? [bucket.byCharacter.get(scope.character) ?? new Map<string, number>()] : bucket.byCharacter.values();
      for (const rooms of sets) for (const [id, c] of rooms) out.set(id, Math.max(c, out.get(id) ?? 0));
      return out;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
