import { isPosition, roundPosition } from './positions.js';
import { cloneJson, LIMITS, type Area, type AreaPlacement, type Continent, type MapFile, type Room, type Subzone } from './schema.js';

/**
 * The map layout file (`shattered-map-layout`, version 1): where the owner put things on top of the pregenerated layout, keyed by the map's own ids.
 * It is an overlay, not a copy of the map: the seed (what the importers and `layout-continent` make) is never edited, and the overlay is applied again
 * after every rebuild, so a rebuild cannot lose the arrangement (MAPID-16).
 *
 * One section per level, each a list of entries:
 *  - `continents`: a continent's box on the world grid (`x`, `y`, optional `w`, `h`), written to `Continent.placement`.
 *  - `areas`: an area's box on its continent, written to `Area.placement`.
 *  - `subzones`: the cell the top-left corner of the subzone's block of rooms stands on. The block is every live room of the subzone that has a
 *    position and is NOT named in `rooms`; it moves as one, so applying the same file twice moves nothing the second time.
 *  - `rooms`: a room's cell, absolute. Its floor (`z`) is kept.
 *
 * One hand-written reader (HANDOFF-01): the Mapper and `scripts/apply-map-layout.mjs` both import this module, and the clients never read the file,
 * they draw the published map. `map-layout.golden.json` is the fixture the tests parse.
 */

export const MAP_LAYOUT_FORMAT = 'shattered-map-layout';
export const MAP_LAYOUT_VERSION = 1;
/** The worlds a layout can belong to (docs/shattered-maps/worlds.md). A layout is applied only to a map of its own world. */
export const MAP_LAYOUT_WORLDS = ['dsl', 'sandbox'] as const;
export type MapLayoutWorld = (typeof MAP_LAYOUT_WORLDS)[number];

/** A continent's or an area's box. `w` and `h` are left out to keep the size the box has. */
export interface MapLayoutBox {
  id: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

/** A subzone's block or a room, on one cell. */
export interface MapLayoutCell {
  id: string;
  x: number;
  y: number;
}

export interface MapLayout {
  world: MapLayoutWorld;
  continents: MapLayoutBox[];
  areas: MapLayoutBox[];
  subzones: MapLayoutCell[];
  rooms: MapLayoutCell[];
}

export type ParseMapLayoutResult = { ok: true; layout: MapLayout } | { ok: false; error: string };

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
/** Code-point order, so the same ids sort the same way on every machine (a locale compare would not). */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const SECTIONS = [
  ['continents', LIMITS.maxContinents, true],
  ['areas', LIMITS.maxAreas, true],
  ['subzones', LIMITS.maxSubzones, false],
  ['rooms', LIMITS.maxRooms, false],
] as const;

/** Reads layout file text. Never throws: a refusal says what is wrong, with the section and the id, and nothing is applied. */
export function parseMapLayout(text: string): ParseMapLayoutResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'the file is not valid JSON' };
  }
  if (!isRecord(raw) || raw.format !== MAP_LAYOUT_FORMAT) return { ok: false, error: `not a ${MAP_LAYOUT_FORMAT} file` };
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version) || raw.version < 1)
    return { ok: false, error: 'the file has no valid version' };
  if (raw.version > MAP_LAYOUT_VERSION)
    return { ok: false, error: `the file is version ${raw.version}, newer than the version ${MAP_LAYOUT_VERSION} this tool reads` };
  const unknown = Object.keys(raw).find((k) => !['format', 'version', 'world', ...SECTIONS.map((s) => s[0])].includes(k));
  if (unknown !== undefined) return { ok: false, error: `unknown field ${JSON.stringify(unknown)}` };
  if (!MAP_LAYOUT_WORLDS.includes(raw.world as MapLayoutWorld))
    return { ok: false, error: `world must be one of ${MAP_LAYOUT_WORLDS.join(', ')}` };
  const layout: MapLayout = { world: raw.world as MapLayoutWorld, continents: [], areas: [], subzones: [], rooms: [] };
  for (const [name, max, boxed] of SECTIONS) {
    const list = raw[name] ?? [];
    if (!Array.isArray(list)) return { ok: false, error: `${name} must be a list` };
    if (list.length > max) return { ok: false, error: `${name} holds at most ${max} entries` };
    const seen = new Set<string>();
    for (const entry of list as unknown[]) {
      const one = readEntry(name, entry, boxed);
      if (typeof one === 'string') return { ok: false, error: one };
      if (seen.has(one.id)) return { ok: false, error: `${name}: ${one.id} appears twice` };
      seen.add(one.id);
      (layout[name] as (MapLayoutBox | MapLayoutCell)[]).push(one);
    }
  }
  return { ok: true, layout };
}

