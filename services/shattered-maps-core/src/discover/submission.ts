// services/shattered-maps-core/src/discover/submission.ts
//
// What Copilot sends when it has found rooms the map does not hold (`POST /contribute/mapdiscovery`, the DSL's world; `/contribute/mapdiscovery/sandbox`, the
// Simulacrum's, local only). The C# validator (Server.Dsl/MapDiscovery) holds the same rules; this is the client's strict copy, run before anything is sent.
//
// Pure. The world is NOT typed by anyone: the caller stamps it from the connection it learned the rooms on (ED1), and the validator refuses a payload whose anchor
// room is not a room of that world's own map layer (the DSL's audited layer's room ids start with `az`, the Simulacrum's with `mr`). No character name, no
// connection id, no description text goes in: a map finding is about the world, not the player (Personal data stays out; docs/standards/data-classification.md).

import { DIRECTIONS, type Direction } from '../schema.js';

export const DISCOVERY_WORLDS = ['dsl', 'sandbox'] as const;
export type DiscoveryWorld = (typeof DISCOVERY_WORLDS)[number];

/** The prefix of a room id of each world's own map layer. The two never overlap, so an id says which world it belongs to. */
export const DISCOVERY_ROOM_PREFIX: Readonly<Record<DiscoveryWorld, string>> = { dsl: 'az', sandbox: 'mr' };

export const DISCOVERY_LIMITS = { rooms: 60, exitsPerRoom: 10, title: 120, maxSeen: 100_000 } as const;

export interface DiscoveryExit {
  dir: Direction;
  /** The room of this payload the exit leads to, when Copilot walked it. */
  toKey?: string;
  /** The title the game's `exit` command names for the target. */
  toTitle?: string;
}

export interface DiscoveryRoom {
  /** A name for the room inside this payload only. */
  key: string;
  title: string;
  sector?: string;
  /** A hash of the description, never the text. */
  descKey?: string;
  seen: number;
  exits: DiscoveryExit[];
}

export interface MapDiscoveryRequest {
  world: DiscoveryWorld;
  anchor: { roomId: string; title: string };
  rooms: DiscoveryRoom[];
  session: string;
  /** `YYYY-MM-DD`. */
  day: string;
  /** `copilot`: the training companion; `player`: a client that was allowed to share unknown rooms. Either way the rooms stay "maybe" rooms until confirmed. */
  source: 'copilot' | 'player';
}

export type DiscoveryCheck = { ok: true; request: MapDiscoveryRequest } | { ok: false; errors: string[] };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEY = /^[a-z0-9]{1,16}$/;
const SESSION = /^[A-Za-z0-9_-]{1,64}$/;
const HEX = /^[0-9a-f]{8,64}$/;
const SECTOR = /^[a-z_]{1,24}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A control character anywhere (a colour code, a tab, a newline) makes a title unusable as an identifier. */
function hasControl(text: string): boolean {
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function title(value: unknown, what: string, errors: string[]): void {
  if (typeof value !== 'string' || value.trim() === '') errors.push(`${what} is missing.`);
  else if (value.length > DISCOVERY_LIMITS.title) errors.push(`${what} is too long (max ${DISCOVERY_LIMITS.title}).`);
  else if (hasControl(value)) errors.push(`${what} contains invalid characters.`);
}

/** Unknown keys are refused (the reader is strict, so a typo or a smuggled field is an error, never ignored). */
function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], what: string, errors: string[]): void {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) errors.push(`${what} has an unknown field "${key}".`);
}

