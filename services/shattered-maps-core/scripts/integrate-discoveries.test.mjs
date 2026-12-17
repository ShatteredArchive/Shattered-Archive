/* global process */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { integrateFolder, listContributions, parseArgs } from './integrate-discoveries.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');
const core = await import(pathToFileURL(dist).href);
const STAMP = 'Simulacrum-found, to be verified on the DSL';

const map = () => ({
  version: 1,
  continents: [
    {
      id: 'c1', name: 'Mainland',
      areas: [{ id: 'ma-a1', name: 'Foothills', placement: null, subzones: [{ id: 's1', name: 'Paths', kind: 'consistent', rooms: [{ id: 'mr24413', title: 'Low Mountain Paths', exits: {}, sources: [{ kind: 'builder' }] }] }] }],
    },
  ],
  links: [],
});

const contribution = (over = {}) => ({
  format: 'map-discovery/1', hash: 'a36a7bfe1c12ddba2cc1267f402ea2589381a137b0b65ad7f3d69e8d12213a4a', approvedAt: '2026-12-11T12:00:00Z', verify: STAMP,
  world: 'sandbox', source: 'copilot', session: 's-1', day: '2026-12-11',
  anchor: { roomId: 'mr24413', title: 'Low Mountain Paths' },
  rooms: [{ key: 'r1', title: 'Beneath the Tempest', seen: 1, exits: [{ dir: 'E', toTitle: 'Low Mountain Paths' }] }],
  ...over,
});

function folder(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-discoveries-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : JSON.stringify(content));
  return dir;
}

test('parseArgs needs the world, the input, the folder and the output, takes the Simulacrum only, and refuses a wwwroot output', () => {
  assert.deepEqual(parseArgs(['--world', 'sandbox', '--in', 'i', '--discoveries', 'd', '--out', 'o']), { world: 'sandbox', in: 'i', discoveries: 'd', out: 'o' });
  assert.equal(parseArgs(['--', '--world', 'sandbox', '--in', 'i', '--discoveries', 'd', '--out', 'o', '--report', 'r']).report, 'r');
  assert.throws(() => parseArgs(['--in', 'i', '--discoveries', 'd', '--out', 'o']), /--world is required/);
  assert.throws(() => parseArgs(['--world', 'dsl', '--in', 'i', '--discoveries', 'd', '--out', 'o']), /--world must be sandbox \(got dsl\)/);
  assert.throws(() => parseArgs(['--world', 'sandbox', '--in', 'i', '--out', 'o']), /--discoveries is required/);
  assert.throws(() => parseArgs(['--world', 'sandbox', '--nope']), /unknown argument/);
  assert.throws(() => parseArgs(['--world']), /--world needs a value/);
  assert.throws(() => parseArgs(['--world', 'sandbox', '--in', 'i', '--discoveries', 'd', '--out', 'C:/site/wwwroot/m.json']), /wwwroot/);
});

test('listContributions lists the json files in name order and treats a missing folder as empty', () => {
  assert.deepEqual(listContributions(folder({ 'b.json': {}, 'a.JSON': {}, 'c.txt': 'x' })), ['a.JSON', 'b.json']);
  assert.deepEqual(listContributions(path.join(os.tmpdir(), 'no-such-folder-for-integrate')), []);
});

test('integrateFolder folds every approved file in, reports the one it cannot read, and skips a DSL (unstamped) file without touching the map', () => {
  const dir = folder({
    '1-good.json': contribution(),
    '2-broken.json': '{not json',
    '3-dsl.json': contribution({ world: 'dsl', verify: null, hash: 'b'.repeat(40), anchor: { roomId: 'az11777', title: 'Low Mountain Paths' } }),
    '4-twice.json': contribution(),
  });
  const { map: out, reports } = integrateFolder(core, map(), dir);
  assert.deepEqual(reports.map((r) => [r.file, r.integrated]), [['1-good.json', true], ['2-broken.json', false], ['3-dsl.json', false], ['4-twice.json', false]]);
  assert.match(reports[1].notes[0], /not readable JSON/);
  assert.match(reports[2].notes.join(' '), /not "sandbox"/);
  assert.deepEqual(reports[3].notes, ['already integrated.']);
  const found = out.continents.find((c) => c.id === 'found-by-copilot');
  assert.deepEqual(found.areas.map((a) => a.id), ['ma-found-a36a7bfe1c12']);
  assert.equal(found.areas[0].sources[0].credit, STAMP);
  assert.equal(core.validateMapFile(out).ok, true);
});

test('the command reads a map, writes the folded map and a report, and prints a summary', () => {
  const dir = folder({ 'sandbox_a36a7bfe1c12ddba.json': contribution() });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-discoveries-cli-'));
  const input = path.join(work, 'in.json');
  const output = path.join(work, 'out', 'out.json');
  const report = path.join(work, 'report', 'r.json');
  fs.writeFileSync(input, JSON.stringify(map()));
  const run = spawnSync(process.execPath, [path.join(here, 'integrate-discoveries.mjs'), '--world', 'sandbox', '--in', input, '--discoveries', dir, '--out', output, '--report', report], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const summary = JSON.parse(run.stdout);
  assert.equal(summary.integrated, 1);
  assert.deepEqual(summary.areas, ['ma-found-a36a7bfe1c12']);
  assert.equal(JSON.parse(fs.readFileSync(report, 'utf8'))[0].integrated, true);
  const written = core.validateMapFile(JSON.parse(fs.readFileSync(output, 'utf8')));
  assert.equal(written.ok, true);
  assert.ok(written.map.continents.some((c) => c.id === 'found-by-copilot'));
});

test('the command stops with a message for an invalid input map and for the wrong world', () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'integrate-discoveries-bad-'));
  const input = path.join(work, 'in.json');
  fs.writeFileSync(input, '{"version":1}');
  const bad = spawnSync(process.execPath, [path.join(here, 'integrate-discoveries.mjs'), '--world', 'sandbox', '--in', input, '--discoveries', work, '--out', path.join(work, 'o.json')], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /the input is not a valid map/);
  const dsl = spawnSync(process.execPath, [path.join(here, 'integrate-discoveries.mjs'), '--world', 'dsl', '--in', input, '--discoveries', work, '--out', path.join(work, 'o.json')], { encoding: 'utf8' });
  assert.equal(dsl.status, 1);
  assert.match(dsl.stderr, /--world must be sandbox/);
});
