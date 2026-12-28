#!/usr/bin/env node
/**
 * Marks the community database's doors and locked doors on the published map and writes the whole map as one file for publish-audited.mjs.
 *
 *   node services/shattered-maps-core/scripts/apply-doors.mjs --published <audited folder> --db <file.dbm> --out <map.json>
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { readPublishedFolder } from './published-folder.mjs';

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
  const args = parseArgs(argv, ['published', 'db', 'out']);
  for (const need of ['published', 'db', 'out']) if (!args[need]) throw new Error(`--${need} is required`);
  refuseWebRoot(args.out);
  const core = await loadCore();
  const db = new DatabaseSync(args.db, { readOnly: true });
  let rows;
  try {
    rows = db.prepare('SELECT ExitId, ExitKindID FROM ExitTbl WHERE ExitKindID IN (1, 2)').all();
  } finally {
    db.close();
  }
  const { map, report } = core.applyDoors(readPublishedFolder(core, args.published), core.doorsOfExits(rows));
  fs.writeFileSync(args.out, JSON.stringify(map), 'utf8');
  log(`doors ${report.doors}, locked ${report.locked}, database door exits with no link on the map ${report.unmatched.length}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`apply-doors: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
