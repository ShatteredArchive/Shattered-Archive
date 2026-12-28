/**
 * Adds one area the published map lacks, from the walked layer: the rooms connected to the room with the starting title that the published
 * map does not already have. Made for Umbrus Caelum.
 *
 * The walked layer holds one record per time it could not tell where a player was, so a room can be in it many times. Records are one room
 * here when they have the same title and either the same description or the same exits, AND no direction both were walked leads to two
 * different places. Two truly identical rooms that nothing tells apart therefore show as one: the report lists every room and how many
 * records it came from, for a person to check.
 *
 * A walked room the published map already has (same title with the same description or exits; or the same long description under any title,
 * as a renamed room has; or named by the caller) is never added: exits into it or out of it join the published room instead. Nothing that
 * was IN a room (people, creatures, objects), and no history, is carried over. Pure and deterministic: the inputs are not changed.
 */

import { layoutUnplaced } from '../layout.js';
import {
  cloneJson,
  DIRECTIONS,
  SUBZONE_KINDS,
  type Area,
  type Continent,
  type Direction,
  type Link,
  type MapFile,
  type Room,
  type Subzone,
  type SubzoneKind,
} from '../schema.js';

export interface AddAreaOptions {
  /** The title of a room of the area: the walk starts at every walked record of it. */
  startTitle: string;
  areaId: string;
  areaName: string;
  /** Walked title -> published room id, for a room that was renamed too much to be matched by its text. */
  same?: Readonly<Record<string, string>>;
  /**
   * Walked room id -> published room id: names ONE walked room as a published one where the title is shared by look-alike rooms (a title in
   * `same` names every walked room with it). Wins over `same` and over matching by text.
   */
  sameRoom?: Readonly<Record<string, string>>;
  /**
   * Published room ids that were rebuilt in the game: each takes the title, description and sector of the walked room named as it (by `same` or
   * `sameRoom`) and notes the walk as a source. Its exits and links stay, a walk in only adds a missing one.
   */
  renew?: readonly string[];
  /**
   * Walked titles that are never added and never crossed: places the map also lacks that belong to another area. The flood stops at them;
   * an exit that leads into one is kept as an exit with no known target. The report lists what was skipped (MAPID-14).
   */
  stopAt?: readonly string[];
  /**
   * Walked titles the game now prints for a place the map holds under an OLDER title (same opening text, same exits): the walked room is
   * added as a room of its own, never taken for the published one, so both names place a player. Without it a room of the same long text is a
   * renamed room and is not added (a rebuilt room that should only be retitled is `renew`). A pin (`same`, `sameRoom`) still wins.
   */
  separate?: readonly string[];
  /**
   * A published room the area sits beside: it names the continent and the place the area is put near, and wins over what the walks say. For an
   * area no walk joins to the map (the only way in is a typed exit, which a walk never records, or it is a room that was teleported to).
   */
  beside?: string;
  /**
   * The walked rooms are already told apart (the layer `audit:region-trace` writes: by title, exits and description, or by where they lie on the
   * walked paths): every record is a room of its own and none is merged, even one with the same title, exits and text as another. Without it,
   * records with one title and text, and walks that do not tell them apart, are one room (the replay's layer).
   */
  exact?: boolean;
  /** Rooms of a sector that go to a subzone of their own (the first rule that names the sector wins); the rest stay in "Main". */
  sectorSubzones?: readonly SectorSubzone[];
}

export interface SectorSubzone {
  sector: string;
  name: string;
  kind: SubzoneKind;
}

/**
 * Reads "<sector>=<name>=<kind>" (the command-line form of a sector rule): the sector is before the first "=", the kind after the last one,
 * the name is what lies between. Says what is wrong in one sentence.
 */
