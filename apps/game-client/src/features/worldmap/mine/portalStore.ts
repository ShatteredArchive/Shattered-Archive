// apps/game-client/src/features/worldmap/mine/portalStore.ts
//
// The fixed portals the player entered themselves ("in this room, `enter <keyword>` leads to that room"), kept in this browser: one record per world under
// `portals|<world>` in the same store as their own rooms, held in memory after the first read. A record that no longer reads is treated as empty and a copy
// is kept under `portals|<world>|unreadable`. Storage failures never throw: a change that cannot be saved is refused. Worlds never mix: every call names its world.

import { COMMAND_PATTERN, LIMITS, mintId } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';

export const PORTAL_KEY_PREFIX = 'portals|';
export const PORTAL_UNREADABLE_SUFFIX = '|unreadable';
export const PORTAL_STORAGE_WARNING = '[worldmap] your own portals could not be read from or saved to this browser';

/** A portal of the player's own. The titles and area ids are what the list shows when a republish has removed one of its rooms. */
export interface OwnPortal {
  id: string;
  from: string;
  /** The line sent to the game, e.g. `enter tempest`. */
  command: string;
  to: string;
  fromTitle: string;
  fromAreaId: string;
  toTitle: string;
  toAreaId: string;
  /** When it was added (`YYYY-MM-DD` or a UTC timestamp). */
  at: string;
}

export type OwnPortalSpec = Omit<OwnPortal, 'id' | 'command'> & {
  /** What the player typed: the portal's keyword, with or without the leading `enter`. */
  keyword: string;
};

export type PortalRefusal = 'keyword' | 'room' | 'same-room' | 'duplicate' | 'missing' | 'storage';

export type AddPortalResult = { ok: true; portal: OwnPortal } | { ok: false; reason: PortalRefusal };

export interface PortalStore {
  list(world: string): Promise<readonly OwnPortal[]>;
  add(world: string, spec: OwnPortalSpec): Promise<AddPortalResult>;
  /** Changes a portal already saved, under the same rules as adding one; it keeps its id. */
  update(world: string, portalId: string, spec: OwnPortalSpec): Promise<AddPortalResult>;
  /** False when the change could not be saved. */
  remove(world: string, portalId: string): Promise<boolean>;
  /** Removes every portal that starts or ends in the room (the room is being removed). False when the change could not be saved. */
  removeTouching(world: string, roomId: string): Promise<boolean>;
  /** Called after every change, with the world that changed. Returns the unsubscribe function. */
  subscribe(listener: (world: string) => void): () => void;
  /** Bumped by every change: callers key their memoised routes on it. */
  version(world: string): number;
}

/** `enter <keyword>` from what the player typed, or null when it is not something that may be sent to the game. */
export function portalCommand(keyword: string): string | null {
  // only runs of spaces are folded: a newline or a tab stays and is refused by the pattern
  const words = keyword.toLowerCase().replace(/ +/g, ' ').replace(/^ | $/g, '');
  const rest = words === 'enter' ? '' : words.replace(/^enter /, '');
  const command = `enter ${rest}`;
  return rest !== '' && command.length <= LIMITS.command && COMMAND_PATTERN.test(command) ? command : null;
}

const TEXT_FIELDS = ['id', 'from', 'command', 'to', 'fromTitle', 'fromAreaId', 'toTitle', 'toAreaId', 'at'] as const;

function isPortal(value: unknown): value is OwnPortal {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return TEXT_FIELDS.every((field) => typeof entry[field] === 'string') && COMMAND_PATTERN.test(entry.command as string);
}

export function createPortalStore(kv: KvStore, random: () => number = Math.random): PortalStore {
  const loaded = new Map<string, readonly OwnPortal[]>();
  const versions = new Map<string, number>();
  const listeners = new Set<(world: string) => void>();
  /** Changes run one after the other, so two quick adds never overwrite each other. */
  let queue: Promise<unknown> = Promise.resolve();

  /** Null when storage failed: nothing is cached then, so a later call tries again. */
  async function read(world: string): Promise<readonly OwnPortal[] | null> {
    const have = loaded.get(world);
    if (have) return have;
    try {
      const stored = await kv.get<unknown>(PORTAL_KEY_PREFIX + world);
      const good = Array.isArray(stored) && stored.every(isPortal);
      if (stored !== null && !good) {
        console.warn(PORTAL_STORAGE_WARNING);
        await kv.set(`${PORTAL_KEY_PREFIX}${world}${PORTAL_UNREADABLE_SUFFIX}`, stored);
      }
      // a second read that finished first wins, so every caller sees one list
      return loaded.get(world) ?? (loaded.set(world, good ? stored : []), loaded.get(world) as readonly OwnPortal[]);
    } catch {
      console.warn(PORTAL_STORAGE_WARNING);
      return null;
    }
  }

  async function write(world: string, portals: readonly OwnPortal[]): Promise<boolean> {
    try {
      await kv.set(PORTAL_KEY_PREFIX + world, portals);
    } catch {
      console.warn(PORTAL_STORAGE_WARNING);
      return false;
    }
    loaded.set(world, portals);
    versions.set(world, (versions.get(world) ?? 0) + 1);
    for (const listener of [...listeners]) listener(world);
    return true;
  }

  function serial<T>(job: () => Promise<T>): Promise<T> {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  }

  const removeWhere = (world: string, gone: (portal: OwnPortal) => boolean): Promise<boolean> =>
    serial(async () => {
      const before = await read(world);
      if (!before) return false;
      const after = before.filter((portal) => !gone(portal));
      return after.length === before.length ? true : write(world, after);
    });

  /** Adds the portal, or replaces the one with `replacing` as its id. */
  const save = (world: string, spec: OwnPortalSpec, replacing: string | null): Promise<AddPortalResult> =>
    serial(async (): Promise<AddPortalResult> => {
      const { keyword, ...rest } = spec;
      const command = portalCommand(keyword);
      if (!command) return { ok: false, reason: 'keyword' };
      if (!rest.from || !rest.to) return { ok: false, reason: 'room' };
      if (rest.from === rest.to) return { ok: false, reason: 'same-room' };
      const before = await read(world);
      if (!before) return { ok: false, reason: 'storage' };
      if (replacing !== null && !before.some((p) => p.id === replacing)) return { ok: false, reason: 'missing' };
      if (before.some((p) => p.id !== replacing && p.from === rest.from && p.command === command)) return { ok: false, reason: 'duplicate' };
      const portal: OwnPortal = { ...rest, id: replacing ?? mintId('l', new Set(before.map((p) => p.id)), random), command };
      const after = replacing === null ? [...before, portal] : before.map((p) => (p.id === replacing ? portal : p));
      return (await write(world, after)) ? { ok: true, portal } : { ok: false, reason: 'storage' };
    });

  return {
    list: async (world) => (await read(world)) ?? [],
    add: (world, spec) => save(world, spec, null),
    update: (world, portalId, spec) => save(world, spec, portalId),
    remove: (world, portalId) => removeWhere(world, (portal) => portal.id === portalId),
    removeTouching: (world, roomId) => removeWhere(world, (portal) => portal.from === roomId || portal.to === roomId),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: (world) => versions.get(world) ?? 0,
  };
}
