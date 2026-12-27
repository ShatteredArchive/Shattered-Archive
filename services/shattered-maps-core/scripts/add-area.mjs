#!/usr/bin/env node
/**
 * Adds one area the map lacks from the walked layer (src/publish/addArea.ts) and writes the whole map for publish-audited.mjs. Prints the
 * rooms for a person to check.
 *
 *   node services/shattered-maps-core/scripts/add-area.mjs (--in <map.json> | --published <audited folder>) --walked <walked layer>
 *     --title <a room title of the area> --area-id <slug> --area-name <name> --out <map.json>
 *     [--beside <published room id>] [--exact] [--is "<walked title>=<published room id>"]... [--same-room "<walked room id>=<published room id>"]... [--renew <published room id>]... [--stop-at "<walked title>"]... [--separate "<walked title>"]... [--sector-subzone "<sector>=<name>=<kind>"]...
 *
 * --separate: the game now prints this title for a place the map holds under an older title (same text): add it as a room of its own so both names place a player (without it the same long text is taken for a renamed room and nothing is added). --same-room: one walked room (by its id in the layer) is a published one, where look-alike rooms share a title. --renew: that published room was rebuilt in the game and takes the walked title, description and sector. --stop-at: a title the flood never adds nor crosses (a neighbouring place the map also lacks). --sector-subzone: the rooms of a sector go to a
 * subzone of their own with that kind (maze, teleport, loop, consistent). --exact: the walked rooms are already told apart (audit:region-trace): never merge two that differ. --beside: a published room the area sits beside, for an area no walk joins to the map. --published reads an audited folder instead of a whole-map file.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPublishedFolder } from './published-folder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv, flags, switches = []) {
  const args = { same: [], sameRoom: [], renew: [], stopAt: [], separate: [], sectorSubzones: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    const name = arg.replace(/^--/, '');
    if (arg.startsWith('--') && switches.includes(name)) {
      args[name] = true;
      continue;
    }
    if (!arg.startsWith('--') || !flags.includes(name)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (name === 'is') args.same.push(value);
    else if (name === 'same-room') args.sameRoom.push(value);
    else if (name === 'renew') args.renew.push(value);
    else if (name === 'stop-at') args.stopAt.push(value);
    else if (name === 'separate') args.separate.push(value);
    else if (name === 'sector-subzone') args.sectorSubzones.push(value);
    else args[name] = value;
  }
  return args;
}

/** Never write into a web root from here: these steps feed the LOCAL audited folder; publish-audited.mjs is the only publisher. */
function refuseWebRoot(file) {
  if (path.resolve(file).split(/[\\/]/).some((seg) => seg.toLowerCase() === 'wwwroot')) throw new Error('refusing to write under a wwwroot folder');
}

async function loadCore() {
  const entry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(entry)) throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  return import(pathToFileURL(entry).href);
}

export async function run(argv, log = console.log) {
  const args = parseArgs(argv, ['in', 'published', 'walked', 'title', 'area-id', 'area-name', 'out', 'beside', 'is', 'same-room', 'renew', 'stop-at', 'separate', 'sector-subzone'], ['exact']);
  for (const need of ['walked', 'title', 'area-id', 'area-name', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  if (Boolean(args.in) === Boolean(args.published)) throw new Error('give exactly one of --in and --published');
  refuseWebRoot(args.out);
  const same = Object.fromEntries(
    args.same.map((pair) => {
      const at = pair.lastIndexOf('=');
      if (at < 1) throw new Error(`--is needs "<walked title>=<room id>", not "${pair}"`);
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
  const sameRoom = Object.fromEntries(
    args.sameRoom.map((pair) => {
      const at = pair.lastIndexOf('=');
      if (at < 1) throw new Error(`--same-room needs "<walked room id>=<room id>", not "${pair}"`);
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
  const core = await loadCore();
  const sectorSubzones = args.sectorSubzones.map((text) => {
    const rule = core.parseSectorSubzone(text);
    if ('error' in rule) throw new Error(rule.error);
    return rule;
  });
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const walked = read(args.walked);
  const result = core.addAreaFromWalk(args.published ? readPublishedFolder(core, args.published) : read(args.in), walked.map ?? walked, {
    startTitle: args.title,
    areaId: args['area-id'],
    areaName: args['area-name'],
    ...(args.beside ? { beside: args.beside } : {}),
    ...(args.exact ? { exact: true } : {}),
    same,
    sameRoom,
    renew: args.renew,
    stopAt: args.stopAt,
    separate: args.separate,
    sectorSubzones,
  });
  if (!result.ok) throw new Error(result.reason);
  fs.writeFileSync(args.out, JSON.stringify(result.map), 'utf8');
  const r = result.report;
  log(`area ${r.areaId} on continent ${r.continentId}: ${r.rooms.length} rooms, ${r.links} new links`);
  for (const zone of r.subzones) log(`  subzone ${zone.id} "${zone.name}" (${zone.kind}): ${zone.rooms} rooms`);
  for (const stop of r.skipped) log(`  stopped at "${stop.title}": ${stop.records} walked record${stop.records === 1 ? '' : 's'} not added`);
  for (const room of r.rooms) log(`  ${room.id}  ${room.title}  (${room.records} record${room.records === 1 ? '' : 's'})`);
  for (const way of r.fromTwin) log(`exit no walk followed, taken from the published twin ${way.twin}: ${way.roomId} ${way.dir} -> ${way.to} (candidate)`);
  for (const room of r.renewed) log(`renewed ${room.id}: "${room.was}" is now "${room.now}"`);
  for (const way of r.entries) log(`entered from ${way.from} ${way.dir} -> ${way.to}`);
  for (const way of r.blocked) log(`left alone (leads elsewhere already): ${way.from} ${way.dir}, a walk went to ${way.to}`);
  for (const c of r.conflicts) log(`walks disagree: ${c.roomId} ${c.dir} -> ${c.targets.join(', ')} (the first was kept)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`add-area: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
