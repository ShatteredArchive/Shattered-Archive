#!/usr/bin/env node
/**
 * Puts the owner's arrangement (a `shattered-map-layout` file, written by the Mapper's Export map layout) on top of an audited map: continents on the
 * world, areas on their continent, a subzone's block of rooms, single rooms, all by the map's own ids. The seed is never edited by hand: run this after
 * every rebuild of the audited map so the arrangement is applied again (MAPID-16). Run it after layout-continent.mjs and apply-builder-layout.mjs and
 * before publish-audited.mjs:
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/apply-map-layout.mjs --world <dsl|sandbox> --in <audited-map.json> --layout <file.map-layout.json> --out <audited-map.json>
 *
 * Everything is checked before anything is written: the file must be valid and for the same `--world`, every id it names must still be in the map, and
 * the result must be a valid map; otherwise the run stops with the reason and writes nothing (an existing --out is left as it was). Applying the same
 * file twice gives the same map. The output path may not contain a `wwwroot` segment: the audited layer reaches the site only through
 * publish-audited.mjs, on the owner's word.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const WORLDS = ['dsl', 'sandbox'];

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (!['--world', '--in', '--layout', '--out'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
    args[arg.slice(2)] = value;
  }
  for (const needed of ['world', 'in', 'layout', 'out']) if (!args[needed]) throw new Error(`--${needed} is required`);
  if (!WORLDS.includes(args.world)) throw new Error(`--world must be one of ${WORLDS.join(', ')} (got ${args.world})`);
  if (
    path
      .resolve(args.out)
      .split(/[\\/]/)
      .some((seg) => seg.toLowerCase() === 'wwwroot')
  )
    throw new Error(
      "--out may not be under a wwwroot folder: the audited layer is published with publish-audited.mjs, on the owner's word",
    );
  return args;
}

/** The layout file, read with the core's strict reader, and checked to belong to `world`. */
export function readLayout(file, world, core) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`--layout is not a file: ${file}`);
  const parsed = core.parseMapLayout(fs.readFileSync(file, 'utf8'));
  if (!parsed.ok) throw new Error(`${path.basename(file)}: ${parsed.error}`);
  if (parsed.layout.world !== world)
    throw new Error(`${path.basename(file)} is a layout for the ${parsed.layout.world} world, not the ${world} world (--world)`);
  return parsed.layout;
}

/** Applies the layout; returns the new map and the report, or throws with every id the map no longer has. */
export function applyOne(map, layout, core) {
  const applied = core.applyMapLayout(map, layout);
  if (!applied.ok) throw new Error(`the layout does not fit the map, nothing was written:\n  ${applied.errors.join('\n  ')}`);
  return applied;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);
  const layout = readLayout(path.resolve(args.layout), args.world, core);
  const input = core.validateMapFile(JSON.parse(fs.readFileSync(path.resolve(args.in), 'utf8')));
  if (!input.ok) throw new Error(`--in is not a valid map: ${input.errors.slice(0, 3).join('; ')}`);
  const { map, report } = applyOne(input.map, layout, core);
  const checked = core.validateMapFile(map);
  if (!checked.ok) throw new Error(`the result is not a valid map: ${checked.errors.slice(0, 3).join('; ')}`);
  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(path.resolve(args.out), JSON.stringify(map), 'utf8');
  console.log(JSON.stringify({ file: path.basename(args.layout), world: args.world, ...report }, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`apply-map-layout: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
