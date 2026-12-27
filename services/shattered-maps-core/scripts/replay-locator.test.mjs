/* global Buffer, process */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { areaTable, logFiles, parseArgs, run } from './replay-locator.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist', 'index.js');
const built = fs.existsSync(dist);

test('parseArgs needs the logs and the map, day-shaped limits, and defaults to the game target', () => {
  assert.deepEqual(parseArgs(['--', '--logs', 'a', '--map', 'b']), {
    logs: 'a',
    map: 'b',
    targets: ['dsl-mud.org:4000'],
  });
  assert.deepEqual(parseArgs(['--logs', 'a', '--map', 'b', '--target', 'x:1', '--from', '2026-01-02']).targets, [
    'x:1',
  ]);
  assert.throws(() => parseArgs(['--logs', 'a']), /are required/);
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--to', 'today']), /--to must be/);
  assert.throws(() => parseArgs(['--logs']), /--logs needs a value/);
  assert.throws(() => parseArgs(['--out', 'x']), /unknown argument/);
});

test('logFiles takes only jsonl logs inside the days, oldest first, at any depth', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locator-logs-'));
  fs.mkdirSync(path.join(dir, '2026', '01'), { recursive: true });
  for (const name of ['server.log-2026-01-03.jsonl', 'server.log-2026-01-01.jsonl', 'server-2026-01-02.log'])
    fs.writeFileSync(path.join(dir, '2026', '01', name), '');
  fs.writeFileSync(path.join(dir, 'server.log-2026-01-02.jsonl'), '');
  const isLog = (name) => /^server\.log-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name);
  assert.deepEqual(
    logFiles(dir, isLog).map((f) => f.day),
    ['2026-01-01', '2026-01-02', '2026-01-03'],
  );
  assert.deepEqual(
    logFiles(dir, isLog, '2026-01-02', '2026-01-02').map((f) => f.day),
    ['2026-01-02'],
  );
});

test(
  'run reads the published slices and the logs and returns counts only',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locator-run-'));
    const mapDir = path.join(dir, 'map');
    const logDir = path.join(dir, 'logs');
    fs.mkdirSync(mapDir);
    fs.mkdirSync(logDir);
    const slice = {
      version: 1,
      continents: [
        {
          id: 'world',
          name: 'World',
          areas: [
            {
              id: 'a1',
              name: 'A',
              placement: null,
              subzones: [
                {
                  id: 's1',
                  name: 'Main',
                  kind: 'consistent',
                  rooms: [{ id: 'r1', title: 'Quiet Cell', exits: {}, sources: [] }],
                },
              ],
            },
          ],
        },
      ],
      links: [],
    };
    fs.writeFileSync(path.join(mapDir, 'a1.json.gz'), gzipSync(Buffer.from(JSON.stringify(slice))));
    fs.writeFileSync(path.join(mapDir, 'manifest.json'), JSON.stringify({ areas: [{ file: 'a1.json.gz' }] }));
    const at = '2026-01-01T00:00:00.000Z';
    const records = [
      { type: 'game:remote-server:connect', timestamp: at, payload: { host: 'h', port: 1 } },
      {
        type: 'game:remote-server:gmcp',
        timestamp: at,
        payload: { data: 'room_data {"room":"Quiet Cell","exits":[]}' },
      },
    ];
    fs.writeFileSync(
      path.join(logDir, 'server.log-2026-01-01.jsonl'),
      `${records.map((r) => JSON.stringify(r)).join('\n')}\n{"half`,
    );

    const report = await run({ logs: logDir, map: mapDir, targets: ['h:1'] }, core);
    assert.equal(report.files, 1);
    assert.equal(report.arrivals, 1);
    assert.equal(report.sure, 1);
    assert.equal(report.unreadable, 1);
    assert.equal(JSON.stringify(report).includes('Quiet Cell'), false);
    assert.equal('areas' in report || 'halves' in report, false, 'the default output is the one from before');
    assert.equal('titles' in report || 'targets' in report, false, 'no title report unless asked for');

    const args = { logs: logDir, map: mapDir, targets: ['h:1'] };
    const chosen = await run({ ...args, areas: ['a1', 'none'] }, core);
    assert.deepEqual(Object.keys(chosen.areas), ['a1']);
    assert.equal(chosen.areas.a1.odd.sure, 1); // the first of January
    assert.equal(chosen.areas.a1.even.arrivals, 0);

    const perArea = await run({ ...args, perArea: true }, core);
    const text = areaTable(perArea, new Map([['a1', 'Cells']]));
    assert.match(text, /\| all play \| all \| 1 \| 0\.0% \| 100\.0% \| 100\.0% \| 0 \| 0 \/ 0 \(-\) \|/);
    assert.match(text, /\| Cells \(a1\) \| odd \| 1 \|/);
    assert.match(text, /\| Cells \(a1\) \| even \| 0 \| - \|/);
    assert.equal(text.includes('Quiet Cell'), false);

    const rules = path.join(dir, 'rules.json');
    fs.writeFileSync(rules, JSON.stringify({ sureConfidence: 2 }));
    assert.equal((await run({ ...args, rules }, core)).sure, 0);
    fs.writeFileSync(rules, JSON.stringify({ sureness: 2 }));
    await assert.rejects(run({ ...args, rules }, core), /unknown rule: sureness/);
    fs.writeFileSync(rules, '{ not json');
    await assert.rejects(run({ ...args, rules }, core), /--rules .*rules\.json/);
  },
);

