#!/usr/bin/env node
/**
 * Measures the room locator on the game-server logs and prints counts only (see src/locate/replay.ts). Reads, never writes.
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder>
 *        [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--target host:port ...]
 *
 * `--logs` is searched at any depth for `server.log-<day>.jsonl`; `--map` is a folder of `<area id>.json.gz` files with `manifest.json`.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TARGET = 'dsl-mud.org:4000';

export function parseArgs(argv) {
  const args = { targets: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (!['--logs', '--map', '--from', '--to', '--target'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (arg === '--target') args.targets.push(value);
    else args[arg.slice(2)] = value;
  }
  if (!args.logs || !args.map) throw new Error('--logs <folder> and --map <published folder> are required');
  for (const flag of ['from', 'to']) {
    if (args[flag] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(args[flag]))
      throw new Error(`--${flag} must be YYYY-MM-DD`);
  }
  if (args.targets.length === 0) args.targets = [DEFAULT_TARGET];
  return args;
}

/** The log files between the two days (inclusive), oldest first. `isLogFile` is the core's rule for what a log file is. */
export function logFiles(folder, isLogFile, from, to) {
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (isLogFile(entry.name)) {
        const day = entry.name.slice('server.log-'.length, -'.jsonl'.length);
        if ((from === undefined || day >= from) && (to === undefined || day <= to)) found.push({ day, file: full });
      }
    }
  };
  walk(folder);
  return found.sort((a, b) => a.day.localeCompare(b.day) || a.file.localeCompare(b.file));
}

/** The published area files named by the folder's manifest, merged into one map. */
export function publishedMap(folder, mergeSlices) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  return mergeSlices(
    manifest.areas.map((area) =>
      JSON.parse(gunzipSync(fs.readFileSync(path.join(folder, area.file))).toString('utf8')),
    ),
  );
}

export async function run(args, core) {
  const replay = core.createLocatorReplay(publishedMap(args.map, core.mergeSlices), { targets: args.targets });
  const files = logFiles(args.logs, core.isReplayLogFile, args.from, args.to);
  for (const { file } of files) {
    const lines = createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) replay.line(line);
  }
  return { files: files.length, ...replay.report() };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const report = await run(args, await import(pathToFileURL(distEntry).href));
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`replay-locator: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
