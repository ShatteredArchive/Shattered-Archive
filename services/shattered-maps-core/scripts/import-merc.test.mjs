/* global process */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyWithhold, listedFiles, parseArgs, parseWithhold, readAreas } from './import-merc.mjs';
import { parseArgs as checkArgs } from './check-against-builder.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');

test('parseArgs needs the area folder and the output, a real date, and refuses a wwwroot output or report', () => {
  assert.deepEqual(parseArgs(['--area-dir', 'a', '--out', 'o', '--date', '2026-11-11']), { areaDir: 'a', out: 'o', date: '2026-11-11' });
  assert.equal(parseArgs(['--', '--area-dir', 'a', '--out', 'o', '--report', 'r']).report, 'r');
  assert.throws(() => parseArgs(['--out', 'o']), /--area-dir is required/);
  assert.throws(() => parseArgs(['--area-dir', 'a']), /--out is required/);
  assert.throws(() => parseArgs(['--area-dir', 'a', '--out', 'o', '--nope']), /unknown argument/);
  assert.throws(() => parseArgs(['--area-dir']), /--area-dir needs a value/);
  assert.throws(() => parseArgs(['--area-dir', 'a', '--out', 'o', '--date', 'soon']), /--date must be YYYY-MM-DD/);
  assert.throws(() => parseArgs(['--area-dir', 'a', '--out', 'C:/site/wwwroot/map.json']), /--out may not be under a wwwroot folder/);
  assert.throws(() => parseArgs(['--area-dir', 'a', '--out', 'o', '--report', 'C:/site/wwwroot/r.json']), /--report may not be under a wwwroot folder/);
});

test('the builder check takes the area folder and a date and nothing else', () => {
  assert.deepEqual(checkArgs(['--area-dir', 'a', '--date', '2026-11-11']), { areaDir: 'a', date: '2026-11-11' });
  assert.match(checkArgs(['--', '--area-dir', 'a']).date, /^\d{4}-\d{2}-\d{2}$/);
  assert.throws(() => checkArgs([]), /--area-dir is required/);
  assert.throws(() => checkArgs(['--area-dir', 'a', '--out', 'x']), /unknown argument/);
  assert.throws(() => checkArgs(['--area-dir']), /--area-dir needs a value/);
});

test('listedFiles reads area.lst in order, skips blank lines and stops at the dollar sign', () => {
  assert.deepEqual(listedFiles('a.are\r\n\r\n b.are \n$\nc.are\n'), ['a.are', 'b.are']);
  assert.deepEqual(listedFiles(''), []);
});

