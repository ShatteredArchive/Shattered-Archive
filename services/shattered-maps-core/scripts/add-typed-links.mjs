#!/usr/bin/env node
/**
 * Adds the reviewed exits by a typed command (`enter tempest`) to a whole-map file (src/publish/addTypedLinks.ts) and writes the map for
 * publish-audited.mjs. The list is a JSON array a person reviewed: [{ "from": "<room id>", "command": "enter crack", "to": "<room id>",
 * "count": 7, "days": 5, "firstDay": "2026-08-04" }]. Nothing is written when any entry is wrong.
 *
 *   node services/shattered-maps-core/scripts/add-typed-links.mjs --in <map.json> --links <reviewed list> --prefix <id prefix> --out <map.json>
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
  const args = parseArgs(argv, ['in', 'links', 'prefix', 'out']);
  for (const need of ['in', 'links', 'prefix', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  refuseWebRoot(args.out);
  const entry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(entry))
    throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  const core = await import(pathToFileURL(entry).href);
  const list = JSON.parse(fs.readFileSync(args.links, 'utf8'));
  if (!Array.isArray(list)) throw new Error('the list of typed links must be a JSON array');
  const map = JSON.parse(fs.readFileSync(args.in, 'utf8'));
  const result = core.addTypedLinks(map.map ?? map, list, args.prefix);
  if (!result.ok) throw new Error(result.reason);
  fs.writeFileSync(args.out, JSON.stringify(result.map), 'utf8');
  log(`${result.report.added.length} typed link(s) added`);
  for (const t of result.report.added)
    log(
      `  ${t.id}  ${t.from} --[${t.command}]--> ${t.to}  (${t.traversals} sightings${t.offPage ? ', to another area' : ''})`,
    );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`add-typed-links: ${error.message}`);
    process.exit(1);
  });
}
