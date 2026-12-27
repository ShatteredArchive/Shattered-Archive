/* global process */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyOne, parseArgs, readLayout } from './apply-map-layout.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');
const built = fs.existsSync(dist);
const golden = fs.readFileSync(path.join(here, '..', 'src', 'map-layout.golden.json'), 'utf8');
const script = path.join(here, 'apply-map-layout.mjs');
const skip = !built && 'build the package first';

const room = (id, coords, extra = {}) => ({ id, title: `Room ${id}`, exits: {}, sources: [], ...(coords ? { coords } : {}), ...extra });
// the map the golden file was written for: c1 holds town (town-main: t1..t6) and forest (forest-main: f1); c2 is empty
const goldenMap = () => ({
  version: 1,
  continents: [
    {
      id: 'c1',
      name: 'One',
      areas: [
        {
          id: 'town',
          name: 'Town',
          placement: { x: 0, y: 0, w: 2, h: 1 },
          subzones: [
            {
              id: 'town-main',
              name: 'Main',
              kind: 'consistent',
              rooms: [
                room('t1', { x: 0, y: 0, z: 0 }),
                room('t2', { x: 1, y: 0, z: 0 }),
                room('t3', { x: 0, y: 1, z: 0 }),
                room('t4', { x: 1, y: 1, z: 0 }),
                room('t5', { x: 0, y: 1, z: -1 }),
                room('t6'),
              ],
            },
          ],
        },
        { id: 'forest', name: 'Forest', placement: null, subzones: [{ id: 'forest-main', name: 'Main', kind: 'consistent', rooms: [room('f1', { x: 0, y: 0, z: 0 })] }] },
      ],
    },
    { id: 'c2', name: 'Two', areas: [] },
  ],
  links: [],
});
const roomsOf = (map) => map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));

function scratch() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'map-layout-'));
}
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const args = (dir, over = {}) => {
  const all = { world: 'sandbox', in: path.join(dir, 'in.json'), layout: path.join(dir, 'a.map-layout.json'), out: path.join(dir, 'out', 'map.json'), ...over };
  return Object.entries(all).flatMap(([k, v]) => [`--${k}`, v]);
};
const prepare = (dir, layoutText = golden, map = goldenMap()) => {
  fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify(map));
  fs.writeFileSync(path.join(dir, 'a.map-layout.json'), layoutText);
};

test('parseArgs needs all four arguments, a known world and an output outside wwwroot', () => {
  const ok = ['--world', 'dsl', '--in', 'a.json', '--layout', 'f.json', '--out', 'b.json'];
  assert.deepEqual(parseArgs(ok), { world: 'dsl', in: 'a.json', layout: 'f.json', out: 'b.json' });
  assert.equal(parseArgs(['--', ...ok]).out, 'b.json');
  assert.equal(parseArgs(['--world', 'sandbox', ...ok.slice(2)]).world, 'sandbox');
  for (const needed of ['world', 'in', 'layout', 'out']) {
    const without = ok.filter((_, i) => !(ok[i] === `--${needed}` || ok[i - 1] === `--${needed}`));
    assert.throws(() => parseArgs(without), new RegExp(`--${needed} is required`));
  }
  assert.throws(() => parseArgs(['--world', 'mars', ...ok.slice(2)]), /--world must be one of dsl, sandbox \(got mars\)/);
  assert.throws(() => parseArgs([...ok.slice(0, 6), '--out', 'C:/repo/WWWRoot/data/map.json']), /may not be under a wwwroot folder/);
  assert.throws(() => parseArgs(['--nope']), /unknown argument: --nope/);
  assert.throws(() => parseArgs(['--in']), /--in needs a value/);
  assert.throws(() => parseArgs(['--in', '--out']), /--in needs a value/);
});

test('readLayout reads the golden file and refuses a missing file, a bad file and another world (E17)', { skip }, async () => {
  const core = await import(pathToFileURL(dist).href);
  const dir = scratch();
  fs.writeFileSync(path.join(dir, 'ok.json'), golden);
  assert.equal(readLayout(path.join(dir, 'ok.json'), 'sandbox', core).rooms[0].id, 't2');
  assert.throws(() => readLayout(path.join(dir, 'nope.json'), 'sandbox', core), /--layout is not a file/);
  assert.throws(() => readLayout(dir, 'sandbox', core), /--layout is not a file/);
  fs.writeFileSync(path.join(dir, 'bad.json'), golden.replace('"version": 1', '"version": 2'));
  assert.throws(() => readLayout(path.join(dir, 'bad.json'), 'sandbox', core), /bad\.json: the file is version 2, newer than the version 1/);
  assert.throws(
    () => readLayout(path.join(dir, 'ok.json'), 'dsl', core),
    /ok\.json is a layout for the sandbox world, not the dsl world \(--world\)/,
  );
});

test('applyOne applies the file, and throws with every missing id when the map lost something', { skip }, async () => {
  const core = await import(pathToFileURL(dist).href);
  const layout = core.parseMapLayout(golden).layout;
  const { map, report } = applyOne(goldenMap(), layout, core);
  assert.deepEqual(roomsOf(map).find((r) => r.id === 't1').coords, { x: 10, y: 20, z: 0 });
  assert.deepEqual(report.moved, { continents: 2, areas: 2, subzones: 1, rooms: 1 });
  const lost = goldenMap();
  lost.continents[0].areas[0].subzones[0].rooms.splice(1, 1); // t2 is gone from the rebuilt seed
  assert.throws(() => applyOne(lost, layout, core), /nothing was written:\n {2}room t2 is not in the map/);
});

