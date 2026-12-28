import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inputLine, loginLine, viewJsonl } from '../testing/worldFixtures';
import { countFolder, parseTypedExitsArgs, runTypedExitsCli, type TypedExitsFile } from './typedExitsCli';

const T0 = Date.parse('2026-12-10T13:00:00Z');
const DAY_MS = 86_400_000;
const connectLine = (at: number): string =>
  JSON.stringify({
    type: 'game:remote-server:connect',
    subtype: '',
    level: 'info',
    timestamp: new Date(at).toISOString(),
    payload: { host: 'dsl-mud.org', port: 4000 },
  });

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'typed-exits-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function day(name: string, lines: string[]): Promise<void> {
  const folder = path.join(dir, 'logs', name.slice(0, 4), name.slice(5, 7), name.slice(8, 10));
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, `server.log-${name}.jsonl`), lines.join('\n') + '\n', 'utf8');
}

const peak = (at: number): string[] =>
  viewJsonl(at, { title: 'Beneath the Peak', gmcpExits: ['N', 'S'], exitWords: ['north', 'south'] });
const storm = (at: number): string[] =>
  viewJsonl(at, {
    title: 'Inside the Storm',
    gmcpExits: ['N', 'E', 'S', 'W'],
    exitWords: ['north', 'east', 'south', 'west'],
  });
/** The login, the peak, a typed command, the storm: the lines of a file. */
const visit = (at: number, command: string): string[] => [
  connectLine(at),
  loginLine(at + 1, 'Quartz-X'),
  ...peak(at + 2),
  inputLine(at + 3, command),
  ...storm(at + 4),
];

describe('parseTypedExitsArgs', () => {
  it('reads the folders and the day range', () => {
    expect(parseTypedExitsArgs(['--logs', 'l', '--out', 'o', '--from', '2026-12-01', '--to', '2026-12-10'])).toEqual({
      logs: 'l',
      out: 'o',
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(parseTypedExitsArgs(['--logs', 'l', '--out', 'o'])).toEqual({ logs: 'l', out: 'o' });
  });

  it('refuses a missing folder, an unknown flag, a missing value and a bad day, and answers help', () => {
    expect(parseTypedExitsArgs(['--out', 'o'])).toEqual({ error: '--logs and --out are required' });
    expect(parseTypedExitsArgs(['--bogus', 'x'])).toEqual({ error: 'unknown argument --bogus' });
    expect(parseTypedExitsArgs(['--logs'])).toEqual({ error: '--logs needs a value' });
    expect(parseTypedExitsArgs(['--logs', '--out'])).toEqual({ error: '--logs needs a value' });
    expect(parseTypedExitsArgs(['--logs', 'l', '--out', 'o', '--to', 'soon'])).toEqual({
      error: '--to must be a day like 2026-12-10',
    });
    expect(parseTypedExitsArgs(['--help'])).toEqual({ help: true });
  });
});

describe('countFolder and the CLI: from the jsonl files to the counts file (E11)', () => {
  it('carries a typed command through every stage into the file, prints the connections first, and writes no name', async () => {
    // the play day is the day of the record's time, the file name only says which files to read
    await day('2026-12-09', visit(T0 - DAY_MS, 'enter storm'));
    await day('2026-12-10', visit(T0, 'enter sto'));
    await day('2026-12-11', visit(T0 + DAY_MS, 'enter storm'));
    const out = path.join(dir, 'counts', 'typed-exits.json');
    const said: string[] = [];

    const summary = await countFolder({ logs: path.join(dir, 'logs'), out, to: '2026-12-10' }, (line) =>
      said.push(line),
    );

    expect(said).toEqual(['connections seen by target: {"dsl-mud.org:4000":2}']);
    expect(summary).toMatchObject({ days: 2, counters: { counted: 2 } });
    const file = JSON.parse(await readFile(out, 'utf8')) as TypedExitsFile;
    expect(file).toMatchObject({ version: 1, world: 'dsl' });
    expect(file.exits).toEqual([
      {
        from: 'Beneath the Peak',
        to: 'Inside the Storm',
        command: 'enter storm',
        count: 2,
        days: 2,
        firstDay: '2026-12-09',
        lastMonth: '2026-12',
        variants: [
          { command: 'enter sto', count: 1 },
          { command: 'enter storm', count: 1 },
        ],
        meetsThreshold: false,
      },
    ]);
    expect(await readFile(out, 'utf8')).not.toContain('Quartz-X');
  });

  it('honours --from and writes an empty list when nothing was counted', async () => {
    await day('2026-12-09', visit(T0, 'enter storm'));
    const out = path.join(dir, 'none.json');
    const summary = await countFolder({ logs: path.join(dir, 'logs'), out, from: '2026-12-10' });
    expect(summary).toMatchObject({ days: 0, exits: [] });
    expect((JSON.parse(await readFile(out, 'utf8')) as TypedExitsFile).exits).toEqual([]);
  });

  it('prints the summary and exits 0, prints help, and exits 2 on bad arguments', async () => {
    await day('2026-12-09', visit(T0, 'enter storm'));
    const said: string[] = [];
    const io = { out: (l: string) => said.push(l), err: (l: string) => said.push(`ERR ${l}`) };
    const out = path.join(dir, 'cli.json');
    expect(await runTypedExitsCli(['--logs', path.join(dir, 'logs'), '--out', out], io)).toBe(0);
    expect(said[0]).toContain('connections seen by target');
    expect(said[1]).toBe(
      `counted 1 typed exit(s) (0 seen often enough to publish) from 1 DSL connection(s) in 1 day file(s) into ${out}`,
    );
    expect(await runTypedExitsCli(['--help'], io)).toBe(0);
    expect(said[2]).toContain('usage: audit:typed-exits');
    expect(await runTypedExitsCli(['--out', 'x'], io)).toBe(2);
    expect(said[3]).toContain('ERR --logs and --out are required');
  });

  it('exits 1 with the reason when the log folder cannot be read', async () => {
    const said: string[] = [];
    const code = await runTypedExitsCli(['--logs', path.join(dir, 'missing'), '--out', path.join(dir, 'o.json')], {
      out: () => undefined,
      err: (l) => said.push(l),
    });
    expect(code).toBe(1);
    expect(said[0]).toContain('audit:typed-exits failed:');
  });
});
