/**
 * Putting a reviewed submission into the published map: what the map editor server does when a builder accepts items. All accepted items go in
 * or none do, and the input is never modified. Items are named `room:<id>`, `portal:<index>` and `route:<id>`. A submitted room whose id is
 * already in the map is not rewritten: it only fills exit slots that are empty or lead nowhere known.
 */

import { createArea, createContinent, createLink, createRoom, createSubzone, createTypedLink, readableId, type CreateMeta, type Created } from './create.js';
import { buildIndex } from './hierarchy.js';
import { DIRECTIONS, cloneJson, type MapFile } from './schema.js';
import { readSubmission, type MapSubmission, type NamedRoute, type Read, type SubmittedPlace } from './submission.js';

export const roomKey = (id: string): string => `room:${id}`;
export const portalKey = (index: number): string => `portal:${index}`;
export const routeKey = (id: string): string => `route:${id}`;

export const submissionKeys = (submission: MapSubmission): string[] => [
  ...submission.rooms.map((r) => roomKey(r.id)),
  ...submission.portals.map((_, i) => portalKey(i)),
  ...submission.routes.map((r) => routeKey(r.id)),
];

/** What a reviewer may change before accepting. */
export interface SubmissionEdits {
  [key: string]: { title?: string; description?: string; sector?: string; command?: string; to?: string; name?: string };
}

const EDITABLE: Record<string, readonly string[]> = { room: ['title', 'description', 'sector'], portal: ['command', 'to'], route: ['name'] };

/** The submission with the reviewer's changes, read again by the same strict rules as when it was sent. */
export function editSubmission(submission: MapSubmission, edits: SubmissionEdits): Read<MapSubmission> {
  const next = cloneJson(submission);
  const targets = new Map<string, object>([
    ...next.rooms.map((r): [string, object] => [roomKey(r.id), r]),
    ...next.portals.map((p, i): [string, object] => [portalKey(i), p]),
    ...next.routes.map((r): [string, object] => [routeKey(r.id), r]),
  ]);
  for (const [key, change] of Object.entries(edits)) {
    const target = targets.get(key);
    if (!target) return { ok: false, reason: `There is no item ${key.slice(0, 80)} in this submission.` };
    const allowed = EDITABLE[key.slice(0, key.indexOf(':'))] as readonly string[];
    const field = Object.keys(change).find((f) => !allowed.includes(f));
    if (field !== undefined) return { ok: false, reason: `${key.slice(0, 80)} has no field a reviewer changes called ${field.slice(0, 40)}.` };
    Object.assign(target, change);
    // an emptied optional text is removed rather than stored empty
    for (const optional of ['description', 'sector'] as const) if ((target as Record<string, unknown>)[optional] === '') delete (target as Record<string, unknown>)[optional];
  }
  return readSubmission(next);
}

export type Applied = { ok: true; map: MapFile; routes: NamedRoute[] } | { ok: false; reason: string };

class Refused extends Error {}

const made = (result: Created): { map: MapFile; id: string } => {
  if (!result.ok) throw new Refused(result.reason);
  return result;
};

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The subzone a submitted place names, created (continent, area, subzone) where the map does not have it. */
function placeFor(map: MapFile, place: SubmittedPlace, meta: CreateMeta): { map: MapFile; subzoneId: string } {
  let next = map;
  let continent = next.continents.find((c) => c.id === place.continentId) ?? next.continents.find((c) => sameName(c.name, place.continent));
  if (!continent) {
    const created = made(createContinent(next, place.continent, meta));
    next = created.map;
    continent = next.continents.find((c) => c.id === created.id)!;
  }
  let area = continent.areas.find((a) => a.id === place.areaId) ?? continent.areas.find((a) => sameName(a.name, place.area));
  if (!area) {
    const created = made(createArea(next, continent.id, place.area, meta));
    next = created.map;
    area = next.continents.flatMap((c) => c.areas).find((a) => a.id === created.id)!;
  }
  const subzone = area.subzones.find((s) => s.id === place.subzoneId) ?? area.subzones.find((s) => sameName(s.name, place.subzone));
  if (subzone) return { map: next, subzoneId: subzone.id };
  const created = made(createSubzone(next, area.id, { name: place.subzone }, meta));
  return { map: created.map, subzoneId: created.id };
}