/** One entry, or the sentence that refuses it. */
function readEntry(section: string, entry: unknown, boxed: boolean): MapLayoutBox | MapLayoutCell | string {
  const label = `${section}: an entry`;
  if (!isRecord(entry)) return `${label} must be an object`;
  const allowed = boxed ? ['id', 'x', 'y', 'w', 'h'] : ['id', 'x', 'y'];
  const extra = Object.keys(entry).find((k) => !allowed.includes(k));
  if (extra !== undefined) return `${section}: unknown field ${JSON.stringify(extra)}`;
  if (typeof entry.id !== 'string' || !ID.test(entry.id)) return `${label} has no valid id`;
  const where = `${section}: ${entry.id}`;
  const out: MapLayoutBox = { id: entry.id, x: 0, y: 0 };
  for (const axis of ['x', 'y'] as const) {
    const n = entry[axis];
    if (typeof n !== 'number' || !Number.isFinite(n)) return `${where}: ${axis} must be a number`;
    if (Math.abs(n) > LIMITS.maxCoord) return `${where}: ${axis} is outside ±${LIMITS.maxCoord}`;
    if (!isPosition(n)) return `${where}: ${axis} must have at most two decimals`;
    out[axis] = n;
  }
  for (const size of ['w', 'h'] as const) {
    const n = entry[size];
    if (n === undefined) continue;
    if (typeof n !== 'number' || !isPosition(n) || n < 1 || n > LIMITS.maxCoord)
      return `${where}: ${size} must be a number from 1 to ${LIMITS.maxCoord} with at most two decimals`;
    out[size] = n;
  }
  return out;
}

const line = (e: MapLayoutBox | MapLayoutCell): string => {
  const box = e as MapLayoutBox;
  const size = (box.w !== undefined ? `, "w": ${box.w}` : '') + (box.h !== undefined ? `, "h": ${box.h}` : '');
  return `    { "id": ${JSON.stringify(e.id)}, "x": ${e.x}, "y": ${e.y}${size} }`;
};

/** The file text: sections in a fixed order, entries by id, a trailing newline. A cell that is not whole is a mistake of the caller and throws. */
export function makeMapLayoutText(layout: MapLayout): string {
  const section = (name: (typeof SECTIONS)[number][0]): string => {
    const rows = [...layout[name]]
      .sort((a, b) => cmp(a.id, b.id))
      .map((e) => {
        if (!isPosition(e.x) || !isPosition(e.y)) throw new Error(`${name}: ${e.id} is not at a position (a number with at most two decimals)`);
        return line(e);
      });
    return rows.length === 0 ? '[]' : `[\n${rows.join(',\n')}\n  ]`;
  };
  return (
    `{\n  "format": ${JSON.stringify(MAP_LAYOUT_FORMAT)},\n  "version": ${MAP_LAYOUT_VERSION},\n  "world": ${JSON.stringify(layout.world)},\n` +
    SECTIONS.map(([name]) => `  "${name}": ${section(name)}`).join(',\n') +
    '\n}\n'
  );
}

type Counts = { continents: number; areas: number; subzones: number; rooms: number };

export interface MapLayoutCollision {
  area: string;
  x: number;
  y: number;
  z: number;
  /** Live rooms of the area on that cell, after the layout. */
  rooms: number;
}

