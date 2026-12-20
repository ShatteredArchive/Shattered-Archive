#!/usr/bin/env node
/**
 * Gives parts of an area subzones of their own (src/publish/splitSubzones.ts) and writes the whole map for publish-audited.mjs. The list is a JSON
 * array a person reviewed: [{ "areaId": "<area id>", "id": "<new subzone id>", "name": "<name>", "roomIds": ["<room id>", ...] }]. Nothing is
 * written when any entry is wrong. Applying the same list again changes nothing, so run it again after the map is rebuilt.
 *
 *   node services/shattered-maps-core/scripts/split-subzones.mjs (--in <map.json> | --published <folder>) --splits <list> --out <map.json>
 *   node services/shattered-maps-core/scripts/split-subzones.mjs (--in <map.json> | --published <folder>) --list <area id>
 *
 * `--list` prints each room of one area (subzone, id, title) to write the list from, and writes nothing.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readPublishedFolder } from './published-folder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv, flags) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    const name = arg.replace(/^--/, '');
    if (!arg.startsWith('--') || !flags.includes(name)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    args[name] = value;
  }
  return args;
}

/** Never write into a web root from here: publish-audited.mjs is the only publisher. */
function refuseWebRoot(file) {
  if (
    path
      .resolve(file)
      .split(/[\\/]/)
      .some((seg) => seg.toLowerCase() === 'wwwroot')
  )
    throw new Error('refusing to write under a wwwroot folder');
}

export async function run(argv, log = console.log) {
  const args = parseArgs(argv, ['in', 'published', 'splits', 'out', 'list']);
  if (!args.in === !args.published) throw new Error('give one of --in <map.json> and --published <folder>');
  if (args.list && (args.splits || args.out)) throw new Error('--list writes nothing: do not combine it with --splits or --out');
  if (!args.list) for (const need of ['splits', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  if (args.out) refuseWebRoot(args.out);
  const entry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(entry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(entry).href);

  let map;
  if (args.published) map = readPublishedFolder(core, args.published);
  else {
    const parsed = JSON.parse(fs.readFileSync(args.in, 'utf8'));
    map = parsed.map ?? parsed;
  }

  if (args.list) {
    const area = map.continents.flatMap((c) => c.areas).find((a) => a.id === args.list);
    if (!area) throw new Error(`the area "${args.list}" is not on the map`);
    for (const subzone of area.subzones)
      for (const room of subzone.rooms) if (room.aliasOf === undefined) log(`${subzone.name}\t${room.id}\t${room.title}`);
    return;
  }

  const list = JSON.parse(fs.readFileSync(args.splits, 'utf8'));
  if (!Array.isArray(list)) throw new Error('the list of subzones must be a JSON array');
  const result = core.splitSubzones(map, list);
  if (!result.ok) throw new Error(result.reason);
  fs.writeFileSync(args.out, JSON.stringify(result.map), 'utf8');
  for (const s of result.report.subzones)
    log(`${s.areaId}: "${s.name}" (${s.id}) has ${s.rooms} room(s), ${s.moved} moved now${s.created ? ', new' : ''}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`split-subzones: ${error.message}`);
    process.exit(1);
  });
}
