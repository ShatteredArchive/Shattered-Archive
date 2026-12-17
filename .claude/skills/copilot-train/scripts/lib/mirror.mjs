/* global structuredClone */
// The mirror: one continent of the audited DSL map written as Merc area files for the Simulacrum, through the Builder.
//
// What this module does, and what it never does:
//  - reads the published audited slices (one gzipped page per area) and merges one continent into one map;
//  - gives every room a Simulacrum room number from a range of its area and keeps the DSL-room-id -> number table
//    (the table is for the trainer's folder only: it is never written into a map file, an area file or a report that leaves it);
//  - exports each area with the repository's own `exportMerc`, so a cross-area exit carries the neighbour's number;
//  - checks the result the way the Builder will, before anything is sent.
// It never sends anything: `build-area.mjs` does, with the owner's word and an announced copyover. The DSL's own data is read
// only; nothing here writes to it.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

/** Where a mirror's room numbers start, and the highest number it may use (a `sh_int` holds 32767). */
export const MIRROR_START = 21000;
export const MIRROR_CEILING = 32767;
/** Each area gets a whole number of hundreds, with this many spare numbers for its own mobiles and objects. */
export const SPARE = 10;
const FILE_PREFIX = 'arkane_';

/** The audited folder's manifest (`manifest.json`) and the continent's area pages merged into one map. */
export function loadContinent(dir, continentId) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const continent = manifest.continents.find((c) => c.id === continentId);
  if (!continent) throw new Error(`the audited map has no continent ${continentId}`);
  const entries = manifest.areas.filter((a) => a.continentId === continentId);
  const areas = [];
  const links = new Map();
  let generatedAt;
  for (const entry of entries) {
    const page = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, entry.file))));
    generatedAt = page.generatedAt ?? generatedAt;
    for (const c of page.continents) for (const a of c.areas) areas.push(a);
    for (const link of page.links) if (!links.has(link.id)) links.set(link.id, link);
  }
  return {
    version: 1,
    generatedAt,
    continents: [{ id: continent.id, name: continent.name, areas }],
    links: [...links.values()],
  };
}

const roomsOfArea = (area) => area.subzones.flatMap((s) => s.rooms).filter((r) => r.aliasOf === undefined);

/** The area-file name for an area: `arkane_` + the name in lower case letters and digits, made unique with a number. */
export function mirrorFileName(name, used) {
  const clean = (text, length) => text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, length).replace(/_+$/g, '');
  const slug = clean(name, 24) || 'area';
  let file = `${FILE_PREFIX}${slug}.are`;
  for (let n = 2; used.has(file); n += 1) file = `${FILE_PREFIX}${clean(slug, 21)}_${n}.are`;
  used.add(file);
  return file;
}

/**
 * Plans the numbers: areas in the order of their ids, each a whole number of hundreds (rooms plus SPARE, rounded up),
 * from `start`; rooms in the order of their ids within the area. Pure and deterministic: the same map gives the same plan.
 * Throws when the continent does not fit below the ceiling. `taken` lists the ranges other areas already hold.
 */
export function planMirror(map, { start = MIRROR_START, ceiling = MIRROR_CEILING, taken = [] } = {}) {
  const used = new Set();
  const areas = [];
  const table = {};
  let next = start;
  const clash = (min, max) => taken.find((t) => min <= t.max && max >= t.min);
  const ordered = map.continents.flatMap((c) => c.areas).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const area of ordered) {
    const rooms = roomsOfArea(area).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (rooms.length === 0) continue;
    const size = Math.ceil((rooms.length + SPARE) / 100) * 100;
    let min = next;
    for (let hit = clash(min, min + size - 1); hit; hit = clash(min, min + size - 1)) min = hit.max + 1;
    const max = min + size - 1;
    if (max > ceiling) throw new Error(`the mirror does not fit: area ${area.id} would end at ${max}, above ${ceiling}`);
    rooms.forEach((room, i) => { table[room.id] = min + i; });
    areas.push({ id: area.id, name: area.name, file: mirrorFileName(area.name, used), min, max, rooms: rooms.length, firstFree: min + rooms.length });
    next = max + 1;
  }
  return { areas, table, first: start, last: next - 1 };
}