export function parseSectorSubzone(text: string): SectorSubzone | { error: string } {
  const first = text.indexOf('=');
  const last = text.lastIndexOf('=');
  if (first < 1 || last <= first) return { error: `--sector-subzone needs "<sector>=<name>=<kind>", not "${text}"` };
  const sector = text.slice(0, first).trim();
  const name = text.slice(first + 1, last).trim();
  const kind = text.slice(last + 1).trim();
  if (sector === '' || name === '') return { error: `--sector-subzone needs a sector and a name in "${text}"` };
  if (!(SUBZONE_KINDS as readonly string[]).includes(kind)) return { error: `"${kind}" is not a subzone kind (${SUBZONE_KINDS.join(', ')})` };
  return { sector, name, kind: kind as SubzoneKind };
}

export interface AddedRoom {
  id: string;
  title: string;
  /** Walked records merged into this room. */
  records: number;
}

export interface AddAreaReport {
  areaId: string;
  continentId: string;
  rooms: AddedRoom[];
  links: number;
  /** Exits added on published rooms that lead into the new area. */
  entries: { from: string; dir: Direction; to: string }[];
  /** Published exits that already lead elsewhere in the direction a walk went into the area: left as they are. */
  blocked: { from: string; dir: Direction; to: string }[];
  /** Directions of a new room that walks saw lead to more than one place: the most walked one was kept. */
  conflicts: { roomId: string; dir: Direction; targets: string[] }[];
  /** Stop titles the flood met: how many walked records of each it did not add. Empty with no stop list. */
  skipped: { title: string; records: number }[];
  /** Published rooms that took the title, description and sector of the walked room they were rebuilt as. */
  renewed: { id: string; was: string; now: string }[];
  /** Exits of a `separate` room that no walk followed and that take the target of the same exit of the published twin (as a candidate link). */
  fromTwin: { roomId: string; dir: Direction; to: string; twin: string }[];
  /** The subzones of the new area and how many rooms each holds. */
  subzones: { id: string; name: string; kind: SubzoneKind; rooms: number }[];
}

export type AddAreaResult = { ok: true; map: MapFile; report: AddAreaReport } | { ok: false; reason: string };

/** A description this long is enough to name a room by itself. */
const LONG = 100;
const COMPARED = 120;

