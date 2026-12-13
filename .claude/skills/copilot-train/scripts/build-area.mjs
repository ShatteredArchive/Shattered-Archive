/* global URL, console, process */
// Build (or preview) a training area through the MUD Builder.
//   node build-area.mjs --recipe academy --builder <builder.local.json> [--write] [--copyover]
// Without --write nothing is saved: the recipe is checked, the builder previews it and says what would change.
// --copyover asks the game for a copyover (needed once for a brand-new area file; players stay connected).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyRecipe, createClient, loadBuilderConfig } from './lib/builder.mjs';

const args = process.argv.slice(2);
const argument = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const flagged = (name) => args.includes(`--${name}`);

const name = argument('recipe');
const builderFile = argument('builder');
if (!name || !builderFile) {
  console.error('usage: build-area.mjs --recipe <name> --builder <builder.local.json> [--write] [--copyover]');
  process.exit(2);
}
if (!/^[a-z0-9-]+$/.test(name)) throw new Error('recipe names are letters, digits and dashes');

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const { recipe } = await import(pathToFileURL(path.resolve(here, '..', 'course', 'areas', `${name}.mjs`)).href);
const client = createClient(loadBuilderConfig(builderFile));

const me = await client.me();
console.log(`builder tier of this key: ${me.localTier} (writes need builder or above)`);
const report = await applyRecipe(client, recipe, { write: flagged('write') });
console.log(JSON.stringify(report, null, 2));
if (flagged('write') && flagged('copyover') && report.needsCopyover) {
  console.log('asking the game for a copyover:', JSON.stringify(await client.reload('copyover')));
} else if (flagged('write')) {
  for (const file of report.hotReload) console.log(`hot reload ${file}:`, JSON.stringify(await client.reload('hot', file)));
}
if (report.needsCopyover && !flagged('copyover')) console.log('the new area file is saved but the running game loads it only at the next copyover (rerun with --copyover when the owner agrees)');
