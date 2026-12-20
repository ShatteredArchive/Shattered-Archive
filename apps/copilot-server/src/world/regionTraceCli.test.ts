import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addAreaFromWalk, validateMapFile, type MapFile, type Room } from '@shatteredarchive/shattered-maps-core';
import { inputLine, loginLine, viewJsonl } from '../testing/worldFixtures';
import {
  parseRegionTraceArgs,
  reportPath,
  runRegionTraceCli,
  traceFolder,
  type RegionTraceReport,
} from './regionTraceCli';

const T0 = Date.parse('2026-12-10T13:00:00Z');
const DAY_MS = 86_400_000;
const connectLine = (at: number, host = 'dsl-mud.org', port = 4000): string =>
  JSON.stringify({
    type: 'game:remote-server:connect',
    subtype: '',
    level: 'info',
    timestamp: new Date(at).toISOString(),
    payload: { host, port },
  });

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'region-trace-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function day(name: string, lines: string[]): Promise<void> {
  const folder = path.join(dir, 'logs', name.slice(0, 4), name.slice(5, 7), name.slice(8, 10));
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, `server.log-${name}.jsonl`), lines.join('\n') + '\n', 'utf8');
}

const hollow = (at: number): string[] =>
  viewJsonl(at, {
    title: 'Dusty Hollow',
    gmcpExits: ['E', 'W'],
    exitWords: ['east', 'west'],
    sector: 'desert',
    description: ['  Sand drifts here.'],
  });
const ledge = (at: number): string[] =>
  viewJsonl(at, {
    title: 'Windy Ledge',
    gmcpExits: ['W', 'N'],
    exitWords: ['west', 'north'],
    sector: 'mountain',
    description: ['  Wind pulls at you.'],
  });
const road = (at: number): string[] =>
  viewJsonl(at, {
    title: 'Sandy Road',
    gmcpExits: ['E'],
    exitWords: ['east'],
    sector: 'desert',
    description: ['  A worn road.'],
  });
/** The login, the road, east to the hollow, east to the ledge, then back west twice. */
const walkOf = (at: number, host = 'dsl-mud.org', port = 4000): string[] => [
  connectLine(at, host, port),
  loginLine(at + 1, 'Quartz-X'),
  ...road(at + 2),
  inputLine(at + 3, 'e'),
  ...hollow(at + 4),
  inputLine(at + 5, 'e'),
  ...ledge(at + 6),
  inputLine(at + 7, 'w'),
  ...hollow(at + 8),
  inputLine(at + 9, 'w'),
  ...road(at + 10),
];

describe('parseRegionTraceArgs', () => {
  it('reads the folders, every title and the day range', () => {
    expect(
      parseRegionTraceArgs([
        '--logs',
        'l',
        '--out',
        'o',
        '--title',
        'A Room',
        '--title',
        'B Room',
        '--from',
        '2026-12-01',
        '--to',
        '2026-12-10',
      ]),
    ).toEqual({ logs: 'l', out: 'o', titles: ['A Room', 'B Room'], from: '2026-12-01', to: '2026-12-10' });
    expect(parseRegionTraceArgs(['--logs', 'l', '--out', 'o', '--title', 'A', '--method', 'views'])).toEqual({
      logs: 'l',
      out: 'o',
      titles: ['A'],
      method: 'views',
    });
    expect(parseRegionTraceArgs(['--logs', 'l', '--out', 'o', '--title', 'A Room'])).toEqual({
      logs: 'l',
      out: 'o',
      titles: ['A Room'],
    });
  });

  it('refuses a missing folder, no title, an unknown flag, a missing value and a bad day, and answers help', () => {
    expect(parseRegionTraceArgs(['--out', 'o', '--title', 'A'])).toEqual({ error: '--logs and --out are required' });
    expect(parseRegionTraceArgs(['--logs', 'l', '--out', 'o'])).toEqual({ error: 'at least one --title is required' });
    expect(parseRegionTraceArgs(['--bogus', 'x'])).toEqual({ error: 'unknown argument --bogus' });
    expect(parseRegionTraceArgs(['--logs'])).toEqual({ error: '--logs needs a value' });
    expect(parseRegionTraceArgs(['--logs', '--out'])).toEqual({ error: '--logs needs a value' });
    expect(parseRegionTraceArgs(['--logs', 'l', '--out', 'o', '--title', 'A', '--from', 'soon'])).toEqual({
      error: '--from must be a day like 2026-12-10',
    });
    expect(parseRegionTraceArgs(['--logs', 'l', '--out', 'o', '--title', 'A', '--method', 'sideways'])).toEqual({
      error: '--method must be path or views',
    });
    expect(parseRegionTraceArgs(['--help'])).toEqual({ help: true });
  });
});

