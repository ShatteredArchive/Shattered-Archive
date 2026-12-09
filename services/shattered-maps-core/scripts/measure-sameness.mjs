#!/usr/bin/env node
/**
 * How alike the rooms of each area of a published map are, from the map alone. Prints counts and percentages only. Reads, never writes.
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/measure-sameness.mjs --map <published map folder> [--areas <id,id>] [--walks N] [--seed N]
 *
 * A room "looks" as its title, its exits and the first 100 characters of its description. Rooms share within their own area; the surroundings
 * of a room are the looks of the rooms its exits lead to. The pin curve takes `--walks` end rooms spread evenly over an area, walks back from
 * each over the map's own links (a seeded choice where several lead in), and counts how often the last 0, 1, 2, 4, ... moves and what was seen
 * on the way can only have ended in one room of the whole map.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publishedMap } from './replay-locator.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const TRAIL_LENGTHS = [0, 1, 2, 4, 8, 12, 16, 20];

export function parseArgs(argv) {
  const args = { walks: 200, seed: 1 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (!['--map', '--areas', '--walks', '--seed'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (arg === '--map') args.map = value;
    else if (arg === '--areas') args.areas = value.split(',').filter((id) => id !== '');
    else {
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1) throw new Error(`${arg} needs a whole number of at least 1`);
      args[arg.slice(2)] = number;
    }
  }
  if (!args.map) throw new Error('--map <published folder> is required');
  return args;
}

/** mulberry32: the same seed gives the same walks. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rooms of the map with what each looks like, where its exits lead and what leads to it. */
function roomGraph(map, core) {
  const index = core.buildIndex(map);
  const rooms = new Map();
  for (const { room, areaId } of index.rooms.values()) {
    if (room.aliasOf !== undefined) continue;
    const exits = Object.keys(room.exits).filter(core.isDirection).sort();
    const description = core.normalizeDescription(room.description);
    const titleExits = JSON.stringify([core.normalizeTitle(room.title), exits]);
    rooms.set(room.id, {
      id: room.id,
      areaId,
      described: description !== '',
      titleExits,
      look: JSON.stringify([titleExits, description.slice(0, core.DESCRIPTION_PREFIX)]),
      next: new Map(),
      from: [],
    });
  }
  for (const room of rooms.values()) {
    for (const [direction, linkId] of Object.entries(index.rooms.get(room.id).room.exits)) {
      const to = index.links.get(linkId)?.to;
      if (typeof to !== 'string' || !rooms.has(to)) continue;
      room.next.set(direction, to);
      rooms.get(to).from.push({ id: room.id, direction });
    }
  }
  return rooms;
}

/** How many of the rooms have another room in the same group. */
function sharing(rooms, key) {
  const groups = new Map();
  for (const room of rooms) groups.set(key(room), (groups.get(key(room)) ?? 0) + 1);
  return rooms.filter((room) => groups.get(key(room)) > 1).length;
}

function surroundings(room, rooms) {
  const around = [...room.next].map(([direction, to]) => [direction, rooms.get(to).look]).sort();
  return JSON.stringify([room.look, around]);
}

/** For each trail length, whether the end of this walk is the only room the trail can have led to. */
function pinned(walk, rooms, byLook) {
  return TRAIL_LENGTHS.map((length) => {
    const steps = walk.slice(-Math.min(length, walk.length - 1) - 1);
    let candidates = new Set(byLook.get(rooms.get(steps[0].id).look));
    for (const step of steps.slice(1)) {
      const wanted = rooms.get(step.id).look;
      const next = new Set();
      for (const id of candidates) {
        const to = rooms.get(id).next.get(step.direction);
        if (to !== undefined && rooms.get(to).look === wanted) next.add(to);
      }
      candidates = next;
    }
    return candidates.size === 1;
  });
}

export function measure(map, core, { areas, walks = 200, seed = 1 } = {}) {
  const rooms = roomGraph(map, core);
  const byArea = new Map();
  const byLook = new Map();
  for (const room of rooms.values()) {
    if (!byArea.has(room.areaId)) byArea.set(room.areaId, []);
    byArea.get(room.areaId).push(room);
    if (!byLook.has(room.look)) byLook.set(room.look, []);
    byLook.get(room.look).push(room.id);
  }
  const longest = TRAIL_LENGTHS[TRAIL_LENGTHS.length - 1];
  const random = seeded(seed);
  const rows = [];
  for (const [id, list] of byArea) {
    if (areas !== undefined && !areas.includes(id)) continue;
    const pins = TRAIL_LENGTHS.map(() => 0);
    for (let i = 0; i < walks; i += 1) {
      // `walk` runs oldest first; each step carries the move that led to it
      const walk = [{ id: list[Math.floor((i * list.length) / walks)].id }];
      while (walk.length <= longest) {
        const { from } = rooms.get(walk[0].id);
        if (from.length === 0) break;
        const before = from[Math.floor(random() * from.length)];
        walk[0] = { id: walk[0].id, direction: before.direction };
        walk.unshift({ id: before.id });
      }
      pinned(walk, rooms, byLook).forEach((only, at) => {
        if (only) pins[at] += 1;
      });
    }
    rows.push({
      id,
      rooms: list.length,
      noDescription: list.filter((room) => !room.described).length,
      sameTitleExits: sharing(list, (room) => room.titleExits),
      sameLook: sharing(list, (room) => room.look),
      sameSurroundings: sharing(list, (room) => surroundings(room, rooms)),
      pins,
    });
  }
  return { seed, walks, rows };
}

const percent = (part, whole) => `${((100 * part) / whole).toFixed(1)}%`;

/** All the areas measured, then each, the largest share of look-alikes first. */
export function table({ seed, walks, rows }, names) {
  const lines = [
    `Seed ${seed}, ${walks} walks per area. "Pinned n": the share of walks whose end is the only room after n moves.`,
    '',
    `| Area | Rooms | No description | Share title and exits | Also the description start | Also the surroundings | ${TRAIL_LENGTHS.map((n) => `Pinned ${n}`).join(' | ')} |`,
    `|${'---|'.repeat(6 + TRAIL_LENGTHS.length)}`,
  ];
  const row = (label, r, samples) => {
    const share = (count) => `${count} (${percent(count, r.rooms)})`;
    lines.push(
      `| ${label} | ${r.rooms} | ${share(r.noDescription)} | ${share(r.sameTitleExits)} | ${share(r.sameLook)} | ` +
        `${share(r.sameSurroundings)} | ${r.pins.map((n) => percent(n, samples)).join(' | ')} |`,
    );
  };
  if (rows.length > 1) {
    const total = (key) => rows.reduce((sum, r) => sum + r[key], 0);
    const keys = ['rooms', 'noDescription', 'sameTitleExits', 'sameLook', 'sameSurroundings'];
    const all = Object.fromEntries(keys.map((key) => [key, total(key)]));
    all.pins = TRAIL_LENGTHS.map((_, at) => rows.reduce((sum, r) => sum + r.pins[at], 0));
    row('all measured', all, walks * rows.length);
  }
  for (const r of [...rows].sort((a, b) => b.sameLook / b.rooms - a.sameLook / a.rooms || a.id.localeCompare(b.id)))
    row(`${names.get(r.id) ?? r.id} (${r.id})`, r, walks);
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);
  const manifest = JSON.parse(fs.readFileSync(path.join(args.map, 'manifest.json'), 'utf8'));
  const names = new Map(manifest.areas.map((area) => [area.id, area.name]));
  console.log(table(measure(publishedMap(args.map, core.mergeSlices), core, args), names));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`measure-sameness: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