/** A copy of the map in which every room carries its Simulacrum number (the DSL's own numbers, if any, are replaced). */
export function withNumbers(map, table) {
  const copy = structuredClone(map);
  for (const c of copy.continents) for (const a of c.areas) for (const s of a.subzones) for (const r of s.rooms) {
    if (table[r.id] !== undefined) r.vnum = table[r.id]; else delete r.vnum;
  }
  return copy;
}

/**
 * Exports every planned area with `exportMerc` and returns the files with their reports.
 * `core` is the built shattered-maps-core, `credits` the header line.
 */
export function exportMirror(core, map, plan, { credits = 'Mirror of the audited map (training)' } = {}) {
  const numbered = withNumbers(map, plan.table);
  const files = [];
  for (const area of plan.areas) {
    const result = core.exportMerc(numbered, {
      level: 'area', id: area.id, fileName: area.file, vnumRange: { min: area.min, max: area.max }, areaName: area.name, credits,
    });
    if (result.report.errors.length > 0) throw new Error(`${area.id} ${area.name}: ${result.report.errors.join('; ')}`);
    files.push({ ...area, area: result.area, text: result.text, report: result.report });
  }
  return files;
}

/**
 * What the Builder will check, checked here first. Returns a list of problems (empty = fine):
 * every room number inside its area's range, used once across the whole mirror, every exit lands on a mirrored room,
 * no range overlaps another or any range the Builder already holds.
 */
export function checkMirror(plan, files, { taken = [] } = {}) {
  const problems = [];
  const owner = new Map();
  for (const f of files) {
    const rooms = f.area.sections.find((s) => s.kind === 'rooms').rooms;
    for (const r of rooms) {
      if (r.vnum < f.min || r.vnum > f.max) problems.push(`room ${r.vnum} of ${f.file} is outside ${f.min}-${f.max}`);
      if (owner.has(r.vnum)) problems.push(`room number ${r.vnum} is used by ${owner.get(r.vnum)} and ${f.file}`);
      owner.set(r.vnum, f.file);
    }
  }
  for (const f of files) {
    for (const r of f.area.sections.find((s) => s.kind === 'rooms').rooms) {
      for (const e of r.exits) if (!owner.has(e.toVnum)) problems.push(`room ${r.vnum} of ${f.file}: exit ${e.door} leads to ${e.toVnum}, which no mirrored area holds`);
    }
  }
  const sorted = [...plan.areas].sort((a, b) => a.min - b.min);
  for (let i = 1; i < sorted.length; i += 1) if (sorted[i].min <= sorted[i - 1].max) problems.push(`${sorted[i].file} overlaps ${sorted[i - 1].file}`);
  for (const a of plan.areas) {
    const hit = taken.find((t) => a.min <= t.max && a.max >= t.min);
    if (hit) problems.push(`${a.file} (${a.min}-${a.max}) overlaps the Builder's ${hit.file} (${hit.min}-${hit.max})`);
  }
  return problems;
}

/**
 * The recipe as the Builder will see it: the sections put together, written as an `.are` text, read back, and checked with the
 * merc-area validators (`merc` is the built merc-area). Returns `{ text, problems, warnings }`; `problems` empty = the Builder will accept it.
 */
export function roundTrip(merc, recipe) {
  const base = { kind: 'area', fileName: recipe.file, name: recipe.name, credits: recipe.credits, minVnum: recipe.min, maxVnum: recipe.max };
  const area = { sections: recipe.build(base) };
  const problems = [];
  let text;
  let again;
  try {
    text = merc.emitAreaFile(area);
    again = merc.parseAreaFile(text);
  } catch (error) {
    return { text: null, problems: [`${recipe.file}: ${error.message}`], warnings: [] };
  }
  if (merc.emitAreaFile(again) !== text) problems.push(`${recipe.file}: the file does not read back the same`);
  const scripts = merc.validateScripts(again);
  for (const e of scripts.errors) problems.push(`${recipe.file}: ${e}`);
  const refs = merc.validateRefs(again);
  for (const e of refs.errors) problems.push(`${recipe.file}: ${e}`);
  return { text, problems, warnings: refs.warnings };
}

/** The numbers of the rooms of one area of the mirror, by DSL room title (for a script or a link that needs one room). */
export function roomsByTitle(files, areaId) {
  const f = files.find((x) => x.id === areaId);
  if (!f) throw new Error(`no mirrored area ${areaId}`);
  return f.area.sections.find((s) => s.kind === 'rooms').rooms.map((r) => ({ vnum: r.vnum, name: r.name }));
}
