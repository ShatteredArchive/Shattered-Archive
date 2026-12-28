/* global process */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyAll, parseArgs, readLayouts } from './apply-builder-layout.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');
const built = fs.existsSync(dist);
const golden = fs.readFileSync(path.join(here, '..', 'src', 'builder-layout.golden.json'), 'utf8');
const script = path.join(here, 'apply-builder-layout.mjs');

const room = (id, vnum, coords) => ({
  id,
  title: `Room ${id}`,
  exits: {},
  sources: [],
  ...(vnum === undefined ? {} : { vnum }),
  ...(coords ? { coords } : {}),
});
const mapWith = (rooms) => ({
  version: 1,
  continents: [
    {
      id: 'c1',
      name: 'C',
      areas: [{ id: 'a1', name: 'A', placement: null, subzones: [{ id: 's1', name: 'S', kind: 'consistent', rooms }] }],
    },
  ],
  links: [],
});
const roomsOf = (map) => map.continents[0].areas[0].subzones[0].rooms;

function scratch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'builder-layout-'));
  fs.mkdirSync(path.join(dir, 'layouts'));
  return dir;
}
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

test('parseArgs needs all four arguments, the sandbox world and an output outside wwwroot', () => {
  const ok = ['--world', 'sandbox', '--in', 'a.json', '--layouts', 'dir', '--out', 'b.json'];
  assert.deepEqual(parseArgs(ok), { world: 'sandbox', in: 'a.json', layouts: 'dir', out: 'b.json' });
  assert.equal(parseArgs(['--', ...ok]).out, 'b.json');
  for (const needed of ['world', 'in', 'layouts', 'out']) {
    const without = ok.filter((_, i) => !(ok[i] === `--${needed}` || ok[i - 1] === `--${needed}`));
    assert.throws(() => parseArgs(without), new RegExp(`--${needed} is required`));
  }
  assert.throws(
    () => parseArgs(['--world', 'dsl', '--in', 'a', '--layouts', 'd', '--out', 'b']),
    /must be sandbox \(got dsl\)/,
  );
  assert.throws(
    () => parseArgs(['--world', 'sandbox', '--in', 'a', '--layouts', 'd', '--out', 'C:/repo/WWWRoot/data/map.json']),
    /may not be under a wwwroot folder/,
  );
  assert.throws(() => parseArgs(['--nope']), /unknown argument: --nope/);
  assert.throws(() => parseArgs(['--in']), /--in needs a value/);
  assert.throws(() => parseArgs(['--in', '--out']), /--in needs a value/);
});

test(
  'readLayouts reads the layout files in name order and passes over other files',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const dir = scratch();
    fs.writeFileSync(path.join(dir, 'layouts', 'b.layout.json'), golden.replace('tiny.are', 'second.are'));
    fs.writeFileSync(path.join(dir, 'layouts', 'a.layout.json'), golden);
    fs.writeFileSync(path.join(dir, 'layouts', 'notes.json'), 'not a layout');
    const layouts = readLayouts(path.join(dir, 'layouts'), core);
    assert.deepEqual(
      layouts.map((l) => [l.name, l.layout.area]),
      [
        ['a.layout.json', 'tiny.are'],
        ['b.layout.json', 'second.are'],
      ],
    );
  },
);

test(
  'readLayouts refuses a missing folder, an empty one and a bad file, naming the file',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const dir = scratch();
    assert.throws(() => readLayouts(path.join(dir, 'nope'), core), /is not a folder/);
    fs.writeFileSync(path.join(dir, 'file.txt'), 'x');
    assert.throws(() => readLayouts(path.join(dir, 'file.txt'), core), /is not a folder/);
    assert.throws(() => readLayouts(path.join(dir, 'layouts'), core), /no \.layout\.json file/);
    fs.writeFileSync(path.join(dir, 'layouts', 'ok.layout.json'), golden);
    fs.writeFileSync(path.join(dir, 'layouts', 'bad.layout.json'), golden.replace('"version": 1', '"version": 2'));
    assert.throws(
      () => readLayouts(path.join(dir, 'layouts'), core),
      /bad\.layout\.json: the file is version 2, newer than the version 1 this tool reads/,
    );
  },
);

