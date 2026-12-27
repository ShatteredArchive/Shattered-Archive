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

test('add-area reads an audited folder directly, stops at a title and puts a sector in a maze subzone', { skip: !built }, async () => {
  const sectored = { ...room('g', 'Tower Gate', { D: 'd', E: 'e' }), sector: 'air' };
  const barracks = room('b', 'Barracks', { W: 'w' });
  fs.writeFileSync(
    file('walked-stop.json'),
    JSON.stringify(
      mapOf([areaOf('w2', [room('h', 'Hall', { N: 'x' }), sectored, barracks])], [link('u', 'h', 'U', 'g'), link('d', 'g', 'D', 'h'), link('e', 'g', 'E', 'b'), link('w', 'b', 'W', 'g')]),
    ),
  );
  const args = ['--walked', file('walked-stop.json'), '--title', 'Tower Gate', '--area-id', 'tower', '--area-name', 'The Tower', '--out', file('out-stop.json')];
  const lines = [];
  await addArea(['--published', audited, ...args, '--stop-at', 'Barracks', '--sector-subzone', 'air=The Gale=maze'], (l) => lines.push(l));
  assert.match(lines[0], /area tower on continent c: 1 rooms/);
  assert.ok(lines.includes('  subzone tower-the-gale "The Gale" (maze): 1 rooms'));
  assert.ok(lines.includes('  stopped at "Barracks": 1 walked record not added'));
  assert.ok(lines.includes('entered from hall U -> tower-r1'));
  const area = JSON.parse(fs.readFileSync(file('out-stop.json'), 'utf8')).continents[0].areas.at(-1);
  assert.deepEqual(area.subzones.map((z) => [z.id, z.kind]), [['tower-the-gale', 'maze']]);

  await assert.rejects(addArea(['--published', audited, '--in', file('doors.json'), ...args]), /give exactly one of --in and --published/);
  await assert.rejects(addArea(args), /give exactly one of --in and --published/);
  await assert.rejects(addArea(['--published', audited, ...args, '--sector-subzone', 'air=The Gale=swamp']), /"swamp" is not a subzone kind/);
  const other = file('candidate-folder');
  fs.mkdirSync(other);
  fs.writeFileSync(path.join(other, 'manifest.json'), JSON.stringify({ status: 'candidate', areas: [] }));
  await assert.rejects(addArea(['--published', other, ...args]), /not an audited layer/);
  await assert.rejects(addArea(['--published', audited, ...args.slice(0, -2), '--out', 'C:/x/wwwroot/m.json']), /wwwroot/);
});

test('add-area puts an area no walk joins beside a published room and keeps look-alike rooms apart with --exact', { skip: !built }, async () => {
  const same = 'A long dim corridor.';
  const a = { ...room('a', 'Dim Corridor', { N: 'n1' }, same), sector: 'inside' };
  const b = { ...room('b', 'Dim Corridor', { S: 's1' }, same), sector: 'inside' };
  fs.writeFileSync(file('walked-alone.json'), JSON.stringify({ v: 1, map: mapOf([areaOf('w3', [a, b])], [link('n1', 'a', 'N', 'b'), link('s1', 'b', 'S', 'a')]) }));
  const args = ['--published', audited, '--walked', file('walked-alone.json'), '--title', 'Dim Corridor', '--area-id', 'dim', '--area-name', 'The Dim Corridor', '--out', file('out-alone.json')];

  await assert.rejects(addArea(args), /no walk connects the area to a room of the map/);
  await assert.rejects(addArea([...args, '--beside', 'nowhere']), /is not on the map/);

  const lines = [];
  await addArea([...args, '--beside', 'hall', '--exact'], (l) => lines.push(l));
  assert.match(lines[0], /area dim on continent c: 2 rooms/);
  assert.ok(lines.some((l) => /dim-r1 {2}Dim Corridor {2}\(1 record\)/.test(l)));
  const area = JSON.parse(fs.readFileSync(file('out-alone.json'), 'utf8')).continents[0].areas.at(-1);
  assert.equal(area.id, 'dim');
  assert.ok(area.placement);

  const merged = [];
  await addArea([...args, '--beside', 'hall'], (l) => merged.push(l));
  assert.match(merged[0], /area dim on continent c: 1 rooms/);
});

