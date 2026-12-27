// The command that renames published rooms and keeps the old titles (needs the built package; skipped without it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { run as retitleRooms } from './retitle-rooms.mjs';

const built = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retitle-rooms-'));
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
          id: 'keep',
          name: 'keep',
          placement: { x: 0, y: 0, w: 4, h: 4 },
          subzones: [{ id: 'ks', name: 'Main', kind: 'consistent', rooms: [room('gate', 'Tower Gateway')] }],
        },
      ],
    },
  ],
  links: [],
};
fs.writeFileSync(file('map.json'), JSON.stringify(map));
fs.writeFileSync(file('renames.json'), JSON.stringify([{ id: 'gate', title: 'Eclipse Tower Gateway' }]));
const base = ['--in', file('map.json'), '--renames', file('renames.json'), '--out', file('out.json')];

test(
  'retitle-rooms writes the map with the new title and the old one kept, and prints each room',
  { skip: !built },
  async () => {
    const lines = [];
    await retitleRooms(base, (l) => lines.push(l));
    assert.equal(lines[0], '1 room(s) renamed');
    assert.equal(lines[1], '  gate  "Tower Gateway" -> "Eclipse Tower Gateway"  (older titles kept: 1)');
    const out = JSON.parse(fs.readFileSync(file('out.json'), 'utf8'));
    const gate = out.continents[0].areas[0].subzones[0].rooms[0];
    assert.deepEqual([gate.title, gate.altTitles], ['Eclipse Tower Gateway', ['Tower Gateway']]);
    assert.equal(out.generatedAt, '2026-01-02');
  },
);

test(
  'retitle-rooms writes nothing when an entry is wrong, and refuses a web root, a missing flag or an unknown one',
  { skip: !built },
  async () => {
    fs.writeFileSync(file('bad.json'), JSON.stringify([{ id: 'nope', title: 'X' }]));
    const never = file('never.json');
    await assert.rejects(
      retitleRooms(['--in', file('map.json'), '--renames', file('bad.json'), '--out', never]),
      /not on the map/,
    );
    assert.equal(fs.existsSync(never), false);
    fs.writeFileSync(file('object.json'), '{}');
    await assert.rejects(
      retitleRooms(['--in', file('map.json'), '--renames', file('object.json'), '--out', never]),
      /must be a JSON array/,
    );
    await assert.rejects(retitleRooms([...base.slice(0, 4), '--out', 'C:/x/wwwroot/m.json']), /wwwroot/);
    await assert.rejects(
      retitleRooms(['--renames', file('renames.json'), '--out', never]),
      /exactly one of --in and --published/,
    );
    await assert.rejects(retitleRooms(base.slice(0, 4)), /--out is required/);
    await assert.rejects(retitleRooms(['--bogus']), /unknown argument/);
  },
);