test('parseArgs reads the per-area switches, the area list and the rules file', () => {
  const args = parseArgs([
    '--logs',
    'a',
    '--map',
    'b',
    '--per-area',
    '--description-changes',
    '--areas',
    'x,y,',
    '--rules',
    'r.json',
  ]);
  assert.equal(args.perArea, true);
  assert.equal(args.descriptionChanges, true);
  assert.deepEqual(args.areas, ['x', 'y']);
  assert.equal(args.rules, 'r.json');
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--rules']), /--rules needs a value/);
});

test('parseArgs reads the title words, trimmed, and refuses an empty list or a word under two characters', () => {
  assert.deepEqual(parseArgs(['--logs', 'a', '--map', 'b', '--titles', ' eclipse, repose ,,tower gateway']).titles, [
    'eclipse',
    'repose',
    'tower gateway',
  ]);
  assert.equal(parseArgs(['--logs', 'a', '--map', 'b']).titles, undefined);
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--titles', ' , ']), /needs at least one word/);
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--titles', '']), /needs at least one word/);
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--titles', 'tower,x']), /at least 2 characters: "x"/);
  assert.throws(() => parseArgs(['--logs', 'a', '--map', 'b', '--titles']), /--titles needs a value/);
});

test(
  'the title report goes from a jsonl log to the printed table, counting the stretch off the map and the room that ended it',
  { skip: !built && 'build the package first' },
  async () => {
    const core = await import(pathToFileURL(dist).href);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locator-titles-'));
    const mapDir = path.join(dir, 'map');
    const logDir = path.join(dir, 'logs');
    fs.mkdirSync(mapDir);
    fs.mkdirSync(logDir);
    const slice = {
      version: 1,
      continents: [
        {
          id: 'world',
          name: 'World',
          areas: [
            {
              id: 'a1',
              name: 'A',
              placement: null,
              subzones: [
                {
                  id: 's1',
                  name: 'Main',
                  kind: 'consistent',
                  rooms: [{ id: 'r1', title: 'Quiet Cell', exits: {}, sources: [] }],
                },
              ],
            },
          ],
        },
      ],
      links: [],
    };
    fs.writeFileSync(path.join(mapDir, 'a1.json.gz'), gzipSync(Buffer.from(JSON.stringify(slice))));
    fs.writeFileSync(
      path.join(mapDir, 'manifest.json'),
      JSON.stringify({ areas: [{ id: 'a1', name: 'A', file: 'a1.json.gz' }] }),
    );
    const at = '2026-01-01T00:00:00.000Z';
    const gmcp = (body) => ({
      type: 'game:remote-server:gmcp',
      timestamp: at,
      payload: { data: `room_data ${JSON.stringify(body)}` },
    });
    const records = [
      { type: 'game:remote-server:connect', timestamp: at, payload: { host: 'h', port: 1 } },
      gmcp({ room: 'Gate Room', exits: ['east'] }),
      gmcp({ room: 'Gate Room', exits: ['east'] }), // the repeat before a prompt: not an arrival
      gmcp({ room: 'Gate Room Upstairs', exits: ['east', 'up'] }),
      gmcp({ room: 'Quiet Cell', exits: [] }),
    ];
    fs.writeFileSync(
      path.join(logDir, 'server.log-2026-01-01.jsonl'),
      `${records.map((r) => JSON.stringify(r)).join('\n')}\n`,
    );

    const report = await run({ logs: logDir, map: mapDir, targets: ['h:1'], titles: ['gate', 'quiet'] }, core);
    assert.deepEqual(report.targets, ['h:1']);
    assert.equal(report.files, 1);
    const byTitle = Object.fromEntries(report.titles.titles.map((t) => [t.title, t]));
    assert.equal(byTitle['Gate Room'].arrivals, 1);
    assert.equal(byTitle['Gate Room'].offMap, 1);
    assert.deepEqual(byTitle['Gate Room Upstairs'].exitLists, { 'E,U': 1 });
    assert.equal(byTitle['Quiet Cell'].sure, 1);
    assert.deepEqual(report.titles.stretches.byLength, { 2: 1 });
    assert.deepEqual(report.titles.stretches.enders, [{ title: 'Quiet Cell', stretches: 1, sure: 1 }]);

    // the command line prints the target and the file count first, then the tables
    const script = path.join(here, 'replay-locator.mjs');
    const base = [script, '--logs', logDir, '--map', mapDir];
    const printed = spawnSync(process.execPath, [...base, '--target', 'h:1', '--titles', 'gate,quiet', '--per-area'], {
      encoding: 'utf8',
    });
    assert.equal(printed.status, 0, printed.stderr);
    assert.equal(printed.stdout.split('\n')[0], 'target: h:1 · files: 1 · arrivals: 3 (off the map 2)');
    assert.match(printed.stdout, /\| Area \| Days \|/);
    assert.match(printed.stdout, /\| Quiet Cell \| 1 \| 0 \| 1 \| 0 \| \(none\): 1 \|/);
    assert.match(printed.stdout, /\| Quiet Cell \| 1 \| 1 \|/);

    const none = spawnSync(process.execPath, [...base, '--target', 'h:1', '--titles', 'zzz'], { encoding: 'utf8' });
    assert.match(none.stdout, /no arrivals matched \(zzz\)/);

    const refused = spawnSync(process.execPath, [...base, '--titles', 'a'], { encoding: 'utf8' });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /replay-locator: --titles words must have at least 2 characters: "a"/);
  },
);
