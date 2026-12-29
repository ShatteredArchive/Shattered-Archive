import { cloneJson, type Area, type Continent, type Link, type MapFile, type Room, type Subzone, type TypedLink } from '@shatteredarchive/shattered-maps-core';
import type { Removal, RemovableKind } from '../remove';

/**
 * What the person changed in the shared map, as the parts that differ from the copy the server holds: the unit a draft keeps (the browser's
 * storage holds a few megabytes, and the DSL map alone is tens of megabytes, so a draft of the whole map was refused on the first move).
 * Each level carries only its own fields (a continent without its areas, an area without its subzones, a subzone without its rooms), a room
 * and a link are whole; a thing that is new or changed is listed, a thing that is unchanged is not.
 *
 * The editor moves, edits, adds and removes what the account added; it never re-parents anything, so a thing under another parent makes
 * `diffMap` answer "not expressible" rather than a patch that would quietly lose it.
 */
export interface MapPatch {
  /** Present only when the stamp changed; `null` is "absent". */
  generatedAt?: string | null;
  continents: Omit<Continent, 'areas'>[];
  areas: { continentId: string; area: Omit<Area, 'subzones'> }[];
  subzones: { areaId: string; subzone: Omit<Subzone, 'rooms'> }[];
  rooms: { subzoneId: string; room: Room }[];
  links: Link[];
  typedLinks: TypedLink[];
  /** What is gone, by the server's entry kinds. */
  removed: Removal[];
}

export type DiffResult = { ok: true; patch: MapPatch } | { ok: false };

interface Entry {
  parent: string;
  json: string;
}
interface Index {
  continents: Map<string, Entry>;
  areas: Map<string, Entry>;
  subzones: Map<string, Entry>;
  rooms: Map<string, Entry>;
  links: Map<string, Entry>;
  typedLinks: Map<string, Entry>;
}

const ROOT = '';
/** Everything of an object except one of its list fields, as text: the thing's own fields. */
const own = (value: object, list: string): string => JSON.stringify({ ...value, [list]: undefined });

function indexOf(map: MapFile): Index {
  const index: Index = { continents: new Map(), areas: new Map(), subzones: new Map(), rooms: new Map(), links: new Map(), typedLinks: new Map() };
  for (const c of map.continents) {
    index.continents.set(c.id, { parent: ROOT, json: own(c, 'areas') });
    for (const a of c.areas) {
      index.areas.set(a.id, { parent: c.id, json: own(a, 'subzones') });
      for (const s of a.subzones) {
        index.subzones.set(s.id, { parent: a.id, json: own(s, 'rooms') });
        for (const r of s.rooms) index.rooms.set(r.id, { parent: s.id, json: JSON.stringify(r) });
      }
    }
  }
  for (const l of map.links) index.links.set(l.id, { parent: ROOT, json: JSON.stringify(l) });
  for (const l of map.typedLinks ?? []) index.typedLinks.set(l.id, { parent: ROOT, json: JSON.stringify(l) });
  return index;
}

// the copy the server holds is indexed once (it is the same object until the next load or save), so each draft only reads the changed map
const baseIndexes = new WeakMap<MapFile, Index>();
const baseIndex = (map: MapFile): Index => {
  let index = baseIndexes.get(map);
  if (!index) {
    index = indexOf(map);
    baseIndexes.set(map, index);
  }
  return index;
};

const KIND: Record<keyof Index, RemovableKind> = { continents: 'continent', areas: 'area', subzones: 'subzone', rooms: 'room', links: 'link', typedLinks: 'typed-link' };

/** What `next` changed against `base`; `{ ok: false }` when it also re-parented something, which a patch cannot say. */
export function diffMap(base: MapFile, next: MapFile): DiffResult {
  const before = baseIndex(base);
  const patch: MapPatch = { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], removed: [] };
  const seen: Record<keyof Index, Set<string>> = { continents: new Set(), areas: new Set(), subzones: new Set(), rooms: new Set(), links: new Set(), typedLinks: new Set() };
  let ok = true;
  /** Whether a thing is new or different; a known thing under another parent cannot be said. */
  const changed = (kind: keyof Index, id: string, parent: string, json: string): boolean => {
    seen[kind].add(id);
    const was = before[kind].get(id);
    if (!was) return true;
    if (was.parent !== parent) ok = false;
    return was.json !== json;
  };

  for (const c of next.continents) {
    if (changed('continents', c.id, ROOT, own(c, 'areas'))) {
      const { areas: _areas, ...head } = c;
      patch.continents.push(head);
    }
    for (const a of c.areas) {
      if (changed('areas', a.id, c.id, own(a, 'subzones'))) {
        const { subzones: _subzones, ...head } = a;
        patch.areas.push({ continentId: c.id, area: head });
      }
      for (const s of a.subzones) {
        if (changed('subzones', s.id, a.id, own(s, 'rooms'))) {
          const { rooms: _rooms, ...head } = s;
          patch.subzones.push({ areaId: a.id, subzone: head });
        }
        for (const r of s.rooms) if (changed('rooms', r.id, s.id, JSON.stringify(r))) patch.rooms.push({ subzoneId: s.id, room: r });
      }
    }
  }
  for (const l of next.links) if (changed('links', l.id, ROOT, JSON.stringify(l))) patch.links.push(l);
  for (const l of next.typedLinks ?? []) if (changed('typedLinks', l.id, ROOT, JSON.stringify(l))) patch.typedLinks.push(l);
  if ((next.generatedAt ?? null) !== (base.generatedAt ?? null)) patch.generatedAt = next.generatedAt ?? null;

  for (const kind of Object.keys(seen) as (keyof Index)[]) for (const id of before[kind].keys()) if (!seen[kind].has(id)) patch.removed.push({ kind: KIND[kind], id });
  return ok ? { ok: true, patch } : { ok: false };
}

