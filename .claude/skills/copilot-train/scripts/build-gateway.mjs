/* global console, process */
// Give Fire Field's Emberwatch Tower its one-way way up to the mirror through the MUD Builder (see lib/gateway.mjs).
//   node build-gateway.mjs --builder <key file> [--table <arkane-vnums.json>] [--write]
// Without --write the patch is previewed and nothing is saved. An existing area file is hot-reloaded: no copyover.
import fs from 'node:fs';
import { createClient, loadBuilderConfig } from './lib/builder.mjs';
import { addGateway, TOWER_NAME } from './lib/gateway.mjs';
import { TASKMASTER_ROOM } from '../course/areas/arkane-mirror.mjs';

const args = process.argv.slice(2);
const argument = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const builderFile = argument('builder');
if (!builderFile) { console.error('usage: build-gateway.mjs --builder <key file> [--table <arkane-vnums.json>] [--write]'); process.exit(2); }
const table = JSON.parse(fs.readFileSync(argument('table', 'C:/Projects/DSL/GameLogs/ShatteredArchive/Docker/copilot-server/training/mirror/arkane-vnums.json'), 'utf8')).table;

const client = createClient({ ...loadBuilderConfig(builderFile), gapMs: 250 });
const current = await client.getArea('firefield.are');
const tower = current.area.sections.find((s) => s.kind === 'rooms').rooms.find((r) => r.name.replace(/\{./g, '').trim() === TOWER_NAME);
if (!tower) throw new Error(`firefield.are has no room called ${TOWER_NAME}`);
const { sections, changed } = addGateway(current.area.sections, { towerVnum: tower.vnum, ceremonyVnum: table[TASKMASTER_ROOM] });
if (!changed) { console.log('the gateway is already in place'); process.exit(0); }
const area = { sections };
const preview = await client.preview('firefield.are', area);
console.log('preview ok; warnings:', JSON.stringify(preview.refs?.warnings ?? []));
if (!args.includes('--write')) { console.log('dry run: nothing was saved'); process.exit(0); }
const saved = await client.save('firefield.are', area, current.baseHash);
console.log('saved', saved.hash ? 'hash ' + saved.hash.slice(0, 8) : '');
console.log('hot reload:', JSON.stringify(await client.reload('hot', 'firefield.are')));