export function applySubmission(
  map: MapFile,
  routes: readonly NamedRoute[],
  submission: MapSubmission,
  accept: readonly string[],
  meta: CreateMeta,
): Applied {
  const wanted = new Set(accept);
  const unknown = accept.find((key) => !submissionKeys(submission).includes(key));
  if (unknown !== undefined) return { ok: false, reason: `There is no item ${unknown.slice(0, 80)} in this submission.` };
  try {
    let next = cloneJson(map);
    const nextRoutes = cloneJson(routes) as NamedRoute[];
    /** Submitted room id to the id it has in the published map. */
    const ids = new Map<string, string>();
    const published = buildIndex(next).rooms;
    for (const [id, location] of published) ids.set(id, location.room.aliasOf ?? id);

    const rooms = submission.rooms.filter((r) => wanted.has(roomKey(r.id)));
    for (const room of rooms) {
      if (ids.has(room.id)) continue;
      const place = placeFor(next, room.place, meta);
      const created = made(createRoom(place.map, place.subzoneId, { title: room.title, sector: room.sector }, meta));
      next = created.map;
      if (room.description !== undefined) buildIndex(next).rooms.get(created.id)!.room.description = room.description;
      ids.set(room.id, created.id);
    }

    for (const room of rooms) {
      const from = ids.get(room.id)!;
      for (const dir of DIRECTIONS) {
        const target = room.exits[dir];
        if (target === undefined) continue;
        const to = target === null ? null : (ids.get(target) ?? null);
        if (to === from) continue;
        const index = buildIndex(next);
        const slot = index.rooms.get(from)!.room.exits[dir];
        if (slot === undefined) {
          next = made(createLink(next, { from, dir, to }, meta)).map;
          continue;
        }
        const link = next.links.find((l) => l.id === slot)!;
        if (link.state !== 'unknown-target' || to === null) continue;
        link.to = to;
        link.state = 'confirmed';
        link.confidence = 0.95;
        link.offPage = index.rooms.get(to)!.areaId !== index.rooms.get(from)!.areaId;
      }
    }

    const resolve = (id: string, what: string): string => {
      const found = ids.get(id);
      if (found === undefined) throw new Refused(`${what} uses a room that is neither published nor accepted (${id}).`);
      return found;
    };

    for (const [i, portal] of submission.portals.entries()) {
      if (!wanted.has(portalKey(i))) continue;
      const from = resolve(portal.from, `The portal “${portal.command}”`);
      const to = resolve(portal.to, `The portal “${portal.command}”`);
      if ((next.typedLinks ?? []).some((t) => t.from === from && t.command === portal.command && t.to === to)) continue;
      next = made(createTypedLink(next, { from, command: portal.command, to }, meta)).map;
    }

    const index = buildIndex(next);
    for (const route of submission.routes) {
      if (!wanted.has(routeKey(route.id))) continue;
      const steps = route.rooms.map((id) => resolve(id, `The route “${route.name}”`)).filter((id, i, all) => i === 0 || all[i - 1] !== id);
      if (steps.length < 2) return { ok: false, reason: `The route “${route.name}” has fewer than two rooms in the published map.` };
      const at = route.publishedId === undefined ? -1 : nextRoutes.findIndex((r) => r.id === route.publishedId);
      const id = at === -1 ? (nextRoutes.some((r) => r.id === route.id) ? readableId('s', route.id, new Set(nextRoutes.map((r) => r.id))) : route.id) : nextRoutes[at]!.id;
      const entry: NamedRoute = {
        id,
        name: route.name,
        rooms: steps,
        waypoints: route.waypoints.map((w) => ids.get(w)!),
        areaIds: [...new Set(steps.map((step) => index.rooms.get(step)!.areaId))],
      };
      if (at === -1) nextRoutes.push(entry);
      else nextRoutes[at] = entry;
    }
    return { ok: true, map: next, routes: nextRoutes };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, reason: error.message };
    throw error;
  }
}

/** The routes whose every room the map still has: what may be published with it. */
export function publishableRoutes(map: MapFile, routes: readonly NamedRoute[]): NamedRoute[] {
  const rooms = buildIndex(map).rooms;
  return routes.filter((route) => route.rooms.every((id) => rooms.has(id) && rooms.get(id)!.room.aliasOf === undefined));
}