test('the command writes a map the strict reader accepts, and running it on its own output changes nothing (E1)', { skip }, async () => {
  const core = await import(pathToFileURL(dist).href);
  const dir = scratch();
  prepare(dir);
  const first = run(args(dir));
  assert.equal(first.status, 0, first.stderr);
  const text = fs.readFileSync(path.join(dir, 'out', 'map.json'), 'utf8');
  assert.equal(core.validateMapFile(JSON.parse(text)).ok, true);
  const printed = JSON.parse(first.stdout);
  assert.equal(printed.world, 'sandbox');
  assert.deepEqual(printed.moved, { continents: 2, areas: 2, subzones: 1, rooms: 1 });
  assert.deepEqual(printed.collisions, []);
  const map = JSON.parse(text);
  assert.deepEqual(map.continents[0].areas[0].placement, { x: 5, y: 5, w: 3, h: 2 });
  assert.deepEqual(map.continents[0].placement, { x: 2, y: -1, w: 6, h: 3 });
  assert.deepEqual(roomsOf(map).find((r) => r.id === 't2').coords, { x: 30, y: 30, z: 0 });
  assert.equal(roomsOf(map).find((r) => r.id === 't6').coords, undefined);
  // again, from the output: the same bytes, and nothing reported as moved
  const second = run(args(dir, { in: path.join(dir, 'out', 'map.json'), out: path.join(dir, 'out', 'again.json') }));
  assert.equal(second.status, 0, second.stderr);
  assert.equal(fs.readFileSync(path.join(dir, 'out', 'again.json'), 'utf8'), text);
  assert.deepEqual(JSON.parse(second.stdout).moved, { continents: 0, areas: 0, subzones: 0, rooms: 0 });
});

test('the command applies the same file to the same seed with the same result every time', { skip }, () => {
  const dir = scratch();
  prepare(dir);
  assert.equal(run(args(dir)).status, 0);
  const a = fs.readFileSync(path.join(dir, 'out', 'map.json'), 'utf8');
  assert.equal(run(args(dir, { out: path.join(dir, 'out', 'two.json') })).status, 0);
  assert.equal(fs.readFileSync(path.join(dir, 'out', 'two.json'), 'utf8'), a);
});

test('a layout that names something the map lacks stops the run: exit 1, the ids named, no output file and an old one left alone (E1)', { skip }, () => {
  const dir = scratch();
  const map = goldenMap();
  map.continents[0].areas[1].subzones[0].rooms.pop(); // f1 and nothing else of forest-main
  fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify(map));
  fs.writeFileSync(path.join(dir, 'a.map-layout.json'), golden.replace('"rooms": [', '"rooms": [\n    { "id": "f1", "x": 1, "y": 1 },'));
  const first = run(args(dir));
  assert.equal(first.status, 1);
  assert.match(first.stderr, /room f1 is not in the map/);
  assert.equal(fs.existsSync(path.join(dir, 'out', 'map.json')), false);
  fs.mkdirSync(path.join(dir, 'out'));
  fs.writeFileSync(path.join(dir, 'out', 'map.json'), 'KEEP');
  assert.equal(run(args(dir)).status, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'out', 'map.json'), 'utf8'), 'KEEP');
});

test('a file for another world, a bad file and a map that is not valid each stop the run before anything is written (E17)', { skip }, () => {
  const dir = scratch();
  prepare(dir);
  const other = run(args(dir, { world: 'dsl' }));
  assert.equal(other.status, 1);
  assert.match(other.stderr, /is a layout for the sandbox world, not the dsl world/);
  fs.writeFileSync(path.join(dir, 'a.map-layout.json'), '{}');
  assert.match(run(args(dir)).stderr, /not a shattered-map-layout file/);
  prepare(dir, golden, { version: 1, continents: 'nope', links: [] });
  const bad = run(args(dir));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--in is not a valid map/);
  assert.equal(fs.existsSync(path.join(dir, 'out')), false);
});

test('a refused output path stops the run before anything is read', { skip }, () => {
  const dir = scratch();
  prepare(dir);
  const result = run(args(dir, { out: path.join(dir, 'wwwroot', 'data', 'map.json') }));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /may not be under a wwwroot folder/);
  assert.equal(fs.existsSync(path.join(dir, 'wwwroot')), false);
});

test('a moved room that lands on another room is reported as a collision and the run still succeeds (E18)', { skip }, () => {
  const dir = scratch();
  const text = golden.replace('{ "id": "t2", "x": 30, "y": 30 }', '{ "id": "t6", "x": 10, "y": 20 }');
  prepare(dir, text);
  const result = run(args(dir));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).collisions, [{ area: 'town', x: 10, y: 20, z: 0, rooms: 2 }]);
});

test('the layout file holds ids and numbers, never a name (E20)', () => {
  const keys = new Set();
  const walk = (value) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object')
      for (const [k, v] of Object.entries(value)) {
        keys.add(k);
        walk(v);
      }
  };
  walk(JSON.parse(golden));
  assert.deepEqual([...keys].sort(), ['areas', 'continents', 'format', 'h', 'id', 'rooms', 'subzones', 'version', 'w', 'world', 'x', 'y']);
});

test('without a built package the command says what to run', { skip: built && 'the package is built' }, () => {
  const dir = scratch();
  prepare(dir);
  assert.match(run(args(dir)).stderr, /the package is not built/);
});
