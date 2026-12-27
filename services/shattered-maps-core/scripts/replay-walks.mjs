#!/usr/bin/env node
/**
 * Replays the walks in the game-server logs against the route search and prints counts only (see src/route/walkReplay.ts). Reads, never writes.
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/replay-walks.mjs --logs <game-server log folder> [--map <published map folder>]
 *        [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--target host:port ...] [--examples] [--write-scenarios <file.json>] [--per-kind <n>]
 *        [--write-baseline <file.json>] [--check-baseline <file.json>]
 *
 * The room the player stood in is the locator's own (trail and variants on, as the game client runs it); a walk is a run of moves from a sure
 * room. For every move made, the route from that room to the walk's last sure room is searched: was the move the route's first, or on a cheapest
 * way? For every refused move: did the map offer the exit (a phantom), and is there a way round it? `--examples` adds up to 12 notable moves of each kind
 * (room ids and directions only). `--map` defaults to the folder the site publishes from.
 *
 * `--write-baseline` keeps the shares of this replay; `--check-baseline` replays again and exits 1, naming each share that fell by more than a
 * point (a change to the route search or costs, a new map, another week of logs). Run it with the same `--from`/`--to` as the baseline's.
 *
 * `--write-scenarios` lifts walks out of the logs as small worlds to play again (see `buildScenarios`): an exit the map has and the game refuses, an
 * exit with no door that is shut, and trips made by the cheapest way. The game client replays them through its own route service and walker
 * (`walkScenarios.test.ts`); they hold room ids, sectors and directions only.
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { logFiles } from './replay-locator.mjs';
import { readPublishedFolder } from './published-folder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TARGET = 'dsl-mud.org:4000';
const DEFAULT_MAP = 'C:/Projects/DSL/Server/Server.Web.Public/wwwroot/data/world-map';

export function parseArgs(argv) {
  const args = { targets: [], map: DEFAULT_MAP, examples: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    const named = { '--write-scenarios': 'writeScenarios', '--per-kind': 'perKind', '--write-baseline': 'writeBaseline', '--check-baseline': 'checkBaseline' };
    if (Object.hasOwn(named, arg)) {
      const value = argv[(i += 1)];
      if (value === undefined) throw new Error(`${arg} needs a value`);
      args[named[arg]] = value;
      continue;
    }
    if (arg === '--examples') {
      args.examples = true;
      continue;
    }
    if (!['--logs', '--map', '--from', '--to', '--target'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (arg === '--target') args.targets.push(value);
    else args[arg.slice(2)] = value;
  }
  if (!args.logs) throw new Error('--logs <folder> is required');
  for (const flag of ['from', 'to']) {
    if (args[flag] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(args[flag])) throw new Error(`--${flag} must be YYYY-MM-DD`);
  }
  if (args.targets.length === 0) args.targets = [DEFAULT_TARGET];
  return args;
}

/** Plays the logs through the locator and the walk recorder; returns the walks and the map. */
export async function readWalks(args, core) {
  const map = readPublishedFolder(core, args.map);
  const recorder = core.createWalkRecorder();
  const replay = core.createLocatorReplay(map, {
    targets: args.targets,
    trail: true,
    variants: true,
    onView: (view) => recorder.view(view),
    onFailure: (failure) => recorder.failure(failure),
  });
  const files = logFiles(args.logs, core.isReplayLogFile, args.from, args.to);
  for (const { file } of files) {
    const lines = createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) replay.line(line);
  }
  return { map, walks: recorder.walks(), files: files.length, locator: replay.report() };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);
  const { map, walks, files, locator } = await readWalks(args, core);
  const score = await core.scoreWalks(map, walks, { examples: args.examples });
  console.log(`target: ${args.targets.join(', ')} · files: ${files} · arrivals: ${locator.arrivals} (sure ${locator.sure})`);
  for (const line of core.scoreLines(score)) console.log(line);
  if (args.writeScenarios !== undefined) {
    const scenarios = await core.buildScenarios(map, walks, args.perKind === undefined ? {} : { perKind: Number(args.perKind) });
    fs.writeFileSync(args.writeScenarios, `${JSON.stringify({ about: 'Walks lifted from the game-server logs; see services/shattered-maps-core/scripts/replay-walks.mjs', scenarios })}\n`);
    console.log(`scenarios written: ${scenarios.length} (${['phantom', 'shut', 'trip'].map((k) => `${k} ${scenarios.filter((s) => s.kind === k).length}`).join(', ')}) to ${args.writeScenarios}`);
  }
  const about = `logs ${args.from ?? 'first'} to ${args.to ?? 'last'}, map ${path.basename(args.map)}`;
  if (args.writeBaseline !== undefined) {
    fs.writeFileSync(args.writeBaseline, `${JSON.stringify(core.baselineOf(score, about), null, 2)}\n`);
    console.log(`baseline written to ${args.writeBaseline}`);
  }
  if (args.checkBaseline !== undefined) {
    const problems = core.compareToBaseline(score, JSON.parse(fs.readFileSync(args.checkBaseline, 'utf8')));
    for (const problem of problems) console.log(`WORSE: ${problem}`);
    if (problems.length > 0) process.exitCode = 1;
    else console.log('baseline: nothing got worse');
  }
  if (args.examples) for (const e of score.examples) console.log(`  ${e.walkDay} ${e.from} ${e.move}: ${e.kind}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`replay-walks: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
