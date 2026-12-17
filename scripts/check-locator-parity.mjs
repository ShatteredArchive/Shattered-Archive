#!/usr/bin/env node
/**
 * The phone app carries a copy of the shared room locator (it cannot import this workspace). This writes that copy and checks it still matches.
 *
 *   node scripts/check-locator-parity.mjs [--write] [--mobile <dsl-client folder>]
 *
 * The copies are the core sources with their imports pointed at the phone's own files and a header saying where they came from; the shared
 * cases (cases.json) are copied whole, so both apps run the same walks. Without --write nothing changes and a difference exits 1. With no phone
 * repository next to this one there is nothing to check, which is said and is not a failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.join(here, '..', 'services', 'shattered-maps-core', 'src', 'locate');
const DEFAULT_MOBILE = path.join(here, '..', '..', 'shatteredarchive-mobile', 'dsl-client');
export const FILES = ['fingerprint.ts', 'locator.ts', 'roomText.ts', 'trail.ts', 'cases.json'];
const TARGET = path.join('features', 'world-map', 'locate');

export const header = (name) =>
  `// COPY of ShatteredArchive services/shattered-maps-core/src/locate/${name}: do not edit here.\n` +
  '// Change the original, then run `node scripts/check-locator-parity.mjs --write` in ShatteredArchive.\n';

/** What the phone's copy of a file must hold. Line endings are not compared. */
export function copyOf(name, source) {
  const text = source.replace(/\r\n/g, '\n');
  if (!name.endsWith('.ts')) return text;
  const here = FILES.filter((file) => file.endsWith('.ts')).map((file) => file.slice(0, -3));
  const moved = text
    .replace(/ from '\.\.\/schema\.js';/g, " from './schema';")
    .replace(new RegExp(` from '\\./(${here.join('|')})\\.js';`, 'g'), " from './$1';");
  const left = new RegExp(`^import .* from '(?!\\./(?:schema|${here.join('|')})')[^']*';`, 'm').exec(moved);
  if (left) throw new Error(`${name}: an import the phone copy cannot resolve: ${left[0]}`);
  return header(name) + moved;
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
    console.log(`check-locator-parity: no phone app at ${mobile || '(no folder)'}: nothing to check`);
    return 0;
  }
  const differing = compare(SOURCE, mobile, write);
  if (differing.length === 0) console.log("check-locator-parity: OK (the phone's locator is the shared one)");
  else if (write) console.log(`check-locator-parity: wrote ${differing.join(', ')}`);
  else console.error(`check-locator-parity: the phone's copy differs: ${differing.join(', ')}. Run with --write.`);
  return differing.length === 0 || write ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`check-locator-parity: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
