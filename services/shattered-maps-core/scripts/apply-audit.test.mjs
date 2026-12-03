// apply-audit: the audit onto the map, with the local history files and the report (needs the built package; skipped without it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { run } from './apply-audit.mjs';

const built = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apply-audit-'));
const file = (name) => path.join(dir, name);
const write = (name, value) => fs.writeFileSync(file(name), typeof value === 'string' ? value : JSON.stringify(value));
const mapOf = (areaId) => ({
  version: 1,
  continents: [{ id: 'c', name: 'C', areas: [{ id: areaId, name: 'A', placement: null, subzones: [{ id: 's', name: 'Main', kind: 'consistent', rooms: [{ id: 'hall', title: 'Hall', exits: {}, sources: [], description: 'A hall.' }, { id: 'yard', title: 'Yard', exits: {}, sources: [], description: 'A yard.' }] }] }] }],
  links: [],
});
const seen = (text, last) => ({ title: 'Hall', exits: ['N'], day: last, descriptions: [{ text, first: last, last }] });
write('map.json', mapOf('a'));
write('audit.json', { version: 1, audit: { sure: 2, renamed: 0, rooms: { hall: seen('A hall, swept.', '2026-05-01'), yard: { ...seen('A yard with Zebediah.', '2026-05-01'), title: 'Yard', exits: [] } } } });
write('matrix.json', [{ male: 'Nobodyatall' }]);
write('names.txt', 'Zebediah\n');
const args = (extra = []) => ['--in', file('map.json'), '--audit', file('audit.json'), '--out', file('out.json'), '--history', file('history'), '--report', file('report.json'), '--matrix', file('matrix.json'), '--names', file('names.txt'), ...extra];

test('apply-audit changes the map, writes the older texts per area and the report, and withholds a named text', { skip: !built }, async () => {
  const lines = [];
  await run(['--', ...args()], (l) => lines.push(l));
  assert.match(lines[0], /rooms audited 2: 0 titles, 1 descriptions and 1 exits changed; 1 withheld for a name; 0 held; 0 audited rooms not on this map; history for 1 areas/);
  const out = JSON.parse(fs.readFileSync(file('out.json'), 'utf8'));
  assert.equal(out.continents[0].areas[0].subzones[0].rooms[1].description, 'A yard.');
  const history = JSON.parse(gunzipSync(fs.readFileSync(path.join(file('history'), 'a.json.gz'))));
  assert.deepEqual(history.hall.map((d) => d.text), ['A hall.', 'A hall, swept.']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file('report.json'), 'utf8')).withheld, ['yard']);
});

test('apply-audit refuses missing or unknown flags, a web root and an area id that is no file name', { skip: !built }, async () => {
  await assert.rejects(run(['--in', 'x']), /--audit is required/);
  await assert.rejects(run(['--bogus']), /unknown argument/);
  await assert.rejects(run(['--in']), /--in needs a value/);
  await assert.rejects(run(args(['--history', 'C:/x/wwwroot/h'])), /wwwroot/);
  write('map.json', mapOf('a.b'));
  await assert.rejects(run(args()), /cannot be a file name/);
});

test('apply-audit keeps the text of the rooms in the hold file', { skip: !built }, async () => {
  write('map.json', mapOf('a'));
  write('hold.txt', '# night text\nhall  # the day one stays\n\n');
  const lines = [];
  await run(args(['--hold', file('hold.txt')]), (l) => lines.push(l));
  assert.match(lines[0], /0 descriptions and 1 exits changed; 1 withheld for a name; 1 held;/);
  assert.equal(JSON.parse(fs.readFileSync(file('out.json'), 'utf8')).continents[0].areas[0].subzones[0].rooms[0].description, 'A hall.');
});