test('add-area names one walked room as a published one (--same-room) and renews it (--renew)', { skip: !built }, async () => {
  const hallRoom = room('h', 'Rebuilt Hall', { E: 'e1' }, 'A hall rebuilt in black glass.');
  const annex = room('x', 'The Annex', { W: 'e2' }, 'An annex.');
  fs.writeFileSync(file('walked-renew.json'), JSON.stringify({ v: 1, map: mapOf([areaOf('w4', [hallRoom, annex])], [link('e1', 'h', 'E', 'x'), link('e2', 'x', 'W', 'h')]) }));
  const args = ['--published', audited, '--walked', file('walked-renew.json'), '--title', 'The Annex', '--area-id', 'annex', '--area-name', 'The Annex', '--out', file('out-renew.json')];
  const lines = [];
  await addArea([...args, '--same-room', 'h=hall', '--renew', 'hall'], (l) => lines.push(l));
  assert.ok(lines.includes('renewed hall: "Hall" is now "Rebuilt Hall"'));
  assert.ok(lines.includes('entered from hall E -> annex-r1'));
  const out = JSON.parse(fs.readFileSync(file('out-renew.json'), 'utf8'));
  assert.equal(out.continents[0].areas[0].subzones[0].rooms.find((r) => r.id === 'hall').title, 'Rebuilt Hall');
  await assert.rejects(addArea([...args, '--same-room', 'nonsense']), /--same-room needs/);
  await assert.rejects(addArea([...args, '--same-room', 'h=hall', '--renew', 'yard']), /room yard is to be renewed but no walked room is named/);
});

test('add-area --separate adds a walked room whose text is a published room under another title', { skip: !built }, async () => {
  const text = 'A hall of old stone with a very long opening sentence that names it well enough to be taken for the published one.';
  const walkedHall = room('h', 'New Hall Name', { N: 'unwalked' }, text);
  const annex = room('x', 'Annex East', { W: 'e2', E: 'e3' }, 'An annex.');
  const walkedYard = room('y', 'Yard');
  const publishedHall = { ...room('hall', 'Hall', { N: 'azl1' }, text) };
  const folder = file('audited-separate');
  fs.mkdirSync(folder);
  const withText = mapOf([areaOf('keep', [publishedHall, room('yard', 'Yard')])], [link('azl1', 'hall', 'N', 'yard')]);
  fs.writeFileSync(path.join(folder, 'keep.json.gz'), gzipSync(JSON.stringify(withText)));
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify({ status: 'audited', areas: [{ id: 'keep', file: 'keep.json.gz' }] }));
  fs.writeFileSync(file('walked-separate.json'), JSON.stringify({ v: 1, map: mapOf([areaOf('w5', [walkedHall, annex, walkedYard])], [link('e2', 'x', 'W', 'h'), link('e3', 'x', 'E', 'y')]) }));
  const args = ['--published', folder, '--walked', file('walked-separate.json'), '--title', 'Annex East', '--area-id', 'annex', '--area-name', 'The Annex', '--out', file('out-separate.json')];

  const plain = [];
  await addArea(args, (l) => plain.push(l));
  assert.match(plain[0], /area annex on continent c: 1 rooms/);
  assert.ok(!plain.some((l) => /New Hall Name/.test(l)));

  const lines = [];
  await addArea([...args, '--separate', 'New Hall Name'], (l) => lines.push(l));
  assert.match(lines[0], /area annex on continent c: 2 rooms/);
  assert.ok(lines.some((l) => /New Hall Name {2}\(1 record\)/.test(l)));
  assert.ok(!lines.some((l) => l.startsWith('entered from')));
  assert.ok(lines.includes('exit no walk followed, taken from the published twin hall: annex-r2 N -> yard (candidate)'));
  await assert.rejects(addArea([...args, '--separate']), /--separate needs a value/);
});
