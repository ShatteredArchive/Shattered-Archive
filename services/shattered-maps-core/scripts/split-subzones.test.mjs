// The command that gives parts of an area subzones of their own (needs the built package; skipped without it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { run as split } from './split-subzones.mjs';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');
const built = fs.existsSync(dist);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'split-subzones-'));
const file = (name) => path.join(dir, name);
const room = (id, title) => ({ id, title, exits: {}, sources: [{ kind: 'walked' }] });
const map = {
  version: 1,
  generatedAt: '2026-01-02',
  continents: [
    {
      id: 'c',
      name: 'C',
      areas: [
        {
          id: 'hill',
          name: 'The Hill',
          placement: { x: 0, y: 0, w: 4, h: 4 },
          subzones: [{ id: 'hill-s', name: 'Main', kind: 'consistent', rooms: [room('path', 'A Path'), room('floor', 'A Factory Floor')] }],
        },
      ],
    },
  ],
  links: [],
};
const entry = { areaId: 'hill', id: 'hill-works', name: 'The Works', roomIds: ['floor'] };
fs.writeFileSync(file('map.json'), JSON.stringify(map));
fs.writeFileSync(file('splits.json'), JSON.stringify([entry]));
const base = ['--in', file('map.json'), '--splits', file('splits.json'), '--out', file('out.json')];
const named = (out) => out.continents[0].areas[0].subzones.map((s) => [s.name, s.rooms.map((r) => r.id)]);

test('split-subzones writes the map with the new subzone and says what moved', { skip: !built }, async () => {
  const lines = [];
  await split(base, (l) => lines.push(l));
  assert.deepEqual(lines, ['hill: "The Works" (hill-works) has 1 room(s), 1 moved now, new']);
  assert.deepEqual(named(JSON.parse(fs.readFileSync(file('out.json'), 'utf8'))), [
    ['Main', ['path']],
    ['The Works', ['floor']],
  ]);
  fs.writeFileSync(file('wrapped.json'), JSON.stringify({ v: 1, map: JSON.parse(fs.readFileSync(file('out.json'), 'utf8')) }));
  lines.length = 0;
  await split(['--in', file('wrapped.json'), ...base.slice(2)], (l) => lines.push(l));
  assert.deepEqual(lines, ['hill: "The Works" (hill-works) has 1 room(s), 0 moved now']);
});

test('split-subzones reads a published folder, and lists the rooms of an area without writing', { skip: !built }, async () => {
  const core = await import(pathToFileURL(dist).href);
  const published = core.publishAudited(map, { publishedAt: '2026-01-03' });
  const folder = file('published');
  fs.mkdirSync(folder);
  for (const area of published.areas) fs.writeFileSync(path.join(folder, area.fileName), gzipSync(JSON.stringify(area.map)));
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(published.manifest));

  await split(['--published', folder, '--splits', file('splits.json'), '--out', file('from-folder.json')], () => undefined);
  assert.deepEqual(named(JSON.parse(fs.readFileSync(file('from-folder.json'), 'utf8')))[1], ['The Works', ['floor']]);

  const lines = [];
  const before = fs.readdirSync(dir).length;
  await split(['--published', folder, '--list', 'hill'], (l) => lines.push(l));
  assert.deepEqual(lines, ['Main\tpath\tA Path', 'Main\tfloor\tA Factory Floor']);
  assert.equal(fs.readdirSync(dir).length, before);
  await assert.rejects(split(['--published', folder, '--list', 'nowhere']), /the area "nowhere" is not on the map/);
});

test('split-subzones writes nothing when an entry is wrong, and refuses a web root or bad arguments', { skip: !built }, async () => {
  const never = file('never.json');
  fs.writeFileSync(file('bad.json'), JSON.stringify([{ ...entry, roomIds: ['ghost'] }]));
  await assert.rejects(split(['--in', file('map.json'), '--splits', file('bad.json'), '--out', never]), /the room "ghost" is not in the area/);
  fs.writeFileSync(file('object.json'), '{}');
  await assert.rejects(split(['--in', file('map.json'), '--splits', file('object.json'), '--out', never]), /must be a JSON array/);
  assert.equal(fs.existsSync(never), false);
  await assert.rejects(split([...base.slice(0, 4), '--out', 'C:/x/wwwroot/m.json']), /wwwroot/);
  await assert.rejects(split(base.slice(0, 4)), /--out is required/);
  await assert.rejects(split(base.slice(2)), /give one of --in/);
  await assert.rejects(split([...base, '--published', dir]), /give one of --in/);
  await assert.rejects(split([...base, '--list', 'hill']), /--list writes nothing/);
  await assert.rejects(split(['--bogus']), /unknown argument/);
  await assert.rejects(split(['--in']), /--in needs a value/);
});
