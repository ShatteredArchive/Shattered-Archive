#!/usr/bin/env node
/**
 * Gives published rooms the title the game prints now and keeps the old title as an older title of the same room (src/publish/retitleRooms.ts),
 * so a view with either title is that room. The list is a JSON array a person reviewed: [{ "id": "<room id>", "title": "<the title now>",
 * "description": "<the text now, optional>" }]. Nothing is written when any entry is wrong. The output feeds add-typed-links.mjs or publish-audited.mjs.
 *
 *   node services/shattered-maps-core/scripts/retitle-rooms.mjs (--in <map.json> | --published <audited folder>) --renames <reviewed list> --out <map.json>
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
  const args = parseArgs(argv, ['in', 'published', 'renames', 'out']);
  for (const need of ['renames', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  if (Boolean(args.in) === Boolean(args.published)) throw new Error('give exactly one of --in and --published');
  refuseWebRoot(args.out);
  const entry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(entry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(entry).href);
  const list = JSON.parse(fs.readFileSync(args.renames, 'utf8'));
  if (!Array.isArray(list)) throw new Error('the list of renames must be a JSON array');
  const source = args.published
    ? readPublishedFolder(core, args.published)
    : JSON.parse(fs.readFileSync(args.in, 'utf8'));
  const result = core.retitleRooms(source.map ?? source, list);
  if (!result.ok) throw new Error(result.reason);
  fs.writeFileSync(args.out, JSON.stringify(result.map), 'utf8');
  log(`${result.report.renamed.length} room(s) renamed`);
  for (const r of result.report.renamed)
    log(
      `  ${r.id}  "${r.from}" -> "${r.to}"  (older titles kept: ${r.older.length}${r.description ? ', text changed' : ''})`,
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`retitle-rooms: ${error.message}`);
    process.exit(1);
  });
}
