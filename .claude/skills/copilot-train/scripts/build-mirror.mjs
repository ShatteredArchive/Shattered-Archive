/* global console, process, URL */
// Build (or preview) the Arkane mirror and The Lesser Impact through the MUD Builder.
//   node build-mirror.mjs --builder <builder.local.json> [--audited <folder>] [--capture <rooms.json>] [--table-out <file>] [--write] [--copyover]
// Without --write NOTHING is sent: the plan, every file and every check run locally (the Builder is asked only for the ranges it
// already holds, a read), and a report is printed. --write creates and saves the 88 area files and lesserimpact.are, each
// hash-conditional; the running game sees new files only at a copyover, which --copyover asks for ONCE, after everything is
// saved. A copyover ends the Simulacrum's open connections: the owner announces it first. The room table (DSL id -> Simulacrum
// number) is written to --table-out in the trainer's folder only; it is never printed in full and never put in an area file.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyRecipe, createClient, loadBuilderConfig } from './lib/builder.mjs';
import { checkMirror, exportMirror, loadContinent, planMirror, roundTrip } from './lib/mirror.mjs';
import { CONTINENT, makeMirrorRecipes, ROAD_ROOM } from '../course/areas/arkane-mirror.mjs';
import { FILE as LESSER_FILE, makeLesserImpact, readCapture } from '../course/areas/lesserimpact.mjs';

const args = process.argv.slice(2);
const argument = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flagged = (name) => args.includes(`--${name}`);

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..', '..');
const AUDITED = argument('audited', 'C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/copilot-server/world-map/audited');
const CAPTURE = argument('capture', 'C:/Projects/DSL/Server/Data/rooms.json');
const own = (file) => file.startsWith('arkane_') || file === LESSER_FILE;

/** Everything built and checked, nothing sent. `taken` lists the ranges other area files hold. */
export async function prepare({ taken, audited = AUDITED, capture = CAPTURE }) {
  const core = await import(pathToFileURL(path.join(REPO, 'services', 'shattered-maps-core', 'dist', 'index.js')).href);
  const merc = await import(pathToFileURL(path.join(REPO, 'services', 'merc-area', 'dist', 'index.js')).href);
  const map = loadContinent(audited, CONTINENT);
  const plan = planMirror(map, { taken });
  const files = exportMirror(core, map, plan);
  const problems = checkMirror(plan, files, { taken });
  const { recipes, quest } = makeMirrorRecipes(plan, files);
  const lesser = makeLesserImpact(readCapture(capture), plan.table[ROAD_ROOM]);
  const all = [...recipes, lesser];
  const warnings = [];
  for (const recipe of all) {
    const trip = roundTrip(merc, recipe);
    problems.push(...trip.problems);
    warnings.push(...trip.warnings);
  }
  return { plan, files, recipes: all, quest, problems, warnings };
}

async function main() {
  const builderFile = argument('builder');
  if (!builderFile) { console.error('usage: build-mirror.mjs --builder <builder.local.json> [--write] [--copyover] [--table-out <file>]'); process.exit(2); }
  const client = createClient({ ...loadBuilderConfig(builderFile), gapMs: 250 });
  const me = await client.me();
  console.log(`builder tier of this key: ${me.localTier} (writes need builder or above)`);
  if (flagged('copyover-only')) {
    // The step after a --write whose copyover waited for the owner's announcement.
    console.log('asking the game for a copyover:', JSON.stringify(await client.reload('copyover')));
    return;
  }
  const held = (await client.listAreas()).filter((a) => !own(a.file)).map((a) => ({ file: a.file, min: a.minVnum, max: a.maxVnum }));
  const built = await prepare({ taken: held });
  if (built.problems.length) { console.error(JSON.stringify({ problems: built.problems.slice(0, 40), count: built.problems.length }, null, 2)); process.exit(1); }

  const existing = new Set((await client.listAreas()).map((a) => a.file));
  const summary = {
    write: flagged('write'),
    areas: built.plan.areas.length, rooms: built.files.reduce((n, f) => n + f.report.rooms, 0), exits: built.files.reduce((n, f) => n + f.report.exits, 0),
    externalExits: built.files.reduce((n, f) => n + f.report.externalExits, 0), range: `${built.plan.first}-${built.plan.last}`,
    lesserImpact: `${built.recipes.at(-1).min}-${built.recipes.at(-1).max}`, quest: built.quest,
    filesNew: built.recipes.filter((r) => !existing.has(r.file)).length, filesExisting: built.recipes.filter((r) => existing.has(r.file)).length,
    refWarnings: built.warnings.length,
  };
  console.log(JSON.stringify(summary, null, 2));
  const tableOut = argument('table-out');
  if (tableOut) {
    fs.mkdirSync(path.dirname(tableOut), { recursive: true });
    fs.writeFileSync(tableOut, JSON.stringify({ continent: CONTINENT, made: new Date().toISOString().slice(0, 10), table: built.plan.table }, null, 1));
    console.log(`room table written to ${tableOut} (trainer's folder only, ${Object.keys(built.plan.table).length} rooms)`);
  }
  if (!flagged('write')) { console.log('dry run: nothing was sent'); return; }

  let needsCopyover = false;
  for (const recipe of built.recipes) {
    const report = await applyRecipe(client, recipe, { write: true });
    needsCopyover ||= report.needsCopyover;
    for (const file of report.hotReload) await client.reload('hot', file);
    console.log(`${recipe.file}: ${report.steps.map((s) => s.step).join(', ')}`);
  }
  if (flagged('copyover') && needsCopyover) console.log('asking the game for a copyover:', JSON.stringify(await client.reload('copyover')));
  else if (needsCopyover) console.log('the new area files are saved but the running game loads them only at the next copyover (rerun the last step with --copyover when the owner has announced it)');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
