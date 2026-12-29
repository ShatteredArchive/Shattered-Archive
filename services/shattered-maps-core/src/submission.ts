/**
 * What a player may send for review (`map-submission/1`): their own rooms, their own fixed portals and their named routes. The site, the
 * sync job and the map editor server each read it with the same rules (the C# twin is `MapSubmission.cs` in the DSL repository; the shared
 * fixture `fixtures/map-submission.json` is read by both test suites). Strict: an unknown field, a wrong type or a list over its cap refuses the
 * whole document. Pure: no clock, no storage.
 */

import { COMMAND_PATTERN, DIRECTIONS, ID_PATTERN, LIMITS, type Direction } from './schema.js';

export const SUBMISSION_FORMAT = 'map-submission/1';

export const SUBMISSION_LIMITS = {
  /** The most bytes of one submission as JSON text. */
  bytes: 256 * 1024,
  rooms: 100,
  portals: 200,
  routes: 10,
  routeName: 80,
  routeRooms: 1000,
  routeAreas: 100,
  waypoints: 20,
  description: 4000,
} as const;

/** A way through the map that has a name. `waypoints` are rooms of it a follower must pass when the exact steps are not followed. */
export interface NamedRoute {
  id: string;
  name: string;
  rooms: string[];
  waypoints: string[];
  /** The areas the rooms are in, so following it knows what to load. */
  areaIds: string[];
  /** The published route this one corrects or replaces. */
  publishedId?: string;
}

export interface SubmittedPlace {
  continentId?: string;
  continent: string;
  areaId?: string;
  area: string;
  subzoneId?: string;
  subzone: string;
}

export interface SubmittedRoom {
  id: string;
  title: string;
  sector?: string;
  description?: string;
  place: SubmittedPlace;
  /** Direction to the room it leads to, or `null` when that is not known. */
  exits: Partial<Record<Direction, string | null>>;
}

export interface SubmittedPortal {
  from: string;
  command: string;
  to: string;
}

export interface MapSubmission {
  format: typeof SUBMISSION_FORMAT;
  world: string;
  rooms: SubmittedRoom[];
  portals: SubmittedPortal[];
  routes: NamedRoute[];
}

export type Read<T> = { ok: true; value: T } | { ok: false; reason: string };

class Refused extends Error {}
const refuse = (reason: string): never => {
  throw new Refused(reason);
};

function record(value: unknown, where: string, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return refuse(`${where} is not an object`);
  const unknown = Object.keys(value).find((k) => !keys.includes(k));
  if (unknown !== undefined) return refuse(`${where} has an unknown field`);
  return value as Record<string, unknown>;
}

function text(value: unknown, where: string, max: number): string {
  if (typeof value !== 'string' || value.trim() === '' || value.length > max) return refuse(`${where} must be 1 to ${max} characters`);
  // control characters have no place in a title or a name; a description may have line breaks and tabs
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return refuse(`${where} has a control character`);
  return value;
}

const optional = (value: unknown, where: string, max: number): string | undefined => (value === undefined ? undefined : text(value, where, max));

function id(value: unknown, where: string): string {
  return typeof value === 'string' && ID_PATTERN.test(value) ? value : refuse(`${where} is not an id`);
}

function list<T>(value: unknown, where: string, max: number, each: (entry: unknown, where: string) => T): T[] {
  if (!Array.isArray(value)) return refuse(`${where} is not a list`);
  if (value.length > max) return refuse(`${where} holds more than ${max}`);
  return value.map((entry, i) => each(entry, `${where}[${i}]`));
}

