#!/usr/bin/env node
/**
 * The phone app carries copies of shared sources (it cannot import this workspace): the room locator, the route search and the world picture's cases. This writes those
 * copies and checks they still match.
 *
 *   node scripts/check-locator-parity.mjs [--write] [--mobile <dsl-client folder>]
 *
 * The copies are the core sources with their imports pointed at the phone's own files and a header saying where they came from; the shared
 * cases (cases.json of each group) are copied whole, so both apps run the same walks and the same routes. Without --write nothing changes and a
 * difference exits 1. With no phone repository next to this one there is nothing to check, which is said and is not a failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The core's sources: each group below is a folder of it. */
export const SOURCE = path.join(here, '..', 'services', 'shattered-maps-core', 'src');
const DEFAULT_MOBILE = path.join(here, '..', '..', 'shatteredarchive-mobile', 'dsl-client');

/**
 * What is copied and where it lands in the phone app. `schema` is the import path, from the copy, of the phone's hand-written schema file (the
 * core's `../schema.js` becomes it).
 */
export const GROUPS = [
  {
    name: 'locate',
    files: ['fingerprint.ts', 'locator.ts', 'roomText.ts', 'trail.ts', 'cases.json'],
    target: path.join('features', 'world-map', 'locate'),
    schema: './schema',
  },
  {
    name: 'route',
    files: ['findRoute.ts', 'graph.ts', 'steps.ts', 'cases.json'],
    target: path.join('features', 'world-map', 'route', 'shared'),
    schema: '../../locate/schema',
  },
  {
    name: 'world',
    files: ['cases.json'],
    target: path.join('features', 'world-map', 'world'),
    schema: '../locate/schema',
  },
];

export const header = (group, name) =>
  `// COPY of ShatteredArchive services/shattered-maps-core/src/${group.name}/${name}: do not edit here.\n` +
  '// Change the original, then run `node scripts/check-locator-parity.mjs --write` in ShatteredArchive.\n';

/** What the phone's copy of a file of `group` must hold. Line endings are not compared. */
export function copyOf(group, name, source) {
  const text = source.replace(/\r\n/g, '\n');
  if (!name.endsWith('.ts')) return text;
  const siblings = group.files.filter((file) => file.endsWith('.ts')).map((file) => file.slice(0, -3));
  const moved = text
    .replace(/ from '\.\.\/schema\.js';/g, ` from '${group.schema}';`)
    .replace(new RegExp(` from '\\./(${siblings.join('|')})\\.js';`, 'g'), " from './$1';");
  const allowed = new Set([group.schema, ...siblings.map((sibling) => `./${sibling}`)]);
  for (const found of moved.matchAll(/\bfrom '([^']*)';/g)) {
    if (!allowed.has(found[1])) throw new Error(`${name}: an import the phone copy cannot resolve: ${found[0]}`);
  }
  return header(group, name) + moved;
}

/** The files (`group/name`) whose copy differs (or is missing); with `write`, they are written. */
export function compare(sourceRoot, mobileDir, write = false) {
  const differing = [];
  for (const group of GROUPS) {
    const targetDir = path.join(mobileDir, group.target);
    for (const name of group.files) {
      const wanted = copyOf(group, name, fs.readFileSync(path.join(sourceRoot, group.name, name), 'utf8'));
      const target = path.join(targetDir, name);
      const have = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null;
      if (have === wanted) continue;
      differing.push(`${group.name}/${name}`);
      if (write) {
        fs.mkdirSync(targetDir, { recursive: true });
        fs.writeFileSync(target, wanted, 'utf8');
      }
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
  if (differing.length === 0) console.log("check-locator-parity: OK (the phone's copies are the shared ones)");
  else if (write) console.log(`check-locator-parity: wrote ${differing.join(', ')}`);
  else console.error(`check-locator-parity: the phone's copies differ: ${differing.join(', ')}. Run with --write.`);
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
