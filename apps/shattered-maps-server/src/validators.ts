import { LIMITS, isPosition, validateMapFile, type AreaPlacement, type Coords, type MapFile } from '@shatteredarchive/shattered-maps-core';

import { badRequest, unprocessable } from './errors.js';

/**
 * Strict readers for what a save carries. The map goes through core's `validateMapFile`; the review log and the seed record
 * (`arranged`) are read here, by hand, because the Mapper's copy of those types lives in its own package. The Mapper's own readers
 * (`neutral/persist.ts`, `parseLog` and `parseArranged`) DROP what is malformed so a damaged browser copy still opens; these REFUSE it,
 * so nothing malformed is ever stored. Both read the golden fixture the same way (edge case HANDOFF-01).
 */

export type ItemKind = 'room' | 'link';
export type ReviewStatus = 'accepted' | 'rejected' | 'edited';

export interface Decision {
  kind: ItemKind;
  id: string;
  status: ReviewStatus;
  at: string;
  note: string;
  edits?: string[];
}

export interface ReviewLog {
  version: 1;
  decisions: Decision[];
}

export interface PositionSnapshot {
  continents: Record<string, AreaPlacement | null>;
  areas: Record<string, AreaPlacement | null>;
  rooms: Record<string, Coords | null>;
}

export const emptyLog = (): ReviewLog => ({ version: 1, decisions: [] });
export const emptySnapshot = (): PositionSnapshot => ({ continents: {}, areas: {}, rooms: {} });

export const READ_LIMITS = {
  decisions: 100_000,
  id: 200,
  at: 40,
  note: 2_000,
  edits: 50,
  editName: 100,
  snapshotEntries: 300_000,
  errorsShown: 5,
} as const;

