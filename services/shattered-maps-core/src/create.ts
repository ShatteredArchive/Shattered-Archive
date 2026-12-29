import { mintId } from './identity.js';
import { buildIndex } from './hierarchy.js';
import {
  COMMAND_PATTERN,
  LIMITS,
  SUBZONE_KINDS,
  cloneJson,
  isDirection,
  type Area,
  type Continent,
  type Direction,
  type Link,
  type MapFile,
  type MapSource,
  type Room,
  type Subzone,
  type SubzoneKind,
  type TypedLink,
} from './schema.js';

/**
 * Creating entries by hand in the audited map (a builder's action on the shared map, in the editor and when the editor server accepts a
 * player's submission; the server decides who may, this only builds the
 * entry). Pure functions: the input map is never modified, the clock (`at`) and the random source come in as arguments, and every
 * result either passes the strict reader or is refused with a reason.
 *
 * What a created thing looks like follows what `review.ts` writes for an accepted one: a source of its own (`manual`, ref `editor`, the
 * date), a history line on a room, and a link that sits in its room's exit slot (the map is invalid without that). A continent, area
 * or subzone gets a readable id from its name (`c-`, `a-`, `s-`), a room or link a minted one (`mintId`), so no id depends on a vnum.
 * A new area has no placement and a new room no coordinates: nobody has placed them yet, and Arrange does that.
 */

export interface CreateMeta {
  /** Today (`YYYY-MM-DD`). */
  at: string;
  /** [0, 1) for minted ids; `Math.random` when omitted. */
  random?: () => number;
}

export type Created = { ok: true; map: MapFile; id: string } | { ok: false; reason: string };

const refuse = (reason: string): Created => ({ ok: false, reason });

const SOURCE = (at: string): MapSource => ({ kind: 'manual', ref: 'editor', date: at });

/** A name as it will be stored (trimmed), or why it cannot be one. */
function readName(value: string, what: string): { ok: true; name: string } | { ok: false; reason: string } {
  const name = value.trim();
  if (name === '') return { ok: false, reason: `Give the ${what} a name.` };
  if (name.length > LIMITS.shortText) return { ok: false, reason: `A ${what} name is at most ${LIMITS.shortText} characters (this one has ${name.length}).` };
  return { ok: true, name };
}

