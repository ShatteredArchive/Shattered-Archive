// The command that adds reviewed typed exits to a whole-map file (needs the built package; skipped without it).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { run as addTypedLinks } from './add-typed-links.mjs';

const built = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'add-typed-links-'));
const file = (name) => path.join(dir, name);
const room = (id, title) => ({ id, title, exits: {}, sources: [{ kind: 'walked' }] });
const areaOf = (id, rooms) => ({
  id,
  name: id,
  placement: { x: 0, y: 0, w: 4, h: 4 },
  subzones: [{ id: `${id}-s`, name: 'Main', kind: 'consistent', rooms }],
});
const map = {
  version: 1,
  generatedAt: '2026-01-02',
  continents: [
    {
      id: 'c',
      name: 'C',
      areas: [areaOf('foot', [room('path', 'The Path')]), areaOf('inside', [room('in', 'Within')])],
    },
  ],
  links: [],
};
const entry = { from: 'path', command: 'enter crack', to: 'in', count: 7, days: 5, firstDay: '2026-08-04' };
fs.writeFileSync(file('map.json'), JSON.stringify(map));
fs.writeFileSync(file('links.json'), JSON.stringify([entry]));
const base = ['--in', file('map.json'), '--links', file('links.json'), '--prefix', 'tp', '--out', file('out.json')];

test(
  'add-typed-links writes the map with the link and prints each one, reading a map wrapped as a layer too',
  { skip: !built },
  async () => {
    const lines = [];
    await addTypedLinks(base, (l) => lines.push(l));
    assert.equal(lines[0], '1 typed link(s) added');
    assert.equal(lines[1], '  tp-t1  path --[enter crack]--> in  (7 sightings, to another area)');
    const out = JSON.parse(fs.readFileSync(file('out.json'), 'utf8'));
    assert.deepEqual(
      out.typedLinks.map((t) => [t.id, t.from, t.command, t.to]),
      [['tp-t1', 'path', 'enter crack', 'in']],
    );
    assert.equal(out.generatedAt, '2026-01-02');
    fs.writeFileSync(file('wrapped.json'), JSON.stringify({ v: 1, map }));
    await addTypedLinks(['--in', file('wrapped.json'), ...base.slice(2)], () => undefined);
    assert.equal(JSON.parse(fs.readFileSync(file('out.json'), 'utf8')).typedLinks.length, 1);
  },
);

test(
  'add-typed-links writes nothing when an entry is wrong, and refuses a web root, a missing flag or an unknown one',
  { skip: !built },
  async () => {
    fs.writeFileSync(file('bad.json'), JSON.stringify([{ ...entry, count: 1 }]));
    const bad = file('never.json');
    await assert.rejects(
      addTypedLinks(['--in', file('map.json'), '--links', file('bad.json'), '--prefix', 'tp', '--out', bad]),
      /at least 3 on 2 are needed/,
    );
    assert.equal(fs.existsSync(bad), false);
    fs.writeFileSync(file('object.json'), '{}');
    await assert.rejects(
      addTypedLinks(['--in', file('map.json'), '--links', file('object.json'), '--prefix', 'tp', '--out', bad]),
      /must be a JSON array/,
    );
    await assert.rejects(addTypedLinks([...base.slice(0, 6), '--out', 'C:/x/wwwroot/m.json']), /wwwroot/);
    await assert.rejects(addTypedLinks(base.slice(0, 6)), /--out is required/);
    await assert.rejects(addTypedLinks(['--bogus']), /unknown argument/);
    await assert.rejects(addTypedLinks([...base.slice(0, 7)]), /needs a value|--out is required/);
  },
);
