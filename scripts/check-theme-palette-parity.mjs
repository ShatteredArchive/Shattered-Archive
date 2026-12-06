#!/usr/bin/env node
/**
 * The phone app carries a copy of the theme palettes (it cannot import this workspace). This writes that copy and checks it still matches.
 *
 *   node scripts/check-theme-palette-parity.mjs [--write] [--mobile <dsl-client folder>]
 *
 * Two copies are kept, each byte for byte (line endings are not compared): themePalettes.json at features/theme/theme-palettes.json, and
 * themeMobileRoles.json (how a palette becomes the phone's colour roles) at features/theme/theme-mobile-roles.json, both under apps/game-client/src/features/hudLayout/. Without --write nothing changes and a difference exits 1. With no phone repository
 * next to this one there is nothing to check, which is said and is not a failure. Work item 2026-12-04_four-new-themes-level-9-and-more.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SOURCE = path.join(here, '..', 'apps', 'game-client', 'src', 'features', 'hudLayout', 'themePalettes.json');
const DEFAULT_MOBILE = path.join(here, '..', '..', 'shatteredarchive-mobile', 'dsl-client');
export const TARGET = path.join('features', 'theme', 'theme-palettes.json');
export const ROLES_SOURCE = path.join(here, '..', 'apps', 'game-client', 'src', 'features', 'hudLayout', 'themeMobileRoles.json');
export const ROLES_TARGET = path.join('features', 'theme', 'theme-mobile-roles.json');
/** Every file the phone keeps a copy of. */
export const PAIRS = [
  { source: SOURCE, target: TARGET },
  { source: ROLES_SOURCE, target: ROLES_TARGET },
];

/** What the phone's copy must hold: the source with LF line endings. */
export function copyOf(source) {
  return source.replace(/\r\n/g, '\n');
}

/** True when the phone's copy is missing or differs (with `write`, it is written and the answer is still true). */
export function compare(sourceFile, mobileDir, write = false, targetFile = TARGET) {
  const wanted = copyOf(fs.readFileSync(sourceFile, 'utf8'));
  const target = path.join(mobileDir, targetFile);
  const have = fs.existsSync(target) ? copyOf(fs.readFileSync(target, 'utf8')) : null;
  if (have === wanted) return false;
  if (write) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, wanted, 'utf8');
  }
  return true;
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
    console.log(`check-theme-palette-parity: no phone app at ${mobile || '(no folder)'}: nothing to check`);
    return 0;
  }
  const differing = PAIRS.filter(({ source, target }) => compare(source, mobile, write, target));
  if (differing.length === 0) console.log("check-theme-palette-parity: OK (the phone's palettes and colour roles are the shared ones)");
  else if (write) console.log(`check-theme-palette-parity: wrote ${differing.map((p) => p.target.split(path.sep).join('/')).join(', ')}`);
  else console.error(`check-theme-palette-parity: the phone's copy of ${differing.map((p) => p.target.split(path.sep).join('/')).join(', ')} differs or is missing. Run with --write.`);
  return differing.length === 0 || write ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`check-theme-palette-parity: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
