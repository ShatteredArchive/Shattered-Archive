#!/usr/bin/env node
/**
 * The phone app carries copies of the hidden-input gate and the session-log record builders (it cannot import this workspace). This writes
 * those copies and checks they still match.
 *
 *   node scripts/check-soh-parity.mjs [--write] [--mobile <dsl-client folder>]
 *
 * Copied: utils/utils-global/src/soh-gate.ts and session-log-records.ts (each with a header saying where it came from; they import nothing,
 * and a source that gains an import this check cannot point at a phone file is refused), and the two shared cases files, whole, so both apps
 * run the same scenarios. Without --write nothing changes and a difference exits 1. With no phone repository next to this one there is nothing
 * to check, which is said and is not a failure. Model: scripts/check-locator-parity.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.join(here, '..', 'utils', 'utils-global', 'src');
const DEFAULT_MOBILE = path.join(here, '..', '..', 'shatteredarchive-mobile', 'dsl-client');
export const FILES = ['soh-gate.ts', 'session-log-records.ts', 'soh-gate.cases.json', 'session-log-records.cases.json'];
const TARGET = path.join('features', 'session-log');

export const header = (name) =>
  `// COPY of ShatteredArchive utils/utils-global/src/${name}: do not edit here.\n` +
  '// Change the original, then run `node scripts/check-soh-parity.mjs --write` in ShatteredArchive.\n';

/** What the phone's copy of a file must hold. Line endings are not compared. */
export function copyOf(name, source) {
  const text = source.replace(/\r\n/g, '\n');
  if (!name.endsWith('.ts')) return text;
  const left = /^import .* from '[^']*';/m.exec(text);
  if (left) throw new Error(`${name}: an import the phone copy cannot resolve: ${left[0]}`);
  return header(name) + text;
}

/** The names of the files whose copy differs (or is missing); with `write`, they are written. */
export function compare(sourceDir, mobileDir, write = false) {
  const targetDir = path.join(mobileDir, TARGET);
  const differing = [];
  for (const name of FILES) {
    const wanted = copyOf(name, fs.readFileSync(path.join(sourceDir, name), 'utf8'));
    const target = path.join(targetDir, name);
    const have = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null;
    if (have === wanted) continue;
    differing.push(name);
    if (write) {
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(target, wanted, 'utf8');
    }
  }
  return differing;
}

function main(argv) {
  let mobile = DEFAULT_MOBILE;
  let write = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--') continue;
    if (argv[i] === '--write') write = true;
    else if (argv[i] === '--mobile') mobile = argv[(i += 1)] ?? '';
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (!mobile || !fs.existsSync(mobile)) {
    console.log(`check-soh-parity: no phone app at ${mobile || '(no folder)'}: nothing to check`);
    return 0;
  }
  const differing = compare(SOURCE, mobile, write);
  if (differing.length === 0) console.log("check-soh-parity: OK (the phone's gate and record builders are the shared ones)");
  else if (write) console.log(`check-soh-parity: wrote ${differing.join(', ')}`);
  else console.error(`check-soh-parity: the phone's copy differs: ${differing.join(', ')}. Run with --write.`);
  return differing.length === 0 || write ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`check-soh-parity: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
