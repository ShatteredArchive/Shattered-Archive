#!/usr/bin/env node
/**
 * Folds the APPROVED map discoveries of the SIMULACRUM into its map: the JSON files the approval job (Server.Jobs `--map-discoveries`) wrote, one per approved
 * finding, become new areas of "maybe" rooms, each stamped "Simulacrum-found, to be verified on the DSL". Run it after `import-merc.mjs` (which rebuilds the map
 * from the area files and so has none of them) and before `publish-audited.mjs`:
 *
 *   node services/shattered-maps-core/scripts/import-merc.mjs --area-dir <merc-mud/2.4/area> --out <audited-map.json> --withhold lesserimpact.are
 *   node services/shattered-maps-core/scripts/integrate-discoveries.mjs --world sandbox --in <audited-map.json> --discoveries <folder of the files> --out <audited-map.json>
 *   node services/shattered-maps-core/scripts/publish-audited.mjs --in <audited-map.json> --out <the sandbox folder> --date YYYY-MM-DD
 *
 * One world, never two: `--world sandbox` is required and a file of the DSL (no stamp) is refused. A DSL finding is not folded here: the DSL's map is the owner's
 * audited pipeline, and a Simulacrum finding never becomes DSL data (ED2). A file that fails its checks is reported and skipped, never half-applied. The output
 * path may not contain a `wwwroot` folder.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (!['--world', '--in', '--discoveries', '--out', '--report'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`);
    args[arg.slice(2)] = value;
  }
  for (const needed of ['world', 'in', 'discoveries', 'out']) if (!args[needed]) throw new Error(`--${needed} is required`);
  if (args.world !== 'sandbox') throw new Error(`this folds the Simulacrum's findings only: --world must be sandbox (got ${args.world})`);
  if (path.resolve(args.out).split(/[\\/]/).some((seg) => seg.toLowerCase() === 'wwwroot'))
    throw new Error("--out may not be under a wwwroot folder: the Simulacrum's map is local to the owner's machine");
  return args;
}

/** The `*.json` files of the folder, in name order (so the result does not depend on the file system). A folder that is not there holds none. */
export function listContributions(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.json')).sort();
}

/**
 * Integrates every file of `dir` into `map`, one after the other. `core` is the built package. Returns the map and one report per file:
 * `{ file, integrated, areaId, roomIds, notes }`; a file that cannot be read is `integrated: false` with the reason.
 */
export function integrateFolder(core, map, dir) {
  let current = map;
  const reports = [];
  for (const file of listContributions(dir)) {
    let contribution;
    try {
      contribution = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    } catch (error) {
      reports.push({ file, integrated: false, notes: [`not readable JSON: ${error instanceof Error ? error.message : error}`] });
      continue;
    }
    const result = core.integrateDiscovery(current, contribution, 'sandbox');
    current = result.map;
    reports.push({ file, ...result.report });
  }
  return { map: current, reports };
}

export async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry)) throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);

  const input = core.validateMapFile(JSON.parse(fs.readFileSync(path.resolve(args.in), 'utf8')));
  if (!input.ok) throw new Error(`the input is not a valid map: ${input.errors.slice(0, 3).join('; ')}`);
  const { map, reports } = integrateFolder(core, input.map, path.resolve(args.discoveries));
  const valid = core.validateMapFile(map);
  if (!valid.ok) throw new Error(`the result is not a valid map: ${valid.errors.slice(0, 3).join('; ')}`);

  const out = path.resolve(args.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(map), 'utf8');
  if (args.report) {
    fs.mkdirSync(path.dirname(path.resolve(args.report)), { recursive: true });
    fs.writeFileSync(path.resolve(args.report), JSON.stringify(reports, null, 2), 'utf8');
  }
  const integrated = reports.filter((r) => r.integrated);
  console.log(
    JSON.stringify(
      { out, files: reports.length, integrated: integrated.length, skipped: reports.filter((r) => !r.integrated).map((r) => ({ file: r.file, notes: r.notes })), areas: integrated.map((r) => r.areaId) },
      null,
      2,
    ),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`integrate-discoveries: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
