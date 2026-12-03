#!/usr/bin/env node
/**
 * Adds one area the map lacks from the walked layer (src/publish/addArea.ts) and writes the whole map for publish-audited.mjs. Prints the
 * rooms for a person to check.
 *
 *   node services/shattered-maps-core/scripts/add-area.mjs --in <map.json> --walked <walked layer> --title <a room title of the area>
 *     --area-id <slug> --area-name <name> --out <map.json> [--is "<walked title>=<published room id>"]...
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv, flags) {
  const args = { same: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    const name = arg.replace(/^--/, '');
    if (!arg.startsWith('--') || !flags.includes(name)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (name === 'is') args.same.push(value);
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
  const args = parseArgs(argv, ['in', 'walked', 'title', 'area-id', 'area-name', 'out', 'is']);
  for (const need of ['in', 'walked', 'title', 'area-id', 'area-name', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  refuseWebRoot(args.out);
  const same = Object.fromEntries(
    args.same.map((pair) => {
      const at = pair.lastIndexOf('=');
      if (at < 1) throw new Error(`--is needs "<walked title>=<room id>", not "${pair}"`);
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
  const core = await loadCore();
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const walked = read(args.walked);
  const result = core.addAreaFromWalk(read(args.in), walked.map ?? walked, {
    startTitle: args.title,
    areaId: args['area-id'],
    areaName: args['area-name'],
    same,
  });
  if (!result.ok) throw new Error(result.reason);
  fs.writeFileSync(args.out, JSON.stringify(result.map), 'utf8');
  const r = result.report;
  log(`area ${r.areaId} on continent ${r.continentId}: ${r.rooms.length} rooms, ${r.links} new links`);
  for (const room of r.rooms) log(`  ${room.id}  ${room.title}  (${room.records} record${room.records === 1 ? '' : 's'})`);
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
