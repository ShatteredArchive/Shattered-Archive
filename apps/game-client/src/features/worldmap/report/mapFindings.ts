// apps/game-client/src/features/worldmap/report/mapFindings.ts
//
// Tells the site, once each, where the published map is wrong or incomplete, as the player's own walking found it: an exit the game refused
// from a room the client was sure of (`missing`), a door that was shut where the map has none (`shut`), and a room the map does not know. The
// owner's approval job reads them (docs/game/contribute.md). A finding is about the world, never the player: no character name, no connection id,
// no description text.
//
// LOCAL-ONLY for now (index.ts loads this module only in a local build) and OFF by default: each kind needs its own setting. One report per
// finding, ever: a sent one is written to the store, a duplicate answer (409) counts as sent, and a refusal that retrying cannot change (400, 413)
// is written as well so it is not sent again. A busy or unreachable site (429, 5xx, no answer) is not written, and is not retried again by this page.

import { OPPOSITE, validateMapDiscovery, type Direction } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';
import { normalizeExit } from '../../movement/classifyMovement';
import { MAP_FINDINGS_BUNDLE_MARKER } from './marker';

/** The one world a finding is taken in: the Simulacrum's rooms are never reported to the site. */
export const FINDINGS_WORLD = 'dsl';
/** The room ids of that world's own map layer. */
const ROOM_ID = /^az[a-z0-9-]{1,60}$/;
const MAX_TITLE = 120;
const SENT_PREFIX = 'sent|';

export type ExitKind = 'missing' | 'shut';

export interface FindingWants {
  exits: boolean;
  rooms: boolean;
}

export interface MapFindingsDeps {
  /** Remembers what was sent, between sessions. */
  store: KvStore;
  /** What the player allowed, read at every finding. */
  wants: () => FindingWants;
  /** Posts a body to a contribute route of the site; resolves with the HTTP status, or null when there was no answer. */
  post: (path: '/contribute/mapexit' | '/contribute/mapdiscovery', body: unknown) => Promise<number | null>;
  now?: () => Date;
  /** An opaque id of this page's exploration. */
  session?: string;
}

/** A room entered from a room the client was sure of that the map does not know. */
export interface UnknownRoom {
  anchor: { roomId: string; title: string };
  /** The move that led from the anchor into the room. */
  move: Direction;
  title: string;
  /** The exits the game showed. */
  exits: readonly string[];
}

export interface MapFindings {
  exit(kind: ExitKind, roomId: string, dir: string, title: string): Promise<void>;
  room(room: UnknownRoom): Promise<void>;
}

function clean(title: string): string {
  return title.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
}

function randomSession(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto?.getRandomValues?.(bytes);
  return `p${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function createMapFindings(deps: MapFindingsDeps): MapFindings {
  const now = deps.now ?? ((): Date => new Date());
  const session = deps.session ?? randomSession();
  /** Settled in this page (sent or refused for good), so the store is read once per finding. */
  const settled = new Set<string>();
  /** In flight now, or failed to reach the site in this page: not tried again until the page is reloaded. */
  const attempted = new Set<string>();

  async function send(key: string, path: '/contribute/mapexit' | '/contribute/mapdiscovery', body: unknown): Promise<void> {
    if (settled.has(key) || attempted.has(key)) return;
    attempted.add(key);
    try {
      if ((await deps.store.get(SENT_PREFIX + key)) !== null) {
        settled.add(key);
        return;
      }
      const status = await deps.post(path, body);
      // sent, already there, or refused in a way that sending again cannot change
      if (status === 200 || status === 409 || status === 400 || status === 413) {
        settled.add(key);
        // the marker rides along in each record, so it is in every local bundle (the production check looks for it, and a bundler may not drop a string that is used)
        await deps.store.set(SENT_PREFIX + key, { status, day: now().toISOString().slice(0, 10), build: MAP_FINDINGS_BUNDLE_MARKER });
      }
    } catch {
      // a store or a connection that fails never disturbs the map: the finding stays unsent and this page does not try it again
    }
  }

  return {
    async exit(kind, roomId, dir, title) {
      if (!deps.wants().exits) return;
      const direction = normalizeExit(dir);
      const shown = clean(title);
      if (direction === null || shown === '' || !ROOM_ID.test(roomId)) return;
      await send(`exit|${kind}|${roomId}|${direction}`, '/contribute/mapexit', {
        world: FINDINGS_WORLD,
        kind,
        roomId,
        dir: direction,
        title: shown,
        day: now().toISOString().slice(0, 10),
        source: 'player',
      });
    },

    async room(room) {
      if (!deps.wants().rooms) return;
      const title = clean(room.title);
      const anchorTitle = clean(room.anchor.title);
      if (title === '' || anchorTitle === '' || !ROOM_ID.test(room.anchor.roomId)) return;
      const exits: { dir: Direction; toTitle?: string }[] = [];
      const seen = new Set<Direction>();
      for (const shown of room.exits) {
        const dir = normalizeExit(String(shown));
        if (dir === null || seen.has(dir)) continue;
        seen.add(dir);
        // the way back is the one thing known about where an exit leads: it names the room the player came from
        exits.push(dir === OPPOSITE[room.move] ? { dir, toTitle: anchorTitle } : { dir });
      }
      const body = {
        world: FINDINGS_WORLD,
        anchor: { roomId: room.anchor.roomId, title: anchorTitle },
        rooms: [{ key: 'r1', title, seen: 1, exits }],
        session,
        day: now().toISOString().slice(0, 10),
        source: 'player',
      };
      // the site's own checks, run here first: a finding that would be refused is not sent
      const checked = validateMapDiscovery(body, FINDINGS_WORLD, now());
      const key = `room|${room.anchor.roomId}|${room.move}|${title.toLowerCase()}`;
      if (!checked.ok) {
        settled.add(key);
        return;
      }
      await send(key, '/contribute/mapdiscovery', body);
    },
  };
}