const flat = (text: string | undefined): string => (text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const exitKey = (room: Room): string => Object.keys(room.exits).sort().join(',');
const lastDay = (room: Room): string =>
  (room.sources ?? []).map((s) => s.date ?? '').sort()[(room.sources ?? []).length - 1] ?? '';
const roomsOf = (map: MapFile): Room[] =>
  map.continents.flatMap((c) => c.areas).flatMap((a) => a.subzones).flatMap((s) => s.rooms).filter((r) => r.aliasOf === undefined);
const opposite: Readonly<Record<Direction, Direction>> = { N: 'S', NE: 'SW', E: 'W', SE: 'NW', S: 'N', SW: 'NE', W: 'E', NW: 'SE', U: 'D', D: 'U' };

/** Where a walked exit leads, in the terms of the result: a group of walked records, or a published room. */
type Target = { group: number } | { published: string };

const nameOf = (t: Target): string => ('group' in t ? `g${t.group}` : t.published);

export function addAreaFromWalk(published: MapFile, walked: MapFile, options: AddAreaOptions): AddAreaResult {
  const have = roomsOf(published);
  if (published.continents.some((c) => c.areas.some((a) => a.id === options.areaId))) {
    return { ok: false, reason: `the map already has an area "${options.areaId}"` };
  }

  // ---- which walked rooms the published map has ------------------------------------------------------------------
  const byTitle = new Map<string, Room[]>();
  const byDescription = new Map<string, Room[]>();
  for (const room of have) {
    // a published room is found by its older titles too (a walked room with the game's old title is that room)
    for (const title of new Set([room.title, ...(room.altTitles ?? [])].map(flat))) byTitle.set(title, [...(byTitle.get(title) ?? []), room]);
    const text = flat(room.description);
    if (text.length >= LONG) byDescription.set(text.slice(0, COMPARED), [...(byDescription.get(text.slice(0, COMPARED)) ?? []), room]);
  }
  const named = new Map(Object.entries(options.same ?? {}).map(([title, id]) => [flat(title), id]));
  const publishedIds = new Set(have.map((r) => r.id));
  for (const [title, id] of named) if (!publishedIds.has(id)) return { ok: false, reason: `"${title}" is said to be room ${id}, which the map does not have` };
  const pinned = new Map(Object.entries(options.sameRoom ?? {}));
  const walkedIds = new Set(roomsOf(walked).map((r) => r.id));
  for (const [walkedId, id] of pinned) {
    if (!walkedIds.has(walkedId)) return { ok: false, reason: `the walked layer has no room "${walkedId}"` };
    if (!publishedIds.has(id)) return { ok: false, reason: `walked room "${walkedId}" is said to be room ${id}, which the map does not have` };
  }

  const separateTitles = new Set((options.separate ?? []).map((title) => flat(title)));

  /** The published rooms a walked room could be: none means the map lacks it. */
  const matches = (room: Room): string[] => {
    const pin = pinned.get(room.id);
    if (pin !== undefined) return [pin];
    const said = named.get(flat(room.title));
    if (said !== undefined) return [said];
    if (separateTitles.has(flat(room.title))) return [];
    const text = flat(room.description);
    const titled = (byTitle.get(flat(room.title)) ?? []).filter(
      (p) => (text !== '' && flat(p.description).slice(0, COMPARED) === text.slice(0, COMPARED)) || exitKey(p) === exitKey(room),
    );
    if (titled.length > 0) return titled.map((p) => p.id);
    return text.length >= LONG ? (byDescription.get(text.slice(0, COMPARED)) ?? []).map((p) => p.id) : [];
  };

  // ---- the walked rooms connected to the start that the map lacks ------------------------------------------------
  const records = new Map(roomsOf(walked).map((r) => [r.id, r]));
  const out = new Map<string, Link[]>();
  const around = new Map<string, string[]>();
  for (const link of walked.links) {
    if (link.to === null || !records.has(link.from) || !records.has(link.to)) continue;
    out.set(link.from, [...(out.get(link.from) ?? []), link]);
    around.set(link.from, [...(around.get(link.from) ?? []), link.to]);
    around.set(link.to, [...(around.get(link.to) ?? []), link.from]);
  }
  const stopTitles = new Map((options.stopAt ?? []).map((title) => [flat(title), title.trim()] as const));
  const stopped = new Set(stopTitles.keys());
  if (stopped.has(flat(options.startTitle))) return { ok: false, reason: `"${options.startTitle}" is both the start and a stop title` };
  const starts = [...records.values()].filter((r) => flat(r.title) === flat(options.startTitle) && matches(r).length === 0);
  if (starts.length === 0) return { ok: false, reason: `the walked layer has no room "${options.startTitle}" that the map lacks` };
  const lacking = new Set(starts.map((r) => r.id));
  const queue = [...lacking];
  const skippedRecords = new Map<string, Set<string>>();
  for (let i = 0; i < queue.length; i += 1) {
    for (const next of around.get(queue[i]) ?? []) {
      if (lacking.has(next) || matches(records.get(next) as Room).length > 0) continue;
      const title = flat((records.get(next) as Room).title);
      if (stopped.has(title)) {
        skippedRecords.set(title, (skippedRecords.get(title) ?? new Set<string>()).add(next));
        continue;
      }
      lacking.add(next);
      queue.push(next);
    }
  }

  // ---- one room per set of records that cannot be told apart ----------------------------------------------------
  const keyed = new Map<string, Room[]>();
  for (const id of queue) {
    const room = records.get(id) as Room;
    const key = `${flat(room.title)}|${exitKey(room)}|${flat(room.description)}`;
    keyed.set(key, [...(keyed.get(key) ?? []), room]);
  }
  // exact: every record is a room of its own, even when another has the same title, exits and text (the path trace tells them apart by place)
  let groups: Room[][] = options.exact === true ? queue.map((id) => [records.get(id) as Room]) : [...keyed.values()];
  const groupOf = new Map<string, number>();
  const index = (): void => {
    groupOf.clear();
    groups.forEach((members, i) => members.forEach((r) => groupOf.set(r.id, i)));
  };
  const targetOf = (walkedId: string): Target | null => {
    const group = groupOf.get(walkedId);
    if (group !== undefined) return { group };
    const hits = matches(records.get(walkedId) as Room);
    return hits.length === 1 ? { published: hits[0] } : null;
  };
  /** Per direction, where the walks of a set of records went and how often. */
  const walks = (members: readonly Room[]): Map<Direction, Map<string, { target: Target; count: number; link: Link }>> => {
    const table = new Map<Direction, Map<string, { target: Target; count: number; link: Link }>>();
    for (const member of members) {
      for (const link of out.get(member.id) ?? []) {
        const target = targetOf(link.to as string);
        if (!target) continue;
        const at = table.get(link.dir) ?? new Map<string, { target: Target; count: number; link: Link }>();
        const held = at.get(nameOf(target));
        const count = Math.max(1, link.traversals);
        at.set(nameOf(target), { target, count: (held?.count ?? 0) + count, link: held?.link ?? link });
        table.set(link.dir, at);
      }
    }
    return table;
  };
  const alike = (a: Room[], b: Room[]): boolean => {
    if (flat(a[0].title) !== flat(b[0].title)) return false;
    if (flat(a[0].description) !== flat(b[0].description) && exitKey(a[0]) !== exitKey(b[0])) return false;
    const mine = walks(a);
    const theirs = walks(b);
    // the two themselves count as one place: what they lead to must not tell them apart
    const i = groupOf.get(a[0].id) as number;
    const j = groupOf.get(b[0].id) as number;
    const same = (name: string): string => (name === `g${j}` ? `g${i}` : name);
    for (const [dir, at] of mine) {
      const other = theirs.get(dir);
      if (other && new Set([...at.keys(), ...other.keys()].map(same)).size > 1) return false;
    }
    return true;
  };
  for (let merged = options.exact !== true; merged; ) {
    merged = false;
    index();
    search: for (let i = 0; i < groups.length; i += 1) {
      for (let j = i + 1; j < groups.length; j += 1) {
        if (!alike(groups[i], groups[j])) continue;
        groups = groups.map((g, k) => (k === i ? [...g, ...groups[j]] : g)).filter((_, k) => k !== j);
        merged = true;
        break search;
      }
    }
  }
  index();

  // ---- where the area hangs: the published rooms a walk leaves into it from -------------------------------------
  const entries: AddAreaReport['entries'] = [];
  const blocked: AddAreaReport['blocked'] = [];
  const entering = new Map<string, { from: string; dir: Direction; group: number; count: number }>();
  for (const [walkedId, links] of out) {
    if (groupOf.has(walkedId)) continue;
    const hits = matches(records.get(walkedId) as Room);
    if (hits.length !== 1) continue;
    for (const link of links) {
      const group = groupOf.get(link.to as string);
      if (group === undefined) continue;
      const key = `${hits[0]}|${link.dir}`;
      const held = entering.get(key);
      entering.set(key, { from: hits[0], dir: link.dir, group, count: (held?.count ?? 0) + Math.max(1, link.traversals) });
    }
  }
  // Only a walked way in is added: a walk back out is no proof of one. It still says where on the map the area belongs.
  const leaving = groups.flatMap((members) =>
    [...walks(members).values()].flatMap((at) =>
      [...at.values()].flatMap(({ target, count }) => ('published' in target ? [{ from: target.published, count }] : [])),
    ),
  );

  const result = cloneJson(published);
  const continentOf = (roomId: string): Continent | undefined =>
    result.continents.find((c) => c.areas.some((a) => a.subzones.some((s) => s.rooms.some((r) => r.id === roomId))));
  const byUse = (a: { count: number; from: string }, b: { count: number; from: string }): number => b.count - a.count || a.from.localeCompare(b.from);
  if (options.beside !== undefined && !publishedIds.has(options.beside)) return { ok: false, reason: `the room "${options.beside}" it is to sit beside is not on the map` };
  const home = options.beside !== undefined ? { from: options.beside } : ([...entering.values()].sort(byUse)[0] ?? leaving.sort(byUse)[0]);
  if (!home) return { ok: false, reason: 'no walk connects the area to a room of the map, so there is no continent to put it on' };
  const continent = continentOf(home.from) as Continent;

  // ---- the rooms and their exits ---------------------------------------------------------------------------------
  const day = (members: readonly Room[]): string => members.map(lastDay).sort()[members.length - 1];
  const idOf = (group: number): string => `${options.areaId}-r${group + 1}`;
  const rooms: Room[] = groups.map((members, g) => {
    const newest = [...members].sort((a, b) => lastDay(b).localeCompare(lastDay(a)) || a.id.localeCompare(b.id))[0];
    const sectors = members.map((r) => r.sector).filter((s): s is string => !!s);
    const date = day(members);
    return {
      id: idOf(g),
      title: newest.title.trim(),
      exits: {},
      ...(sectors.length > 0 ? { sector: sectors[0] } : {}),
      ...(newest.description ? { description: newest.description } : {}),
      sources: [{ kind: 'walked', ...(date ? { date } : {}) }],
    };
  });

  const links: Link[] = [];
  const conflicts: AddAreaReport['conflicts'] = [];
  const addLink = (from: string, dir: Direction, to: string | null, walkedLink: Link | undefined, traversals: number, date: string): Link => {
    const link: Link = {
      id: `${options.areaId}-l${links.length + 1}`,
      from,
      dir,
      to,
      state: to === null ? 'unknown-target' : (walkedLink as Link).state,
      confidence: to === null ? 0 : (walkedLink as Link).confidence,
      offPage: false,
      traversals,
      reverse: false,
      sources: [{ kind: 'walked', ...(date ? { date } : {}) }],
    };
    links.push(link);
    return link;
  };
  const idOfTarget = (t: Target): string => ('group' in t ? idOf(t.group) : t.published);

  // A room added under `separate` has a published twin: the room with the same opening text and the same exits under the older title.
  const sharedExits: AddAreaReport['fromTwin'] = [];
  const twinOf = new Map<number, Room>();
  groups.forEach((members, g) => {
    if (!separateTitles.has(flat(rooms[g].title))) return;
    const text = flat(rooms[g].description).slice(0, COMPARED);
    const exitsOfGroup = [...new Set(members.flatMap((r) => Object.keys(r.exits)))].sort().join(',');
    const twins = text.length < LONG ? [] : have.filter((p) => flat(p.description).slice(0, COMPARED) === text && exitKey(p) === exitsOfGroup);
    if (twins.length === 1) twinOf.set(g, twins[0]);
  });
  const twinIds = new Set([...twinOf.values()].map((t) => t.id));
  const publishedLinks = new Map(published.links.map((l) => [l.id, l]));

  groups.forEach((members, g) => {
    const table = walks(members);
    const declared = new Set<Direction>(members.flatMap((r) => Object.keys(r.exits) as Direction[]));
    for (const dir of table.keys()) declared.add(dir);
    for (const dir of DIRECTIONS) {
      if (!declared.has(dir)) continue;
      const seen = [...(table.get(dir)?.values() ?? [])].sort((a, b) => b.count - a.count || nameOf(a.target).localeCompare(nameOf(b.target)));
      if (seen.length > 1) conflicts.push({ roomId: idOf(g), dir, targets: seen.map((s) => idOfTarget(s.target)) });
      const best = seen[0];
      // an exit no walk followed leads where the same exit of the twin leads (a candidate: the twin's own evidence, not a walk of this room)
      const twinSlot = best === undefined ? twinOf.get(g)?.exits[dir] : undefined;
      const twinLink = twinSlot === undefined ? undefined : publishedLinks.get(twinSlot);
      if (twinLink?.to != null && !twinIds.has(twinLink.to)) {
        const link: Link = {
          id: `${options.areaId}-l${links.length + 1}`,
          from: idOf(g),
          dir,
          to: twinLink.to,
          state: 'candidate',
          confidence: Math.min(twinLink.confidence, 0.5),
          offPage: false,
          traversals: 0,
          reverse: false,
          // only the twin's own walks: an imported credit (Azah's) is not carried to a record that person never made
          sources: (twinLink.sources ?? []).filter((s) => s.kind === 'walked'),
          ...(twinLink.door !== undefined ? { door: twinLink.door } : {}),
        };
        links.push(link);
        rooms[g].exits[dir] = link.id;
        sharedExits.push({ roomId: idOf(g), dir, to: twinLink.to, twin: (twinOf.get(g) as Room).id });
        continue;
      }
      const link = addLink(idOf(g), dir, best ? idOfTarget(best.target) : null, best?.link, seen.reduce((n, s) => n + s.count, 0), day(members));
      rooms[g].exits[dir] = link.id;
    }
  });

  // ---- the exits of published rooms that lead in ----------------------------------------------------------------
  const publishedRoom = new Map(roomsOf(result).map((r) => [r.id, r]));
  const renewed: AddAreaReport['renewed'] = [];
  for (const id of options.renew ?? []) {
    const source = [...records.values()]
      .filter((r) => matches(r)[0] === id && (pinned.has(r.id) || named.has(flat(r.title))))
      .sort((a, b) => lastDay(b).localeCompare(lastDay(a)))[0];
    if (source === undefined) return { ok: false, reason: `room ${id} is to be renewed but no walked room is named as it (--is or --same-room)` };
    const room = publishedRoom.get(id) as Room;
    renewed.push({ id, was: room.title, now: source.title.trim() });
    room.title = source.title.trim();
    if (source.description) room.description = source.description;
    if (source.sector) room.sector = source.sector;
    room.sources = [...(room.sources ?? []), { kind: 'walked', ...(lastDay(source) ? { date: lastDay(source) } : {}) }];
  }
  const linkById = new Map(result.links.map((l) => [l.id, l]));
  for (const way of [...entering.values()].sort((a, b) => a.from.localeCompare(b.from) || a.dir.localeCompare(b.dir))) {
    const room = publishedRoom.get(way.from) as Room;
    const existing = room.exits[way.dir] === undefined ? undefined : linkById.get(room.exits[way.dir] as string);
    if (existing && existing.to !== null) {
      blocked.push({ from: way.from, dir: way.dir, to: idOf(way.group) });
      continue;
    }
    const walkedLink: Link = { id: '', from: way.from, dir: way.dir, to: null, state: 'confirmed', confidence: 1, offPage: true, traversals: 0, reverse: false, sources: [] };
    if (existing) {
      Object.assign(existing, { to: idOf(way.group), state: 'confirmed', confidence: 1 });
    } else {
      const link = addLink(way.from, way.dir, idOf(way.group), walkedLink, way.count, day(groups[way.group]));
      room.exits[way.dir] = link.id;
    }
    entries.push({ from: way.from, dir: way.dir, to: idOf(way.group) });
  }

  // both ways: the target has an exit the opposite way that comes back
  const everyLink = [...result.links, ...links];
  const wayBack = new Set(everyLink.filter((l) => l.to !== null).map((l) => `${l.from}|${l.dir}|${l.to}`));
  for (const link of links) link.reverse = link.to !== null && wayBack.has(`${link.to}|${opposite[link.dir]}|${link.from}`);

  // ---- the area, laid out on its own grid ------------------------------------------------------------------------
  const area: Area = {
    id: options.areaId,
    name: options.areaName,
    placement: null,
    subzones: subzonesOf(options, rooms),
  };
  const alone: MapFile = {
    version: 1,
    continents: [{ id: continent.id, name: continent.name, areas: [area] }],
    links: links.filter((l) => l.from.startsWith(`${options.areaId}-`)),
  };
  const laid = layoutUnplaced(alone).map.continents[0].areas[0];
  const homeArea = continent.areas.find((a) => a.subzones.some((s) => s.rooms.some((r) => r.id === home.from))) as Area;
  const placed = placeBeside(continent, homeArea, laid);
  continent.areas.push({ ...laid, placement: placed });
  result.links.push(...links);

  return {
    ok: true,
    map: result,
    report: {
      areaId: options.areaId,
      continentId: continent.id,
      rooms: groups.map((members, g) => ({ id: idOf(g), title: rooms[g].title, records: members.length })),
      links: links.length,
      entries,
      blocked,
      conflicts,
      renewed,
      fromTwin: sharedExits,
      skipped: [...skippedRecords].map(([title, ids]) => ({ title: (stopTitles.get(title) as string), records: ids.size })).sort((a, b) => a.title.localeCompare(b.title)),
      subzones: laid.subzones.map((s) => ({ id: s.id, name: s.name, kind: s.kind, rooms: s.rooms.length })),
    },
  };
}

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'part';

/** One subzone per sector rule that has rooms, then "Main" for the rest (left out when empty). */
function subzonesOf(options: AddAreaOptions, rooms: Room[]): Subzone[] {
  const rules = options.sectorSubzones ?? [];
  const taken = new Map<SectorSubzone, Room[]>();
  const rest: Room[] = [];
  for (const room of rooms) {
    const rule = rules.find((r) => flat(r.sector) === flat(room.sector));
    if (rule === undefined) rest.push(room);
    else taken.set(rule, [...(taken.get(rule) ?? []), room]);
  }
  const named = [...taken].map(([rule, members]): Subzone => ({ id: `${options.areaId}-${slug(rule.name)}`, name: rule.name, kind: rule.kind, rooms: members }));
  return rest.length > 0 ? [{ id: `${options.areaId}-main`, name: 'Main', kind: 'consistent', rooms: rest }, ...named] : named;
}

type Box = NonNullable<Area['placement']>;

/** A box for the new area on its continent's picture: the nearest free one to the area it is entered from (null when that one has no place). */
function placeBeside(continent: Continent, from: Area, area: Area): Area['placement'] {
  const anchor = from.placement;
  if (!anchor) return null;
  const coords = area.subzones.flatMap((s) => s.rooms).map((r) => r.coords ?? { x: 0, y: 0 });
  const span = (pick: (c: { x: number; y: number }) => number): number => Math.max(...coords.map(pick)) - Math.min(...coords.map(pick)) + 1;
  const w = Math.max(2, Math.min(anchor.w ?? 4, span((c) => c.x)));
  const h = Math.max(2, Math.min(anchor.h ?? 4, span((c) => c.y)));
  const taken = continent.areas.flatMap((a) => (a.placement ? [a.placement as Box] : []));
  const free = (box: Box): boolean =>
    taken.every((t) => box.x + (box.w as number) < t.x || t.x + (t.w ?? 1) < box.x || box.y + (box.h as number) < t.y || t.y + (t.h ?? 1) < box.y);
  for (let reach = 1; reach <= 200; reach += 1) {
    for (let dy = -reach; dy <= reach; dy += 1) {
      for (let dx = -reach; dx <= reach; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== reach) continue;
        const box = { ...anchor, x: anchor.x + dx, y: anchor.y + dy, w, h } as Box;
        if (free(box)) return box;
      }
    }
  }
  return null;
}