export interface ApplyMapLayoutReport {
  /** Entries the file holds, by section. */
  named: Counts;
  /** Entries that changed something. */
  moved: Counts;
  /** Entries that already stood where they name. */
  unchanged: Counts;
  /** Rooms moved by a subzone entry (not counting rooms named in `rooms`). */
  roomsShifted: number;
  /** Live rooms of a moved subzone with no position: left alone. */
  unplacedRooms: number;
  /** Cells a moved room shares with another live room of its area on the same floor. Warnings: the seed has overlaps of its own. */
  collisions: MapLayoutCollision[];
}

export type ApplyMapLayoutResult = { ok: true; map: MapFile; report: ApplyMapLayoutReport } | { ok: false; errors: string[] };

const MAX_ERRORS = 20;
const emptyCounts = (): Counts => ({ continents: 0, areas: 0, subzones: 0, rooms: 0 });
const live = (rooms: readonly Room[]): Room[] => rooms.filter((r) => r.aliasOf === undefined);

/** A box with the entry's cell and, when the entry gives them, its size; the size it already has is kept (E11). */
function boxed(current: AreaPlacement | null | undefined, e: MapLayoutBox): AreaPlacement {
  return { ...(current ?? {}), x: e.x, y: e.y, ...(e.w !== undefined ? { w: e.w } : {}), ...(e.h !== undefined ? { h: e.h } : {}) };
}

const sameBox = (a: AreaPlacement | null | undefined, b: AreaPlacement): boolean =>
  a != null && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Puts the layout on a copy of the map. Only `placement` of continents and areas and `coords.x`/`coords.y` of rooms change; no room, link, area
 * or subzone is added or removed, and the input is not changed. Everything is checked first: an entry that names something the map no longer has
 * (or a subzone with no placed room left to move) refuses the whole layout and returns the list, so a rebuilt seed never half-applies (MAPID-16).
 */
export function applyMapLayout(map: MapFile, layout: MapLayout): ApplyMapLayoutResult {
  const out = cloneJson(map);
  const continents = new Map<string, Continent>();
  const areas = new Map<string, Area>();
  const subzones = new Map<string, { subzone: Subzone; area: Area }>();
  const rooms = new Map<string, { room: Room; area: Area }>();
  for (const continent of out.continents) {
    continents.set(continent.id, continent);
    for (const area of continent.areas) {
      areas.set(area.id, area);
      for (const subzone of area.subzones) {
        subzones.set(subzone.id, { subzone, area });
        for (const room of subzone.rooms) if (room.aliasOf === undefined) rooms.set(room.id, { room, area });
      }
    }
  }
  const errors: string[] = [];
  const missing = (kind: string, ids: Iterable<string>, known: Map<string, unknown>): void => {
    for (const id of ids) if (!known.has(id)) errors.push(`${kind} ${id} is not in the map`);
  };
  missing('continent', layout.continents.map((e) => e.id), continents);
  missing('area', layout.areas.map((e) => e.id), areas);
  missing('subzone', layout.subzones.map((e) => e.id), subzones);
  missing('room', layout.rooms.map((e) => e.id), rooms);
  const listed = new Set(layout.rooms.map((e) => e.id));
  // the block of a subzone: its live rooms that have a position and are not named on their own
  const block = (subzone: Subzone): Room[] => live(subzone.rooms).filter((r) => r.coords !== undefined && !listed.has(r.id));
  for (const e of layout.subzones) {
    const found = subzones.get(e.id);
    if (found && block(found.subzone).length === 0) errors.push(`subzone ${e.id} has no placed room left to move`);
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, MAX_ERRORS) };

  const named: Counts = { continents: layout.continents.length, areas: layout.areas.length, subzones: layout.subzones.length, rooms: layout.rooms.length };
  const moved = emptyCounts();
  const unchanged = emptyCounts();
  const movedRooms = new Set<string>();
  let roomsShifted = 0;
  let unplacedRooms = 0;

  for (const [list, kind, find] of [
    [layout.continents, 'continents', (id: string): Continent | Area => continents.get(id) as Continent],
    [layout.areas, 'areas', (id: string): Continent | Area => areas.get(id) as Area],
  ] as const) {
    for (const e of list) {
      const target = find(e.id);
      const next = boxed(target.placement, e);
      if (sameBox(target.placement, next)) unchanged[kind] += 1;
      else {
        target.placement = next;
        moved[kind] += 1;
      }
    }
  }

  for (const e of layout.subzones) {
    const { subzone } = subzones.get(e.id) as { subzone: Subzone };
    const members = block(subzone);
    const minX = Math.min(...members.map((r) => (r.coords as { x: number }).x));
    const minY = Math.min(...members.map((r) => (r.coords as { y: number }).y));
    const dx = roundPosition(e.x - minX);
    const dy = roundPosition(e.y - minY);
    unplacedRooms += live(subzone.rooms).filter((r) => r.coords === undefined && !listed.has(r.id)).length;
    if (dx === 0 && dy === 0) {
      unchanged.subzones += 1;
      continue;
    }
    for (const room of members) {
      const c = room.coords as { x: number; y: number; z?: number };
      room.coords = { ...c, x: roundPosition(c.x + dx), y: roundPosition(c.y + dy) };
      movedRooms.add(room.id);
    }
    roomsShifted += members.length;
    moved.subzones += 1;
  }

  for (const e of layout.rooms) {
    const { room } = rooms.get(e.id) as { room: Room };
    if (room.coords !== undefined && room.coords.x === e.x && room.coords.y === e.y) {
      unchanged.rooms += 1;
      continue;
    }
    room.coords = { ...room.coords, x: e.x, y: e.y };
    movedRooms.add(room.id);
    moved.rooms += 1;
  }

  return { ok: true, map: out, report: { named, moved, unchanged, roomsShifted, unplacedRooms, collisions: collisionsOf(out, movedRooms) } };
}