function route(value: unknown, where: string): NamedRoute {
  const o = record(value, where, ['id', 'name', 'rooms', 'waypoints', 'areaIds', 'publishedId']);
  const rooms = list(o.rooms, `${where}.rooms`, SUBMISSION_LIMITS.routeRooms, id);
  if (rooms.length < 2) return refuse(`${where}.rooms needs at least two rooms`);
  if (rooms.some((room, i) => i > 0 && rooms[i - 1] === room)) return refuse(`${where}.rooms repeats a room in place`);
  const waypoints = list(o.waypoints, `${where}.waypoints`, SUBMISSION_LIMITS.waypoints, id);
  if (waypoints.some((w) => !rooms.includes(w))) return refuse(`${where}.waypoints names a room the route does not pass`);
  return {
    id: id(o.id, `${where}.id`),
    name: text(o.name, `${where}.name`, SUBMISSION_LIMITS.routeName),
    rooms,
    waypoints,
    areaIds: list(o.areaIds, `${where}.areaIds`, SUBMISSION_LIMITS.routeAreas, id),
    ...(o.publishedId === undefined ? {} : { publishedId: id(o.publishedId, `${where}.publishedId`) }),
  };
}

function place(value: unknown, where: string): SubmittedPlace {
  const o = record(value, where, ['continentId', 'continent', 'areaId', 'area', 'subzoneId', 'subzone']);
  const out: SubmittedPlace = {
    continent: text(o.continent, `${where}.continent`, LIMITS.shortText),
    area: text(o.area, `${where}.area`, LIMITS.shortText),
    subzone: text(o.subzone, `${where}.subzone`, LIMITS.shortText),
  };
  for (const key of ['continentId', 'areaId', 'subzoneId'] as const) if (o[key] !== undefined) out[key] = id(o[key], `${where}.${key}`);
  return out;
}

function room(value: unknown, where: string): SubmittedRoom {
  const o = record(value, where, ['id', 'title', 'sector', 'description', 'place', 'exits']);
  const exits: SubmittedRoom['exits'] = {};
  const given = record(o.exits, `${where}.exits`, DIRECTIONS);
  for (const dir of DIRECTIONS) if (given[dir] !== undefined) exits[dir] = given[dir] === null ? null : id(given[dir], `${where}.exits.${dir}`);
  const sector = optional(o.sector, `${where}.sector`, LIMITS.shortText);
  const description = optional(o.description, `${where}.description`, SUBMISSION_LIMITS.description);
  return {
    id: id(o.id, `${where}.id`),
    title: text(o.title, `${where}.title`, LIMITS.shortText),
    ...(sector === undefined ? {} : { sector }),
    ...(description === undefined ? {} : { description }),
    place: place(o.place, `${where}.place`),
    exits,
  };
}

function portal(value: unknown, where: string): SubmittedPortal {
  const o = record(value, where, ['from', 'command', 'to']);
  const command = text(o.command, `${where}.command`, LIMITS.command);
  if (!COMMAND_PATTERN.test(command)) return refuse(`${where}.command is not a command`);
  const out = { from: id(o.from, `${where}.from`), command, to: id(o.to, `${where}.to`) };
  return out.from === out.to ? refuse(`${where} leads back into its own room`) : out;
}

function guarded<T>(read: () => T): Read<T> {
  try {
    return { ok: true, value: read() };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.message };
    throw error;
  }
}

export const readNamedRoute = (value: unknown): Read<NamedRoute> => guarded(() => route(value, 'route'));

/** A parsed JSON value as a submission, or why it is not one. The size of its text is the caller's to check (`SUBMISSION_LIMITS.bytes`). */
export function readSubmission(value: unknown): Read<MapSubmission> {
  return guarded(() => {
    const o = record(value, 'submission', ['format', 'world', 'rooms', 'portals', 'routes']);
    if (o.format !== SUBMISSION_FORMAT) return refuse('submission.format is not one this reads');
    const out: MapSubmission = {
      format: SUBMISSION_FORMAT,
      world: id(o.world, 'submission.world'),
      rooms: list(o.rooms, 'submission.rooms', SUBMISSION_LIMITS.rooms, room),
      portals: list(o.portals, 'submission.portals', SUBMISSION_LIMITS.portals, portal),
      routes: list(o.routes, 'submission.routes', SUBMISSION_LIMITS.routes, route),
    };
    if (out.rooms.length + out.portals.length + out.routes.length === 0) return refuse('submission holds nothing');
    if (new Set(out.rooms.map((r) => r.id)).size !== out.rooms.length) return refuse('submission.rooms repeats an id');
    if (new Set(out.routes.map((r) => r.id)).size !== out.routes.length) return refuse('submission.routes repeats an id');
    return out;
  });
}