/** Is `day` a real calendar date, not before 2000 and not after tomorrow (UTC) of `now`? */
function realDay(day: string, now: Date): boolean {
  if (!DAY.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return false;
  return parsed.getUTCFullYear() >= 2000 && parsed.getTime() <= now.getTime() + 24 * 3_600_000;
}

/**
 * Checks a discovery for `world`. Every problem is listed (not only the first), so a producer sees them all at once. The world is the connection's, given
 * by the caller; a payload that names another is refused.
 */
export function validateMapDiscovery(input: unknown, world: DiscoveryWorld, now: Date = new Date()): DiscoveryCheck {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ['The request must be an object.'] };
  onlyKeys(input, ['world', 'anchor', 'rooms', 'session', 'day', 'source'], 'the request', errors);

  if (input.world !== world) errors.push(`world must be "${world}" (the world of the connection).`);
  if (input.source !== 'copilot' && input.source !== 'player') errors.push('source must be "copilot" or "player".');
  if (typeof input.session !== 'string' || !SESSION.test(input.session)) errors.push('session must be letters, digits, "_" and "-", at most 64.');
  if (typeof input.day !== 'string' || !realDay(input.day, now)) errors.push('day must be a real date, YYYY-MM-DD, between 2000 and tomorrow.');

  const anchor = input.anchor;
  if (!isRecord(anchor)) errors.push('anchor is missing.');
  else {
    onlyKeys(anchor, ['roomId', 'title'], 'anchor', errors);
    const id = anchor.roomId;
    if (typeof id !== 'string' || id.length > 64 || !SLUG.test(id)) errors.push('anchor.roomId must be a room id (lower-case letters, digits, hyphens).');
    else if (!id.startsWith(DISCOVERY_ROOM_PREFIX[world])) errors.push(`anchor.roomId is not a room of the ${world} map.`);
    title(anchor.title, 'anchor.title', errors);
  }

  const rooms = input.rooms;
  if (!Array.isArray(rooms) || rooms.length === 0) errors.push('rooms must hold at least one room.');
  else if (rooms.length > DISCOVERY_LIMITS.rooms) errors.push(`rooms holds more than ${DISCOVERY_LIMITS.rooms} rooms.`);
  else {
    const keys = new Set<string>();
    for (const room of rooms) {
      const key = isRecord(room) ? room.key : undefined;
      if (typeof key !== 'string' || !KEY.test(key)) errors.push('room.key must be 1 to 16 lower-case letters or digits.');
      else if (keys.has(key)) errors.push(`room.key "${key}" is used twice.`);
      else keys.add(key);
    }
    for (const room of rooms) {
      if (!isRecord(room)) {
        errors.push('a room must be an object.');
        continue;
      }
      const label = `room "${String(room.key)}"`;
      onlyKeys(room, ['key', 'title', 'sector', 'descKey', 'seen', 'exits'], label, errors);
      title(room.title, `${label} title`, errors);
      if (room.sector !== undefined && (typeof room.sector !== 'string' || !SECTOR.test(room.sector))) errors.push(`${label} sector is not a sector name.`);
      if (room.descKey !== undefined && (typeof room.descKey !== 'string' || !HEX.test(room.descKey))) errors.push(`${label} descKey must be a hex hash.`);
      if (!Number.isInteger(room.seen) || (room.seen as number) < 1 || (room.seen as number) > DISCOVERY_LIMITS.maxSeen) errors.push(`${label} seen must be 1 to ${DISCOVERY_LIMITS.maxSeen}.`);
      if (!Array.isArray(room.exits) || room.exits.length > DISCOVERY_LIMITS.exitsPerRoom) {
        errors.push(`${label} must have a list of at most ${DISCOVERY_LIMITS.exitsPerRoom} exits.`);
        continue;
      }
      const dirs = new Set<string>();
      for (const exit of room.exits) {
        if (!isRecord(exit) || typeof exit.dir !== 'string' || !(DIRECTIONS as readonly string[]).includes(exit.dir)) {
          errors.push(`${label} has an exit with no direction of the game.`);
          continue;
        }
        onlyKeys(exit, ['dir', 'toKey', 'toTitle'], `${label} exit ${exit.dir}`, errors);
        if (dirs.has(exit.dir)) errors.push(`${label} has two exits ${exit.dir}.`);
        dirs.add(exit.dir);
        if (exit.toKey !== undefined && (typeof exit.toKey !== 'string' || !keys.has(exit.toKey))) errors.push(`${label} exit ${exit.dir} points at a room not in the payload.`);
        if (exit.toTitle !== undefined) title(exit.toTitle, `${label} exit ${exit.dir} toTitle`, errors);
      }
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, request: input as unknown as MapDiscoveryRequest };
}
