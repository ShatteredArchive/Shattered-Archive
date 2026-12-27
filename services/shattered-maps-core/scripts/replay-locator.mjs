#!/usr/bin/env node
/**
 * Measures the room locator on the game-server logs and prints counts only (see src/locate/replay.ts). Reads, never writes.
 *
 *   pnpm --filter @shatteredarchive/shattered-maps-core build
 *   node services/shattered-maps-core/scripts/replay-locator.mjs --logs <game-server log folder> --map <published map folder>
 *        [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--target host:port ...]
 *        [--per-area] [--areas <id,id>] [--rules <json file>] [--description-changes] [--variants] [--trail] [--titles <word,word>]
 *
 * `--logs` is searched at any depth for `server.log-<day>.jsonl`; `--map` is a folder of `<area id>.json.gz` files with `manifest.json`.
 * `--per-area` prints a table (all play, then each area, odd and even days apart) instead of the JSON; `--areas` limits it to those areas
 * and, without `--per-area`, adds their counts to the JSON. `--rules` is a JSON file with some of the `LocatorRules` numbers.
 * `--variants`, `--description-changes` and `--trail` play the log as the game client does with what it learns and counts as a changed view.
 * `--titles` takes words (each at least 2 characters): it prints, by room title containing one of them, the arrivals off the map, sure and not sure,
 * the exit lists shown, and the runs of arrivals off the map that held such a title with the title that ended each (src/locate/titleReport.ts).
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TARGET = 'dsl-mud.org:4000';
const VALUE_FLAGS = ['--logs', '--map', '--from', '--to', '--target', '--areas', '--rules', '--titles'];
const MIN_TITLE_WORD = 2;

/** The words of `--titles`: trimmed, empties dropped; one line says what is wrong. */
function titleWords(text) {
  const words = text
    .split(',')
    .map((w) => w.trim())
    .filter((w) => w !== '');
  if (words.length === 0) throw new Error('--titles needs at least one word');
  const short = words.find((w) => w.length < MIN_TITLE_WORD);
  if (short !== undefined) throw new Error(`--titles words must have at least ${MIN_TITLE_WORD} characters: "${short}"`);
  return words;
}
const SWITCHES = {
  '--per-area': 'perArea',
  '--description-changes': 'descriptionChanges',
  '--variants': 'variants',
  '--trail': 'trail',
};

export function parseArgs(argv) {
  const args = { targets: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue; // pnpm passes a literal --
    if (Object.hasOwn(SWITCHES, arg)) {
      args[SWITCHES[arg]] = true;
      continue;
    }
    if (!VALUE_FLAGS.includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (arg === '--target') args.targets.push(value);
    else if (arg === '--areas') args.areas = value.split(',').filter((id) => id !== '');
    else if (arg === '--titles') args.titles = titleWords(value);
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

function manifestOf(folder) {
  return JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
}

/** The published area files named by the folder's manifest, merged into one map. */
export function publishedMap(folder, mergeSlices) {
  return mergeSlices(
    manifestOf(folder).areas.map((area) =>
      JSON.parse(gunzipSync(fs.readFileSync(path.join(folder, area.file))).toString('utf8')),
    ),
  );
}

function readRules(file, locatorRules) {
  let partial;
  try {
    partial = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`--rules ${file}: ${error instanceof Error ? error.message : error}`);
  }
  return locatorRules(partial);
}

export async function run(args, core) {
  const options = { targets: args.targets };
  if (args.rules !== undefined) options.rules = readRules(args.rules, core.locatorRules);
  if (args.descriptionChanges) options.descriptionChanges = true;
  if (args.variants) options.variants = true;
  if (args.trail) options.trail = true;
  const titleReport = args.titles === undefined ? undefined : core.createTitleReport({ titles: args.titles });
  if (titleReport) options.onView = (view) => titleReport.see(view);
  const replay = core.createLocatorReplay(publishedMap(args.map, core.mergeSlices), options);
  const files = logFiles(args.logs, core.isReplayLogFile, args.from, args.to);
  for (const { file } of files) {
    const lines = createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) replay.line(line);
  }
  const { halves, areas, ...counts } = replay.report();
  const report = {
    files: files.length,
    ...counts,
    ...(titleReport ? { targets: args.targets, titles: titleReport.report() } : {}),
  };
  if (!args.perArea && args.areas === undefined) return report;
  const wanted = args.areas ?? Object.keys(areas);
  const chosen = Object.fromEntries(wanted.filter((id) => areas[id]).map((id) => [id, areas[id]]));
  return { ...report, halves, areas: chosen };
}

const percent = (part, whole) => (whole === 0 ? '-' : `${((100 * part) / whole).toFixed(1)}%`);

/** All play, then the areas (the most arrivals first), each with its two halves and their sum. Counts and percentages only. */
export function areaTable(report, names) {
  const lines = [
    '| Area | Days | Arrivals | Described | One candidate | Sure | Contradicted | Wrong / checked sure | Trail answered / capped |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  const sum = ({ odd, even }) => Object.fromEntries(Object.keys(odd).map((key) => [key, odd[key] + even[key]]));
  const add = (label, halves) => {
    for (const [days, c] of [['all', sum(halves)], ...Object.entries(halves)]) {
      lines.push(
        `| ${label} | ${days} | ${c.arrivals} | ${percent(c.described, c.arrivals)} | ${percent(c.one, c.arrivals)} | ` +
          `${percent(c.sure, c.arrivals)} | ${c.contradicted} | ${c.sureContradicted} / ${c.sureChecked} (${percent(c.sureContradicted, c.sureChecked)}) | ` +
          `${percent(c.refined, c.arrivals)} / ${percent(c.capped, c.arrivals)} |`,
      );
    }
  };
  add('all play', report.halves);
  const arrivals = (halves) => halves.odd.arrivals + halves.even.arrivals;
  for (const [id, halves] of Object.entries(report.areas).sort((a, b) => arrivals(b[1]) - arrivals(a[1])))
    add(`${names.get(id) ?? id} (${id})`, halves);
  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const distEntry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(distEntry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(distEntry).href);
  const report = await run(args, core);
  if (args.titles !== undefined) {
    // the target and the file count come first: a pass over the wrong connection or an empty folder is seen at once
    console.log(`target: ${report.targets.join(', ')} · files: ${report.files} · arrivals: ${report.arrivals} (off the map ${report.offMap})`);
    if (args.perArea) {
      const names = new Map(manifestOf(args.map).areas.map((area) => [area.id, area.name]));
      console.log(`\n${areaTable(report, names)}`);
    }
    console.log(`\n${core.titleTable(report.titles)}`);
    return;
  }
  if (!args.perArea) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  const names = new Map(manifestOf(args.map).areas.map((area) => [area.id, area.name]));
  console.log(areaTable(report, names));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`replay-locator: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
