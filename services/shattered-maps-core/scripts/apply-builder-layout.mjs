#!/usr/bin/env node
/**
 * Applies the layout files the MUD Builder writes ("Export layout" on its Map tab, or the Mapper's own export) to the Simulacrum's audited map,
 * so a layout drawn in the Builder reaches the world map. Run it between import-merc.mjs and publish-audited.mjs:
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/apply-builder-layout.mjs --world sandbox --in <audited-map.json> --layouts <folder of *.layout.json> --out <audited-map.json>
 *
 * Every `*.layout.json` file of the folder is read first and checked; the map is changed only when all of them are valid and the result is a valid
 * map, otherwise nothing is written. Rooms are matched on their room number (`vnum`): a number that matches no live room, or more than one, is listed
 * and skipped. No room, link or area is added or removed, and a room's floor (z) is kept. The Simulacrum's map only: --world must be sandbox, and the
 * output path may not contain a `wwwroot` segment (the audited layer reaches the site only through publish-audited.mjs, on the owner's word).
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const LAYOUT_SUFFIX = '.layout.json';

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (!['--world', '--in', '--layouts', '--out'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
    args[arg.slice(2)] = value;
  }
  for (const needed of ['world', 'in', 'layouts', 'out']) if (!args[needed]) throw new Error(`--${needed} is required`);
  if (args.world !== 'sandbox')
    throw new Error(`this lays out the Simulacrum's map only: --world must be sandbox (got ${args.world})`);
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

/** Every `*.layout.json` of a folder, read with the core's strict reader, in file-name order. One bad file refuses them all. */
export function readLayouts(dir, core) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`--layouts is not a folder: ${dir}`);
  const names = fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(LAYOUT_SUFFIX))
    .sort();
  if (names.length === 0) throw new Error(`no ${LAYOUT_SUFFIX} file in ${dir}`);
  return names.map((name) => {
    const parsed = core.parseBuilderLayout(fs.readFileSync(path.join(dir, name), 'utf8'));
    if (!parsed.ok) throw new Error(`${name}: ${parsed.error}`);
    return { name, layout: parsed.layout };
  });
}

/** Applies each layout in turn; returns the new map and one report per file. */
export function applyAll(map, layouts, core) {
  let next = map;
  const reports = [];
  for (const { name, layout } of layouts) {
    const applied = core.applyBuilderLayout(next, layout);
    next = applied.map;
    reports.push({ file: name, ...applied.report });
  }
  return { map: next, reports };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);
  const layouts = readLayouts(path.resolve(args.layouts), core);
  const input = core.validateMapFile(JSON.parse(fs.readFileSync(path.resolve(args.in), 'utf8')));
  if (!input.ok) throw new Error(`--in is not a valid map: ${input.errors.slice(0, 3).join('; ')}`);
  const { map, reports } = applyAll(input.map, layouts, core);
  const checked = core.validateMapFile(map);
  if (!checked.ok) throw new Error(`the result is not a valid map: ${checked.errors.slice(0, 3).join('; ')}`);
  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(path.resolve(args.out), JSON.stringify(map), 'utf8');
  console.log(JSON.stringify(reports, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`apply-builder-layout: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