/** The cells a moved room shares with another live room of the same area on the same floor, in a stable order. */
function collisionsOf(map: MapFile, movedRooms: ReadonlySet<string>): MapLayoutCollision[] {
  const found: MapLayoutCollision[] = [];
  for (const continent of map.continents)
    for (const area of continent.areas) {
      const cells = new Map<string, Room[]>();
      for (const subzone of area.subzones)
        for (const room of live(subzone.rooms)) {
          if (room.coords === undefined) continue;
          const key = `${room.coords.x},${room.coords.y},${room.coords.z ?? 0}`;
          cells.set(key, [...(cells.get(key) ?? []), room]);
        }
      for (const [key, inCell] of cells) {
        if (inCell.length < 2 || !inCell.some((r) => movedRooms.has(r.id))) continue;
        const [x, y, z] = key.split(',').map(Number);
        found.push({ area: area.id, x, y, z, rooms: inCell.length });
      }
    }
  return found.sort((a, b) => cmp(a.area, b.area) || a.z - b.z || a.y - b.y || a.x - b.x);
}

export interface LayoutFromMaps {
  layout: MapLayout;
  /** Entries written on a rounded position (the edited map's coordinates may have more than two decimals). */
  rounded: number;
  /** Differences the file cannot hold: a placement taken away, and a room that changed floor. */
  skipped: number;
}

/** A position on the file's grid: hundredths of a cell (free placement keeps where it was dropped). */
const cell = roundPosition;

/**
 * The overlay that turns `seed` into `edited`: only what differs, by id. A subzone whose rooms mostly moved by the same step becomes one `subzones`
 * entry (its block), and only the rooms that went somewhere else are named; `applyMapLayout(seed, layout)` then gives the edited positions back.
 * Things the two maps do not both have (a room added or removed) are ignored.
 */