test(
  'applyAll applies each file in turn and reports each, never adding a room',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const second = golden.replace('tiny.are', 'second.are').replace('"x": 1,', '"x": 5,');
    const layouts = ['a', 'b'].map((n, i) => ({
      name: `${n}.layout.json`,
      layout: core.parseBuilderLayout(i === 0 ? golden : second).layout,
    }));
    const { map, reports } = applyAll(
      mapWith([room('r100', 100, { x: 9, y: 9, z: 3 }), room('r101', 101)]),
      layouts,
      core,
    );
    assert.deepEqual(
      roomsOf(map).map((r) => [r.id, r.coords]),
      [
        ['r100', { x: 0, y: 0, z: 3 }],
        ['r101', { x: 5, y: 0 }],
      ],
    );
    assert.deepEqual(
      reports.map((r) => [r.file, r.placed, r.unchanged, r.unmatched]),
      [
        ['a.layout.json', 2, 0, [205]],
        ['b.layout.json', 1, 1, [205]],
      ],
    );
  },
);

test(
  'the command applies a folder of layouts to a map and writes a map the strict reader accepts',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const dir = scratch();
    fs.writeFileSync(
      path.join(dir, 'in.json'),
      JSON.stringify(
        mapWith([room('r100', 100, { x: 4, y: 4, z: 1 }), room('r101', 101), room('r300', 300, { x: 2, y: 2 })]),
      ),
    );
    fs.writeFileSync(path.join(dir, 'layouts', 'tiny.layout.json'), golden);
    const result = run([
      '--world',
      'sandbox',
      '--in',
      path.join(dir, 'in.json'),
      '--layouts',
      path.join(dir, 'layouts'),
      '--out',
      path.join(dir, 'out', 'map.json'),
    ]);
    assert.equal(result.status, 0, result.stderr);
    const reports = JSON.parse(result.stdout);
    assert.deepEqual(reports[0].unmatched, [205]);
    assert.equal(reports[0].placed, 2);
    const out = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'map.json'), 'utf8'));
    assert.equal(core.validateMapFile(out).ok, true);
    assert.deepEqual(
      roomsOf(out).map((r) => [r.id, r.coords]),
      [
        ['r100', { x: 0, y: 0, z: 1 }],
        ['r101', { x: 1, y: 0 }],
        ['r300', { x: 2, y: 2 }],
      ],
    );
    assert.equal(roomsOf(out).length, 3);
  },
);

test(
  'the command writes nothing when a layout is bad, the input is not a valid map, or the folder is wrong',
  { skip: !built && 'build the package first' },
  () => {
    const dir = scratch();
    const outFile = path.join(dir, 'out', 'map.json');
    fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify(mapWith([room('r100', 100)])));
    fs.writeFileSync(path.join(dir, 'layouts', 'tiny.layout.json'), golden.replace('shattered-room-layout', 'other'));
    const base = [
      '--world',
      'sandbox',
      '--in',
      path.join(dir, 'in.json'),
      '--layouts',
      path.join(dir, 'layouts'),
      '--out',
      outFile,
    ];
    const badLayout = run(base);
    assert.equal(badLayout.status, 1);
    assert.match(badLayout.stderr, /tiny\.layout\.json: not a shattered-room-layout file/);

    fs.writeFileSync(path.join(dir, 'layouts', 'tiny.layout.json'), golden);
    fs.writeFileSync(path.join(dir, 'in.json'), JSON.stringify({ version: 1, continents: 'no', links: [] }));
    const badMap = run(base);
    assert.equal(badMap.status, 1);
    assert.match(badMap.stderr, /--in is not a valid map/);

    const wrongWorld = run(['--world', 'dsl', ...base.slice(2)]);
    assert.equal(wrongWorld.status, 1);
    assert.match(wrongWorld.stderr, /must be sandbox/);

    const wwwroot = run([...base.slice(0, -1), path.join(dir, 'wwwroot', 'map.json')]);
    assert.equal(wwwroot.status, 1);
    assert.match(wwwroot.stderr, /wwwroot/);

    assert.equal(fs.existsSync(outFile), false);
    assert.equal(fs.existsSync(path.join(dir, 'wwwroot')), false);
  },
);
