// The two commands that prepare the local audited map: apply-doors and add-area (needs the built package; skipped without it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { run as addArea } from './add-area.mjs';
import { run as applyDoors } from './apply-doors.mjs';

const built = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'add-area-'));
const file = (name) => path.join(dir, name);
const room = (id, title, exits = {}, description) => ({ id, title, exits, sources: [{ kind: 'walked' }], ...(description ? { description } : {}) });
const link = (id, from, dir_, to) => ({ id, from, dir: dir_, to, state: 'confirmed', confidence: 1, offPage: false, traversals: 1, reverse: false });
const areaOf = (id, rooms) => ({ id, name: id, placement: { x: 0, y: 0, w: 4, h: 4 }, subzones: [{ id: `${id}-s`, name: 'Main', kind: 'consistent', rooms }] });
const mapOf = (areas, links) => ({ version: 1, generatedAt: '2026-01-02', continents: [{ id: 'c', name: 'C', areas }], links });

const audited = file('audited');
fs.mkdirSync(audited);
const slice = mapOf([areaOf('keep', [room('hall', 'Hall', { N: 'azl1' }), room('yard', 'Yard')])], [link('azl1', 'hall', 'N', 'yard')]);
fs.writeFileSync(path.join(audited, 'keep.json.gz'), gzipSync(JSON.stringify(slice)));
fs.writeFileSync(path.join(audited, 'manifest.json'), JSON.stringify({ status: 'audited', areas: [{ id: 'keep', file: 'keep.json.gz' }] }));
const db = new DatabaseSync(file('map.dbm'));
db.exec('CREATE TABLE ExitTbl (ExitId INTEGER PRIMARY KEY, ExitKindID INTEGER); INSERT INTO ExitTbl VALUES (1, 2), (9, 1), (3, 0)');
db.close();
const walked = mapOf(
  [areaOf('w', [room('h', 'Hall', { N: 'x' }, ''), room('g', 'Tower Gate', { D: 'y' }), room('o', 'Renamed', { U: 'z' })])],
  [link('z', 'o', 'U', 'g'), link('y', 'g', 'D', 'o')],
);
fs.writeFileSync(file('walked.json'), JSON.stringify({ v: 1, map: walked }));

test('apply-doors writes the whole map with the database’s doors, and refuses a web root or a missing flag', { skip: !built }, async () => {
  const lines = [];
  await applyDoors(['--published', audited, '--db', file('map.dbm'), '--out', file('doors.json')], (l) => lines.push(l));
  assert.match(lines[0], /doors 0, locked 1, database door exits with no link on the map 1/);
  assert.equal(JSON.parse(fs.readFileSync(file('doors.json'), 'utf8')).links[0].door, 'locked');
  assert.equal(JSON.parse(fs.readFileSync(file('doors.json'), 'utf8')).generatedAt, '2026-01-02'); // the day the slices carry is kept
  await assert.rejects(applyDoors(['--published', audited, '--db', file('map.dbm')]), /--out is required/);
  await assert.rejects(applyDoors(['--published', audited, '--db', file('map.dbm'), '--out', 'C:/x/wwwroot/m.json']), /wwwroot/);
  await assert.rejects(applyDoors(['--bogus']), /unknown argument/);
  fs.writeFileSync(file('candidates-manifest.json'), '{}');
  const other = file('other');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'manifest.json'), JSON.stringify({ status: 'candidate', areas: [] }));
  await assert.rejects(applyDoors(['--published', other, '--db', file('map.dbm'), '--out', file('n.json')]), /not an audited layer/);
});

test('add-area writes the map with the new area and prints its rooms, taking renamed rooms by name', { skip: !built }, async () => {
  const lines = [];
  const args = ['--in', file('doors.json'), '--walked', file('walked.json'), '--title', 'Tower Gate', '--area-id', 'tower', '--area-name', 'The Tower', '--out', file('out.json')];
  await addArea([...args, '--is', 'Renamed=yard'], (l) => lines.push(l));
  assert.match(lines[0], /area tower on continent c: 1 rooms/);
  assert.ok(lines.some((l) => /tower-r1 {2}Tower Gate {2}\(1 record\)/.test(l)));
  assert.ok(lines.includes('entered from yard U -> tower-r1'));
  const out = JSON.parse(fs.readFileSync(file('out.json'), 'utf8'));
  assert.equal(out.continents[0].areas.at(-1).id, 'tower');
  await assert.rejects(addArea([...args, '--is', 'nonsense']), /--is needs/);
  await assert.rejects(addArea(args.slice(0, -2)), /--out is required/);
  await assert.rejects(addArea([...args.slice(0, -4), '--area-name', 'T', '--out', file('x.json'), '--area-id', 'keep']), /already has an area/);
  await assert.rejects(addArea(['--in']), /--in needs a value/);
});