/** Puts `source`'s fields on `target` (in place, so the object keeps its place in the map), dropping the fields `source` lacks, except the kept list. */
function replaceOwn(target: object, source: object, keep?: string): void {
  const t = target as Record<string, unknown>;
  for (const key of Object.keys(t)) if (key !== keep && !(key in source)) delete t[key];
  Object.assign(t, source);
}

/**
 * The map with the patch put on it, as a new object (`base` is not changed), or `null` when the patch does not fit the map it is put on: a
 * thing that names a parent the map does not have. A patch fits the revision it was made from; the caller only applies it to that one.
 */
export function applyPatch(base: MapFile, patch: MapPatch): MapFile | null {
  const out = cloneJson(base);
  const continents = new Map(out.continents.map((c) => [c.id, c]));
  const areas = new Map(out.continents.flatMap((c) => c.areas).map((a) => [a.id, a]));
  const subzones = new Map(out.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones)).map((s) => [s.id, s]));
  const rooms = new Map(out.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms))).map((r) => [r.id, r]));
  const links = new Map(out.links.map((l) => [l.id, l]));
  const typedLinks = new Map((out.typedLinks ?? []).map((l) => [l.id, l]));

  for (const head of patch.continents) {
    const have = continents.get(head.id);
    if (have) replaceOwn(have, head, 'areas');
    else {
      const made: Continent = { ...head, areas: [] };
      out.continents.push(made);
      continents.set(made.id, made);
    }
  }
  for (const { continentId, area } of patch.areas) {
    const have = areas.get(area.id);
    if (have) {
      replaceOwn(have, area, 'subzones');
      continue;
    }
    const parent = continents.get(continentId);
    if (!parent) return null;
    const made: Area = { ...area, subzones: [] };
    parent.areas.push(made);
    areas.set(made.id, made);
  }
  for (const { areaId, subzone } of patch.subzones) {
    const have = subzones.get(subzone.id);
    if (have) {
      replaceOwn(have, subzone, 'rooms');
      continue;
    }
    const parent = areas.get(areaId);
    if (!parent) return null;
    const made: Subzone = { ...subzone, rooms: [] };
    parent.subzones.push(made);
    subzones.set(made.id, made);
  }
  for (const { subzoneId, room } of patch.rooms) {
    const have = rooms.get(room.id);
    if (have) {
      replaceOwn(have, room);
      continue;
    }
    const parent = subzones.get(subzoneId);
    if (!parent) return null;
    parent.rooms.push(room);
    rooms.set(room.id, room);
  }
  for (const link of patch.links) {
    const have = links.get(link.id);
    if (have) replaceOwn(have, link);
    else out.links.push(link);
  }
  if (patch.typedLinks.length > 0) {
    out.typedLinks ??= [];
    for (const link of patch.typedLinks) {
      const have = typedLinks.get(link.id);
      if (have) replaceOwn(have, link);
      else out.typedLinks.push(link);
    }
  }
  if (patch.removed.length > 0) {
    const gone = (kind: RemovableKind): Set<string> => new Set(patch.removed.filter((r) => r.kind === kind).map((r) => r.id));
    const [goneContinents, goneAreas, goneSubzones, goneRooms, goneLinks, goneTyped] = [gone('continent'), gone('area'), gone('subzone'), gone('room'), gone('link'), gone('typed-link')];
    out.continents = out.continents.filter((c) => !goneContinents.has(c.id));
    for (const c of out.continents) {
      c.areas = c.areas.filter((a) => !goneAreas.has(a.id));
      for (const a of c.areas) {
        a.subzones = a.subzones.filter((s) => !goneSubzones.has(s.id));
        for (const s of a.subzones) s.rooms = s.rooms.filter((r) => !goneRooms.has(r.id));
      }
    }
    out.links = out.links.filter((l) => !goneLinks.has(l.id));
    if (out.typedLinks) {
      out.typedLinks = out.typedLinks.filter((l) => !goneTyped.has(l.id));
      if (out.typedLinks.length === 0) delete out.typedLinks;
    }
  }
  if ('generatedAt' in patch) {
    if (patch.generatedAt === null || patch.generatedAt === undefined) delete out.generatedAt;
    else out.generatedAt = patch.generatedAt;
  }
  return out;
}

/** True when the patch changes nothing. */
export const isEmptyPatch = (p: MapPatch): boolean =>
  p.continents.length + p.areas.length + p.subzones.length + p.rooms.length + p.links.length + p.typedLinks.length + p.removed.length === 0 && !('generatedAt' in p);