export function layoutFromMaps(seed: MapFile, edited: MapFile, world: MapLayoutWorld): LayoutFromMaps {
  const layout: MapLayout = { world, continents: [], areas: [], subzones: [], rooms: [] };
  let rounded = 0;
  let skipped = 0;
  const box = (id: string, was: AreaPlacement | null | undefined, now: AreaPlacement | null | undefined): MapLayoutBox | null => {
    if (now == null) {
      if (was != null) skipped += 1;
      return null;
    }
    const e: MapLayoutBox = { id, x: cell(now.x), y: cell(now.y), ...(now.w !== undefined ? { w: cell(now.w) } : {}), ...(now.h !== undefined ? { h: cell(now.h) } : {}) };
    if (e.x !== now.x || e.y !== now.y || e.w !== now.w || e.h !== now.h) rounded += 1;
    return was != null && was.x === e.x && was.y === e.y && was.w === e.w && was.h === e.h ? null : e;
  };
  const seedAreas = new Map<string, Area>();
  const seedRooms = new Map<string, Room>();
  const seedSubzones = new Map<string, Subzone>();
  const seedContinents = new Map(seed.continents.map((c) => [c.id, c] as const));
  for (const continent of seed.continents)
    for (const area of continent.areas) {
      seedAreas.set(area.id, area);
      for (const subzone of area.subzones) {
        seedSubzones.set(subzone.id, subzone);
        for (const room of live(subzone.rooms)) seedRooms.set(room.id, room);
      }
    }
  for (const continent of edited.continents) {
    const was = seedContinents.get(continent.id);
    if (was) {
      const e = box(continent.id, was.placement, continent.placement);
      if (e) layout.continents.push(e);
    }
    for (const area of continent.areas) {
      const wasArea = seedAreas.get(area.id);
      if (wasArea) {
        const e = box(area.id, wasArea.placement, area.placement);
        if (e) layout.areas.push(e);
      }
      for (const subzone of area.subzones) {
        const wasSubzone = seedSubzones.get(subzone.id);
        if (!wasSubzone) continue;
        const nowRooms = new Map(live(subzone.rooms).map((r) => [r.id, r] as const));
        const step = (r: Room): { dx: number; dy: number } | null => {
          const now = nowRooms.get(r.id)?.coords;
          return r.coords && now ? { dx: roundPosition(cell(now.x) - cell(r.coords.x)), dy: roundPosition(cell(now.y) - cell(r.coords.y)) } : null;
        };
        const placed = live(wasSubzone.rooms).filter((r) => r.coords !== undefined);
        // the commonest step of the rooms that stayed in the subzone; a step of 0 means no block moved
        const tally = new Map<string, { dx: number; dy: number; n: number }>();
        for (const r of placed) {
          const s = step(r);
          if (!s) continue;
          const key = `${s.dx},${s.dy}`;
          tally.set(key, { ...s, n: (tally.get(key)?.n ?? 0) + 1 });
        }
        const common = [...tally.values()].sort((a, b) => b.n - a.n || a.dx - b.dx || a.dy - b.dy)[0];
        const blockStep = common && common.n >= 2 && (common.dx !== 0 || common.dy !== 0) ? common : null;
        // A room gone from the edited map is not named and travels with the block, as apply will have it. Every other room is named unless it
        // went exactly where the block goes (or, with no block, did not move).
        const own: Room[] = [];
        for (const r of live(wasSubzone.rooms)) {
          const now = nowRooms.get(r.id)?.coords;
          if (!now) continue;
          if (r.coords !== undefined && (r.coords.z ?? 0) !== (now.z ?? 0)) skipped += 1;
          const s = step(r);
          const withBlock = blockStep !== null && s !== null && s.dx === blockStep.dx && s.dy === blockStep.dy;
          const stayed = blockStep === null && s !== null && s.dx === 0 && s.dy === 0;
          if (!withBlock && !stayed) own.push(r);
        }
        for (const r of own) {
          const now = nowRooms.get(r.id)?.coords as { x: number; y: number };
          if (cell(now.x) !== now.x || cell(now.y) !== now.y) rounded += 1;
          layout.rooms.push({ id: r.id, x: cell(now.x), y: cell(now.y) });
        }
        if (blockStep) {
          // apply moves the placed rooms that are not named, so the anchor is the corner of exactly those, after the step
          const unnamed = placed.filter((r) => !own.some((o) => o.id === r.id));
          layout.subzones.push({
            id: subzone.id,
            x: roundPosition(Math.min(...unnamed.map((r) => cell((r.coords as { x: number }).x))) + blockStep.dx),
            y: roundPosition(Math.min(...unnamed.map((r) => cell((r.coords as { y: number }).y))) + blockStep.dy),
          });
        }
      }
    }
  }
  for (const name of ['continents', 'areas', 'subzones', 'rooms'] as const)
    (layout[name] as { id: string }[]).sort((p, q) => cmp(p.id, q.id));
  return { layout, rounded, skipped };
}