const STATUSES: readonly string[] = ['accepted', 'rejected', 'edited'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const inGrid = (n: number): boolean => Math.abs(n) <= LIMITS.maxCoord;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

function readDecision(raw: unknown, index: number): Decision {
  const where = `log.decisions[${index}]`;
  if (!isObject(raw)) throw unprocessable('invalid-log', `${where} is not an object.`);
  if (raw.kind !== 'room' && raw.kind !== 'link') throw unprocessable('invalid-log', `${where}.kind must be "room" or "link".`);
  if (!text(raw.id, READ_LIMITS.id) || raw.id === '') throw unprocessable('invalid-log', `${where}.id must be text of 1 to ${READ_LIMITS.id} characters.`);
  if (typeof raw.status !== 'string' || !STATUSES.includes(raw.status)) throw unprocessable('invalid-log', `${where}.status must be accepted, rejected or edited.`);
  if (!text(raw.at, READ_LIMITS.at)) throw unprocessable('invalid-log', `${where}.at must be text of up to ${READ_LIMITS.at} characters.`);
  if (!text(raw.note, READ_LIMITS.note)) throw unprocessable('invalid-log', `${where}.note must be text of up to ${READ_LIMITS.note} characters.`);
  const out: Decision = { kind: raw.kind, id: raw.id, status: raw.status as ReviewStatus, at: raw.at, note: raw.note };
  if (raw.edits !== undefined) {
    if (!Array.isArray(raw.edits) || raw.edits.length > READ_LIMITS.edits || !raw.edits.every((e) => text(e, READ_LIMITS.editName))) {
      throw unprocessable('invalid-log', `${where}.edits must be a list of up to ${READ_LIMITS.edits} short names.`);
    }
    out.edits = raw.edits as string[];
  }
  return out;
}

export function readLog(raw: unknown): ReviewLog {
  if (!isObject(raw) || raw.version !== 1) throw unprocessable('invalid-log', 'log must be an object with version 1.');
  if (!Array.isArray(raw.decisions)) throw unprocessable('invalid-log', 'log.decisions must be a list.');
  if (raw.decisions.length > READ_LIMITS.decisions) throw unprocessable('invalid-log', `log.decisions holds more than ${READ_LIMITS.decisions} entries.`);
  return { version: 1, decisions: raw.decisions.map(readDecision) };
}

/** One coordinate: a whole number, or (host flag `FREE_PLACEMENT`) a position with at most two decimals. `z` is always whole. */
const coordinate = (free: boolean) => (v: unknown): v is number => (free ? isPosition(v) : isInt(v)) && inGrid(v as number);

const placementReader = (free: boolean) => {
  const n = coordinate(free);
  return (v: unknown): v is AreaPlacement => isObject(v) && n(v.x) && n(v.y) && (v.w === undefined || n(v.w)) && (v.h === undefined || n(v.h));
};
const coordsReader = (free: boolean) => {
  const n = coordinate(free);
  return (v: unknown): v is Coords => isObject(v) && n(v.x) && n(v.y) && isInt(v.z) && inGrid(v.z);
};

function readSection<T>(raw: unknown, name: string, ok: (v: unknown) => v is T): Record<string, T | null> {
  if (!isObject(raw)) throw unprocessable('invalid-arranged', `arranged.${name} must be an object.`);
  const out: Record<string, T | null> = {};
  for (const [id, value] of Object.entries(raw)) {
    if (id === '__proto__' || id.length === 0 || id.length > READ_LIMITS.id) throw unprocessable('invalid-arranged', `arranged.${name} has an id that is not allowed.`);
    if (value !== null && !ok(value)) throw unprocessable('invalid-arranged', `arranged.${name}["${id.slice(0, 40)}"] is not a position.`);
    out[id] = value;
  }
  return out;
}

/** `free`: positions may carry up to two decimals (the host flag). A save passes the flag; the stored copy is read with `true` so turning the flag off never makes a saved copy unreadable. */
export function readArranged(raw: unknown, free = false): PositionSnapshot {
  if (!isObject(raw)) throw unprocessable('invalid-arranged', 'arranged must be an object.');
  const place = placementReader(free);
  const out: PositionSnapshot = {
    continents: readSection(raw.continents, 'continents', place),
    areas: readSection(raw.areas, 'areas', place),
    rooms: readSection(raw.rooms, 'rooms', coordsReader(free)),
  };
  const entries = Object.keys(out.continents).length + Object.keys(out.areas).length + Object.keys(out.rooms).length;
  if (entries > READ_LIMITS.snapshotEntries) throw unprocessable('invalid-arranged', `arranged holds more than ${READ_LIMITS.snapshotEntries} entries.`);
  return out;
}

export function readMap(raw: unknown): MapFile {
  const verdict = validateMapFile(raw);
  if (verdict.ok) return verdict.map;
  const shown = verdict.errors.slice(0, READ_LIMITS.errorsShown);
  throw unprocessable('invalid-map', `The map is not valid: ${shown.join(' ')}${verdict.errors.length > shown.length ? ` (and ${verdict.errors.length - shown.length} more)` : ''}`, { errors: shown });
}

/** The first box or room position in the map that is not a whole number (`map.continents[0].areas[1].placement.x`), or `null`. Core accepts two decimals; a host with the flag off does not. */
export function firstFractionalPosition(map: MapFile): string | null {
  const whole = (v: unknown): boolean => v === undefined || v === null || Number.isInteger(v);
  const box = (p: AreaPlacement | null | undefined, path: string): string | null => {
    if (!p) return null;
    for (const key of ['x', 'y', 'w', 'h'] as const) if (!whole(p[key])) return `${path}.placement.${key}`;
    return null;
  };
  for (const [ci, continent] of map.continents.entries()) {
    const cp = `map.continents[${ci}]`;
    const hit = box(continent.placement, cp);
    if (hit) return hit;
    for (const [ai, area] of continent.areas.entries()) {
      const ap = `${cp}.areas[${ai}]`;
      const ahit = box(area.placement, ap);
      if (ahit) return ahit;
      for (const [si, subzone] of area.subzones.entries()) {
        for (const [ri, room] of subzone.rooms.entries()) {
          if (room.coords && (!whole(room.coords.x) || !whole(room.coords.y))) return `${ap}.subzones[${si}].rooms[${ri}].coords`;
        }
      }
    }
  }
  return null;
}

/** What a save body holds, every part checked. The base revision is checked first so a client that never loaded is told so before anything heavy is read. */
export interface SaveBody {
  baseRevision: number;
  map: MapFile;
  log: ReviewLog;
  arranged: PositionSnapshot;
}

/** `freePlacement`: the host flag. Off (the default), a position with a decimal is refused whole, with the path of the first one. */
export function readSaveBody(body: unknown, freePlacement = false): SaveBody {
  if (!isObject(body)) throw badRequest('bad-body', 'The save must be a JSON object.');
  if (body.baseRevision === undefined) throw badRequest('missing-base', 'The save says no revision it was based on. Load the map first.');
  if (!isInt(body.baseRevision) || body.baseRevision < 0) throw badRequest('bad-base', 'baseRevision must be a whole number from 0.');
  for (const field of ['map', 'log', 'arranged'] as const) {
    if (body[field] === undefined) throw badRequest('missing-field', `The save has no ${field}.`);
  }
  const map = readMap(body.map);
  if (!freePlacement) {
    const at = firstFractionalPosition(map);
    if (at !== null) throw unprocessable('free-placement-off', `The map has a position that is not a whole number (${at}). Free placement is off on this server.`, { at });
  }
  return { baseRevision: body.baseRevision, map, log: readLog(body.log), arranged: readArranged(body.arranged, freePlacement) };
}
