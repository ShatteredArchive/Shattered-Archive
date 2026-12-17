/* global console, process */
// Put food, drink and coins into Fire Field through the MUD Builder (see lib/provisions.mjs).
//   node build-provisions.mjs --builder <key file> [--write]
// Without --write the patch is previewed and nothing is saved. The merchant already standing in the camp keeps their old stock until the
// game is restarted or copied over, so a copyover is asked for after the save.
import { createClient, loadBuilderConfig } from './lib/builder.mjs';
import { addProvisions } from './lib/provisions.mjs';

const args = process.argv.slice(2);
const at = args.indexOf('--builder');
const builderFile = at >= 0 ? args[at + 1] : undefined;
if (!builderFile) { console.error('usage: build-provisions.mjs --builder <key file> [--write]'); process.exit(2); }

const client = createClient({ ...loadBuilderConfig(builderFile), gapMs: 250 });
const current = await client.getArea('firefield.are');
const { sections, changed } = addProvisions(current.area.sections);
if (!changed) { console.log('the provisions are already in place'); process.exit(0); }
const area = { sections };
const preview = await client.preview('firefield.are', area);
console.log('preview ok; warnings:', JSON.stringify(preview.refs?.warnings ?? []));
if (!args.includes('--write')) { console.log('dry run: nothing was saved'); process.exit(0); }
const saved = await client.save('firefield.are', area, current.baseHash);
console.log('saved', saved.hash ? 'hash ' + saved.hash.slice(0, 8) : '');
console.log('copyover:', JSON.stringify(await client.reload('copyover')));