/** `prefix-` and the name as letters and digits, made unique against `taken` (`-2`, `-3` ...), at most 64 characters. */
export function readableId(prefix: 'c' | 'a' | 's', name: string, taken: ReadonlySet<string>): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  const base = `${prefix}-${slug === '' ? 'new' : slug}`;
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const id = `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}

const ids = (map: MapFile) => {
  const index = buildIndex(map);
  return {
    index,
    continents: new Set(map.continents.map((c) => c.id)),
    areas: new Set(index.areas.keys()),
    subzones: new Set(index.subzoneKinds.keys()),
    taken: new Set<string>([...index.rooms.keys(), ...index.links.keys(), ...(map.typedLinks ?? []).map((t) => t.id)]),
  };
};

export function createContinent(map: MapFile, name: string, meta: CreateMeta): Created {
  const n = readName(name, 'continent');
  if (!n.ok) return refuse(n.reason);
  if (map.continents.some((c) => c.name.toLowerCase() === n.name.toLowerCase())) return refuse(`There is already a continent called ${n.name}.`);
  const known = ids(map);
  const next = cloneJson(map);
  const continent: Continent = { id: readableId('c', n.name, known.continents), name: n.name, areas: [] };
  next.continents.push(continent);
  return stamped(next, continent.id, meta);
}

export function createArea(map: MapFile, continentId: string, name: string, meta: CreateMeta): Created {
  const n = readName(name, 'area');
  if (!n.ok) return refuse(n.reason);
  const next = cloneJson(map);
  const continent = next.continents.find((c) => c.id === continentId);
  if (!continent) return refuse('That continent is not in the map.');
  if (continent.areas.some((a) => a.name.toLowerCase() === n.name.toLowerCase())) return refuse(`${continent.name} already has an area called ${n.name}.`);
  const area: Area = { id: readableId('a', n.name, ids(map).areas), name: n.name, placement: null, subzones: [], sources: [SOURCE(meta.at)] };
  continent.areas.push(area);
  return stamped(next, area.id, meta);
}

export function createSubzone(map: MapFile, areaId: string, input: { name: string; kind?: SubzoneKind }, meta: CreateMeta): Created {
  const n = readName(input.name, 'subzone');
  if (!n.ok) return refuse(n.reason);
  const kind = input.kind ?? 'consistent';
  if (!(SUBZONE_KINDS as readonly string[]).includes(kind)) return refuse('That is not a kind of subzone.');
  const next = cloneJson(map);
  const area = next.continents.flatMap((c) => c.areas).find((a) => a.id === areaId);
  if (!area) return refuse('That area is not in the map.');
  if (area.subzones.some((s) => s.name.toLowerCase() === n.name.toLowerCase())) return refuse(`${area.name} already has a subzone called ${n.name}.`);
  const subzone: Subzone = { id: readableId('s', n.name, ids(map).subzones), name: n.name, kind, rooms: [] };
  area.subzones.push(subzone);
  return stamped(next, subzone.id, meta);
}

export interface NewRoom {
  title: string;
  sector?: string;
  /** The game's room number, when it is known. */
  vnum?: number;
  /** Where in the subzone's grid; left out: not placed yet. */
  coords?: { x: number; y: number; z?: number };
}

export function createRoom(map: MapFile, subzoneId: string, input: NewRoom, meta: CreateMeta): Created {
  const title = input.title.trim();
  if (title === '') return refuse('Give the room a title.');
  if (title.length > LIMITS.shortText) return refuse(`A room title is at most ${LIMITS.shortText} characters (this one has ${title.length}).`);
  const sector = (input.sector ?? '').trim();
  if (sector.length > LIMITS.shortText) return refuse(`The terrain is at most ${LIMITS.shortText} characters.`);
  const known = ids(map);
  if (input.vnum !== undefined) {
    if (!Number.isInteger(input.vnum) || input.vnum < 0 || input.vnum > LIMITS.maxVnum) return refuse(`A room number is a whole number from 0 to ${LIMITS.maxVnum}.`);
    for (const { room } of known.index.rooms.values()) if (room.aliasOf === undefined && room.vnum === input.vnum) return refuse(`Room number ${input.vnum} is already used by ${room.title}.`);
  }
  const c = input.coords;
  if (c !== undefined) {
    const bound = LIMITS.maxCoord;
    const bad = [c.x, c.y, c.z ?? 0].some((v) => !Number.isInteger(v) || Math.abs(v) > bound);
    if (bad) return refuse(`Coordinates are whole numbers between -${bound} and ${bound}.`);
  }
  const next = cloneJson(map);
  const subzone = next.continents.flatMap((ct) => ct.areas.flatMap((a) => a.subzones)).find((s) => s.id === subzoneId);
  if (!subzone) return refuse('That subzone is not in the map.');
  const room: Room = {
    id: mintId('r', known.taken, meta.random ?? Math.random),
    title,
    exits: {},
    sources: [SOURCE(meta.at)],
    history: [{ at: meta.at, op: 'create', note: 'created in the map editor' }],
  };
  if (sector !== '') room.sector = sector;
  if (input.vnum !== undefined) room.vnum = input.vnum;
  if (c !== undefined) room.coords = { x: c.x, y: c.y, z: c.z ?? 0 };
  subzone.rooms.push(room);
  return stamped(next, room.id, meta);
}

export interface NewLink {
  from: string;
  dir: Direction;
  /** The room it leads to, or `null` when the exit is known and where it goes is not. */
  to: string | null;
  /** What the builder vouches for; ignored for an exit with no target. */
  state?: 'candidate' | 'confirmed';
}

export function createLink(map: MapFile, input: NewLink, meta: CreateMeta): Created {
  if (!isDirection(input.dir)) return refuse('That is not an exit direction.');
  const known = ids(map);
  const from = known.index.rooms.get(input.from);
  if (!from || from.room.aliasOf !== undefined) return refuse('The room the exit starts in is not in the map.');
  if (from.room.exits[input.dir] !== undefined) return refuse(`${from.room.title} already has an exit ${input.dir}.`);
  let offPage = false;
  if (input.to !== null) {
    const to = known.index.rooms.get(input.to);
    if (!to || to.room.aliasOf !== undefined) return refuse('The room the exit leads to is not in the map.');
    if (input.to === input.from) return refuse('An exit cannot lead back into its own room.');
    offPage = to.areaId !== from.areaId;
  }
  const state = input.to === null ? 'unknown-target' : (input.state ?? 'confirmed');
  const link: Link = {
    id: mintId('l', known.taken, meta.random ?? Math.random),
    from: input.from,
    dir: input.dir,
    to: input.to,
    state,
    confidence: state === 'confirmed' ? 0.95 : state === 'candidate' ? 0.6 : 0,
    offPage,
    traversals: 0,
    reverse: false,
    sources: [SOURCE(meta.at)],
  };
  const next = cloneJson(map);
  next.links.push(link);
  for (const continent of next.continents)
    for (const area of continent.areas)
      for (const subzone of area.subzones) {
        const room = subzone.rooms.find((r) => r.id === input.from);
        if (room) room.exits[input.dir] = link.id;
      }
  return stamped(next, link.id, meta);
}

export interface NewTypedLink {
  from: string;
  /** The line typed to use it, e.g. `enter mirror`. */
  command: string;
  to: string;
}

/** A fixed portal (or any other typed way) of the shared map: entered by hand, so it is confirmed and has never been walked. */
export function createTypedLink(map: MapFile, input: NewTypedLink, meta: CreateMeta): Created {
  const command = input.command.trim().toLowerCase().replace(/\s+/g, ' ');
  if (command.length > LIMITS.command || !COMMAND_PATTERN.test(command)) return refuse(`A command is letters, digits, apostrophes and hyphens in words, starting with a letter, at most ${LIMITS.command} characters.`);
  const known = ids(map);
  const from = known.index.rooms.get(input.from);
  if (!from || from.room.aliasOf !== undefined) return refuse('The room the portal is in is not in the map.');
  const to = known.index.rooms.get(input.to);
  if (!to || to.room.aliasOf !== undefined) return refuse('The room the portal leads to is not in the map.');
  if (input.to === input.from) return refuse('A portal cannot lead back into its own room.');
  if ((map.typedLinks ?? []).some((t) => t.from === input.from && t.command === command)) return refuse(`${from.room.title} already has a portal for “${command}”.`);
  if ((map.typedLinks?.length ?? 0) >= LIMITS.maxTypedLinks) return refuse(`The map already has ${LIMITS.maxTypedLinks} portals, which is the most it holds.`);
  const link: TypedLink = {
    id: mintId('l', known.taken, meta.random ?? Math.random),
    from: input.from,
    command,
    to: input.to,
    state: 'confirmed',
    confidence: 0.95,
    offPage: to.areaId !== from.areaId,
    traversals: 0,
    sources: [SOURCE(meta.at)],
  };
  const next = cloneJson(map);
  next.typedLinks = [...(next.typedLinks ?? []), link];
  return stamped(next, link.id, meta);
}

/** Switches a portal off (routes never cross it; the entry stays and says why it is not used) or on again. */
export function setTypedLinkState(map: MapFile, id: string, on: boolean, meta: CreateMeta): Created {
  const next = cloneJson(map);
  const link = next.typedLinks?.find((t) => t.id === id);
  if (!link) return refuse('That portal is not in the map.');
  // `conflict` is the state routes never cross
  const state = on ? 'confirmed' : 'conflict';
  if (link.state === state) return refuse(on ? 'That portal is already on.' : 'That portal is already off.');
  link.state = state;
  link.confidence = on ? 0.95 : 0;
  return stamped(next, id, meta);
}

function stamped(map: MapFile, id: string, meta: CreateMeta): Created {
  map.generatedAt = meta.at;
  return { ok: true, map, id };
}