describe('reportPath', () => {
  it('puts the report beside the layer, whatever the layer file is called', () => {
    expect(reportPath('a/dsl-region.json')).toBe('a/dsl-region.report.json');
    expect(reportPath('a/layer')).toBe('a/layer.report.json');
  });
});

describe('traceFolder and the CLI: from the jsonl files to the layer, and from the layer to add-area', () => {
  it('writes a layer the map tools read, a report with titles and numbers only, and prints the connections first', async () => {
    await day('2026-12-09', walkOf(T0 - DAY_MS));
    await day('2026-12-10', [...walkOf(T0), ...walkOf(T0 + 1000, 'simulacrum.example.test', 4000)]);
    const out = path.join(dir, 'private', 'layer.json');
    const said: string[] = [];
    const summary = await traceFolder(
      { logs: path.join(dir, 'logs'), out, titles: ['Dusty Hollow', 'Windy Ledge'] },
      (line) => said.push(line),
    );
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('connections seen by target');
    expect(JSON.parse(said[0].slice(said[0].indexOf('{')))).toEqual({
      'dsl-mud.org:4000': 2,
      'simulacrum.example.test:4000': 1,
    });
    expect(summary.days).toBe(2);

    const layer = JSON.parse(await readFile(out, 'utf8')) as { v: number; map: MapFile };
    expect(layer.v).toBe(1);
    expect(validateMapFile(layer.map).ok).toBe(true);
    const titles = layer.map.continents[0].areas[0].subzones[0].rooms.map((r) => r.title);
    // the road is outside the region and is kept because a move joins it to the hollow; the test server's walk adds nothing
    expect(titles).toEqual(['Dusty Hollow', 'Sandy Road', 'Windy Ledge']);

    const report = JSON.parse(await readFile(reportPath(out), 'utf8')) as RegionTraceReport;
    expect(report.world).toBe('dsl');
    expect(report.trace).toEqual({ views: 10, regionViews: 6, steps: 8 });
    expect(report.nodes.map((n) => [n.title, n.region, n.views])).toEqual([
      ['Dusty Hollow', true, 4],
      ['Sandy Road', false, 4],
      ['Windy Ledge', true, 2],
    ]);
    const east = report.edges.find((e) => e.fromTitle === 'Dusty Hollow' && e.dir === 'E');
    expect(east?.targets).toEqual([expect.objectContaining({ toTitle: 'Windy Ledge', count: 2, days: 2 })]);
    // titles and numbers only: no description and no character name reach the report
    const text = await readFile(reportPath(out), 'utf8');
    expect(text).not.toContain('Sand drifts here');
    expect(text).not.toContain('Quartz');
  });

  it('counts by the room data alone when asked, and says no more than titles and numbers in the report of the path method', async () => {
    await day('2026-12-10', walkOf(T0));
    const out = path.join(dir, 'views.json');
    const views = await traceFolder({
      logs: path.join(dir, 'logs'),
      out,
      titles: ['Dusty Hollow', 'Windy Ledge'],
      method: 'views',
    });
    expect(views.trace.detail).toBeUndefined();
    expect(JSON.parse(await readFile(reportPath(out), 'utf8'))).not.toHaveProperty('detail');
    const path2 = path.join(dir, 'path.json');
    await traceFolder({ logs: path.join(dir, 'logs'), out: path2, titles: ['Dusty Hollow', 'Windy Ledge'] });
    const report = JSON.parse(await readFile(reportPath(path2), 'utf8')) as RegionTraceReport;
    expect(report.detail).toMatchObject({ typed: 4, refused: 0, stretches: 1, pictures: 1 });
  });

  it('makes a layer add-area builds an area from, with the moves it counted', async () => {
    await day('2026-12-10', walkOf(T0));
    const out = path.join(dir, 'layer.json');
    await traceFolder({ logs: path.join(dir, 'logs'), out, titles: ['Dusty Hollow', 'Windy Ledge'] });
    const layer = JSON.parse(await readFile(out, 'utf8')) as { map: MapFile };
    // the map already has the road the walk starts from: that is what tells add-area which continent the area belongs to
    const road: Room = {
      id: 'p1',
      title: 'Sandy Road',
      sector: 'desert',
      description: 'A worn road.',
      exits: {},
      sources: [],
    };
    const published: MapFile = {
      version: 1,
      continents: [
        {
          id: 'c1',
          name: 'World',
          areas: [
            {
              id: 'a1',
              name: 'Roads',
              placement: null,
              subzones: [{ id: 's1', name: 'Main', kind: 'consistent', rooms: [road] }],
            },
          ],
        },
      ],
      links: [],
    };
    const result = addAreaFromWalk(published, layer.map, {
      startTitle: 'Dusty Hollow',
      areaId: 'dusty',
      areaName: 'Dusty',
    });
    expect(result.ok ? 'ok' : result.reason).toBe('ok');
    if (!result.ok) return;
    expect(result.report.rooms.map((r) => r.title).sort()).toEqual(['Dusty Hollow', 'Windy Ledge']);
    // the walk from the road east into the hollow became an exit of the published road
    expect(result.report.entries).toEqual([expect.objectContaining({ from: 'p1', dir: 'E' })]);
  });

  it('keeps to the days asked for', async () => {
    await day('2026-12-09', walkOf(T0 - DAY_MS));
    await day('2026-12-10', walkOf(T0));
    const summary = await traceFolder({
      logs: path.join(dir, 'logs'),
      out: path.join(dir, 'l.json'),
      titles: ['Dusty Hollow'],
      from: '2026-12-10',
    });
    expect(summary.days).toBe(1);
    const none = await traceFolder({
      logs: path.join(dir, 'logs'),
      out: path.join(dir, 'l2.json'),
      titles: ['Dusty Hollow'],
      to: '2026-12-08',
    });
    expect(none.days).toBe(0);
    expect(none.trace.nodes).toEqual([]);
  });

  it('runs from the command line: the summary on success, usage on help or a bad argument, and the reason on a failure', async () => {
    await day('2026-12-10', walkOf(T0));
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (l: string) => out.push(l), err: (l: string) => err.push(l) };
    const layer = path.join(dir, 'cli.json');
    expect(
      await runRegionTraceCli(['--logs', path.join(dir, 'logs'), '--out', layer, '--title', 'Dusty Hollow'], io),
    ).toBe(0);
    expect(out.at(-1)).toContain('"typed":4');
    expect(out.at(-2)).toMatch(
      /traced 4 move\(s\) between 3 room\(s\) \(1 of the region\) from 2 view\(s\) of the region in 1 day file\(s\)/,
    );
    out.length = 0;
    expect(
      await runRegionTraceCli(
        ['--logs', path.join(dir, 'logs'), '--out', layer, '--title', 'Dusty Hollow', '--method', 'views'],
        io,
      ),
    ).toBe(0);
    expect(out.some((l) => l.startsWith('counts:'))).toBe(false);
    out.length = 0;
    expect(await runRegionTraceCli(['--help'], io)).toBe(0);
    expect(out[0]).toContain('usage: audit:region-trace');
    expect(await runRegionTraceCli(['--logs', 'x'], io)).toBe(2);
    expect(err.at(-1)).toContain('--logs and --out are required');
    err.length = 0;
    expect(
      await runRegionTraceCli(['--logs', path.join(dir, 'missing'), '--out', layer, '--title', 'Dusty Hollow'], io),
    ).toBe(1);
    expect(err[0]).toContain('audit:region-trace failed:');
  });
});
