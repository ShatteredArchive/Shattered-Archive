#!/usr/bin/env node
/**
 * Brings the published map up to the room audit (pnpm audit:rooms), writes the whole map for publish-audited.mjs, the older descriptions as one
 * gzip file per area into a LOCAL history folder (never published), and a report of every change for a person to read.
 *
 *   node services/shattered-maps-core/scripts/apply-audit.mjs --in <map.json> --audit <audit file> --out <map.json>
 *     --history <folder> --report <file> [--matrix <name matrix json>] [--names <one name per line>]... [--hold <room ids, one per line>]
 *
 * A room in the --hold file keeps its published title and text (# starts a comment); its older texts still go to the history.
 * A new text that holds a name of the matrix or of a --names file is withheld (counted in the report, by room id only).
 */
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { DEFAULT_MATRIX, namesFromMatrix, namesFromText } from '../../../scripts/check-private-names.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { names: [], matrix: DEFAULT_MATRIX };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (!['--in', '--audit', '--out', '--history', '--report', '--matrix', '--names', '--hold'].includes(arg)) throw new Error(`unknown argument: ${arg}`);
    const value = argv[(i += 1)];
    if (value === undefined) throw new Error(`${arg} needs a value`);
    if (arg === '--names') args.names.push(value);
    else args[arg.slice(2)] = value;
  }
  for (const need of ['in', 'audit', 'out', 'history', 'report']) if (!args[need]) throw new Error(`--${need} is required`);
  for (const target of [args.out, args.history, args.report]) {
    if (path.resolve(target).split(/[\\/]/).some((seg) => seg.toLowerCase() === 'wwwroot')) throw new Error('refusing to write under a wwwroot folder');
  }
  return args;
}

async function loadCore() {
  const entry = path.join(here, '..', 'dist', 'index.js');
  if (!fs.existsSync(entry)) throw new Error('the package is not built: run `pnpm --filter @shatteredarchive/shattered-maps-core build` first');
  return import(pathToFileURL(entry).href);
}

export async function run(argv, log = console.log) {
  const args = parseArgs(argv);
  const core = await loadCore();
  const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
  const names = namesFromMatrix(read(args.matrix));
  for (const file of args.names) names.push(...namesFromText(fs.readFileSync(file, 'utf8')));
  const saved = read(args.audit);
  const hold = args.hold
    ? fs.readFileSync(args.hold, 'utf8').split(/\r?\n/).map((line) => line.replace(/#.*$/, '').trim()).filter(Boolean)
    : [];
  const { map, report, history } = core.applyAudit(read(args.in), saved.audit ?? saved, { names, hold });
  fs.writeFileSync(args.out, JSON.stringify(map), 'utf8');
  fs.mkdirSync(args.history, { recursive: true });
  for (const [areaId, rooms] of Object.entries(history)) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(areaId)) throw new Error(`area "${areaId}" cannot be a file name`);
    fs.writeFileSync(path.join(args.history, `${areaId}.json.gz`), gzipSync(JSON.stringify(rooms)));
  }
  fs.writeFileSync(args.report, JSON.stringify(report, null, 2), 'utf8');
  log(
    `rooms audited ${report.rooms}: ${report.titles} titles, ${report.descriptions} descriptions and ${report.exits} exits changed; ` +
      `${report.withheld.length} withheld for a name; ${report.held.length} held; ${report.unknown} audited rooms not on this map; history for ${Object.keys(history).length} areas`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(`apply-audit: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  });
}