test('readAreas parses the listed files and reports one that is missing and one that does not parse', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merc-areas-'));
  try {
    fs.writeFileSync(path.join(dir, 'area.lst'), 'good.are\nmissing.are\nbad.are\n$\n');
    fs.writeFileSync(path.join(dir, 'good.are'), 'good');
    fs.writeFileSync(path.join(dir, 'bad.are'), 'bad');
    const parse = (text) => {
      if (text === 'bad') throw new Error('broken');
      return { sections: [] };
    };
    assert.deepEqual(readAreas(dir, parse), {
      files: [{ file: 'good.are', area: { sections: [] } }],
      missing: ['missing.are'],
      failed: [{ file: 'bad.are', error: 'broken' }],
    });
    const nonError = readAreas(dir, () => {
      throw 'plain';
    });
    assert.equal(nonError.failed[0].error, 'plain');
    assert.throws(() => readAreas(path.join(dir, 'nowhere'), parse), /no area.lst/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the script writes a valid map and a report for a folder of areas, and prints no room text', { skip: !fs.existsSync(dist) }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merc-run-'));
  try {
    const room = (v, name, exits) => `#${v}\n${name}~\nText of ${name}.\n~\n0 0 1\n${exits}S\n`;
    const exit = (door, to) => `D${door}\nx~\n~\n0 0 ${to}\n`;
    const are = `#AREA\nt.are~\n{ 1 9} Test~\n{ 1 9} Me~\n0 99\n\n#ROOMS\n${room(1, 'First', exit(0, 2) + exit(1, -1))}${room(2, 'Second', exit(2, 1))}#0\n\n#RESETS\nS\n\n#$\n`;
    fs.writeFileSync(path.join(dir, 'area.lst'), 't.are\nmissing.are\n$\n');
    fs.writeFileSync(path.join(dir, 't.are'), are);
    const out = path.join(dir, 'out', 'map.json');
    const report = path.join(dir, 'out', 'report.json');
    const run = spawnSync(process.execPath, [path.join(here, 'import-merc.mjs'), '--area-dir', dir, '--out', out, '--report', report, '--date', '2026-11-11'], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const summary = JSON.parse(run.stdout);
    assert.deepEqual([summary.areas, summary.rooms, summary.links, summary.deadExits, summary.missingFiles], [1, 2, 2, 1, ['missing.are']]);
    assert.ok(!run.stdout.includes('Text of First'));
    const map = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(map.continents[0].areas[0].subzones[0].rooms.length, 2);
    assert.equal(JSON.parse(fs.readFileSync(report, 'utf8')).deadList[0].toVnum, -1);

    const bad = spawnSync(process.execPath, [path.join(here, 'import-merc.mjs'), '--area-dir', path.join(dir, 'none'), '--out', out], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /import-merc: no area.lst/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parseWithhold and applyWithhold: a list of area file names, each checked, split from the parsed files', () => {
  assert.deepEqual(parseWithhold('a.are, b-2.are'), ['a.are', 'b-2.are']);
  for (const bad of ['', ' , ', 'a', '../a.are', 'a.are,a.are', 'a b.are']) assert.throws(() => parseWithhold(bad), /--withhold/);
  const files = [{ file: 'x.are' }, { file: 'y.are' }, { file: 'z.are' }];
  assert.deepEqual(applyWithhold(files, ['y.are', 'ghost.are']), { kept: [{ file: 'x.are' }, { file: 'z.are' }], withheld: ['y.are'], unknown: ['ghost.are'] });
  assert.deepEqual(applyWithhold(files), { kept: files, withheld: [], unknown: [] });
  assert.deepEqual(parseArgs(['--area-dir', 'a', '--out', 'o', '--withhold', 'h.are']).withhold, ['h.are']);
});

test('--withhold leaves an area out of the map: its rooms and ids are gone, the exit into it stays as a dead exit, the report names it', { skip: !fs.existsSync(dist) }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merc-withhold-'));
  try {
    const room = (v, name, exits) => `#${v}\n${name}~\nText of ${name}.\n~\n0 0 1\n${exits}S\n`;
    const exit = (door, to) => `D${door}\nx~\n~\n0 0 ${to}\n`;
    const are = (file, vmin, vmax, rooms) => `#AREA\n${file}~\n{ 1 9} ${file}~\n{ 1 9} Me~\n${vmin} ${vmax}\n\n#ROOMS\n${rooms}#0\n\n#RESETS\nS\n\n#$\n`;
    fs.writeFileSync(path.join(dir, 'area.lst'), 'road.are\nhidden.are\n$\n');
    fs.writeFileSync(path.join(dir, 'road.are'), are('road.are', 1, 99, room(1, 'Road', exit(3, 200))));
    fs.writeFileSync(path.join(dir, 'hidden.are'), are('hidden.are', 200, 299, room(200, 'Secret Glade', exit(1, 1))));
    const out = path.join(dir, 'out', 'map.json');
    const report = path.join(dir, 'out', 'report.json');
    const run = (extra) => spawnSync(process.execPath, [path.join(here, 'import-merc.mjs'), '--area-dir', dir, '--out', out, '--report', report, '--date', '2026-12-11', ...extra], { encoding: 'utf8' });

    const all = run([]);
    assert.equal(all.status, 0, all.stderr);
    assert.deepEqual([JSON.parse(all.stdout).areas, JSON.parse(all.stdout).rooms, JSON.parse(all.stdout).deadExits], [2, 2, 0]);

    const held = run(['--withhold', 'hidden.are']);
    assert.equal(held.status, 0, held.stderr);
    const summary = JSON.parse(held.stdout);
    assert.deepEqual([summary.areas, summary.rooms, summary.deadExits], [1, 1, 1]);
    const text = fs.readFileSync(out, 'utf8');
    assert.ok(!text.includes('Secret Glade') && !text.includes('hidden'), 'nothing of the withheld area is in the map');
    const full = JSON.parse(fs.readFileSync(report, 'utf8'));
    assert.deepEqual(full.withheldFiles, ['hidden.are']);
    assert.equal(full.deadList[0].toVnum, 200);

    const typo = run(['--withhold', 'hiden.are']);
    assert.equal(typo.status, 1);
    assert.match(typo.stderr, /not listed in area\.lst or did not parse: hiden\.are/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
