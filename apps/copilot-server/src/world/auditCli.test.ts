import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { auditFolder, parseAuditArgs, readPublishedMap, runAuditCli, type AuditArgs } from './auditCli.js';

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'audit-cli-'));
  const map = path.join(root, 'map');
  mkdirSync(map);
  const slice = {
    version: 1,
    continents: [{ id: 'c', name: 'C', areas: [{ id: 'a', name: 'A', placement: null, subzones: [{ id: 's', name: 'Main', kind: 'consistent', rooms: [{ id: 'hall', title: 'Hall', exits: {}, sources: [], description: 'A hall.' }] }] }] }],
    links: [],
  };
  writeFileSync(path.join(map, 'a.json.gz'), gzipSync(JSON.stringify(slice)));
  writeFileSync(path.join(map, 'manifest.json'), JSON.stringify({ status: 'audited', areas: [{ file: 'a.json.gz' }] }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const record = (type: string, at: string, payload: unknown): string => JSON.stringify({ type, timestamp: at, payload });
/** A day's log: a connection to `host`, one printed room and its room data, and a last line cut short. */
function log(day: string, folder: string, description: string, host = 'dsl-mud.org'): void {
  const at = `${day}T10:00:00.000Z`;
  mkdirSync(path.join(root, 'logs', folder), { recursive: true });
  const lines = [
    record('game:remote-server:connect', at, { host, port: 4000 }),
    record('game:remote-server:raw', at, { data: `Hall\n${description}\n[Exits: none]\n` }),
    record('game:remote-server:gmcp', at, { data: 'room_data {"room":"Hall","sector":"city","exits":[]}' }),
    '{"type":"game:remote-ser',
  ];
  writeFileSync(path.join(root, 'logs', folder, `server.log-${day}.jsonl`), lines.join('\n'));
  writeFileSync(path.join(root, 'logs', folder, `server.log-${day}.log`), 'the plain twin is never read');
}

const args = (extra: Partial<AuditArgs> = {}): AuditArgs => ({ logs: path.join(root, 'logs'), map: path.join(root, 'map'), out: path.join(root, 'out', 'audit.json'), restart: false, ...extra });
const saved = () => JSON.parse(readFileSync(args().out, 'utf8'));

describe('parseAuditArgs', () => {
  it('needs the three paths and reads the options', () => {
    expect(parseAuditArgs(['--', '--logs', 'l', '--map', 'm', '--out', 'o', '--from', '2026-01-01', '--to', '2026-02-01', '--restart'])).toEqual({ logs: 'l', map: 'm', out: 'o', from: '2026-01-01', to: '2026-02-01', restart: true });
    expect(parseAuditArgs(['--logs', 'l', '--map', 'm'])).toEqual({ error: '--logs, --map and --out are required' });
    expect(parseAuditArgs(['--nope'])).toEqual({ error: 'unknown argument --nope' });
    expect(parseAuditArgs(['--logs'])).toEqual({ error: '--logs needs a value' });
    expect(parseAuditArgs(['--logs', '--map'])).toEqual({ error: '--logs needs a value' });
    expect(parseAuditArgs(['--logs', 'l', '--map', 'm', '--out', 'o', '--from', 'x'])).toEqual({ error: '--from must be a day like 2026-07-03' });
  });
});

describe('auditFolder', () => {
  it('reads only DSL connections of the jsonl files, saves after each day and skips done days on the next run', async () => {
    log('2026-05-01', 'x', 'A hall.');
    log('2026-05-02', 'x', 'A hall, swept.');
    log('2026-05-02', 'y', 'A hall, swept.');
    log('2026-05-03', 'x', 'A sandbox hall.', 'localhost');
    const said: string[] = [];
    const first = await auditFolder(args({ to: '2026-05-01' }), (l) => said.push(l));
    expect(first).toMatchObject({ daysDone: 1, lastDay: '2026-05-01', rooms: 1, roomsWithHistory: 0 });
    const second = await auditFolder(args(), (l) => said.push(l));
    expect(second).toMatchObject({ daysDone: 3, daysSkipped: 1, lastDay: '2026-05-03', roomsWithHistory: 1 });
    expect(saved().audit.rooms.hall.descriptions.map((d: { text: string }) => d.text)).toEqual(['A hall.', 'A hall, swept.']);
    expect(said.filter((l) => l.startsWith('2026-05-02'))).toHaveLength(1); // two files, one day
    const again = await auditFolder(args({ restart: true, from: '2026-05-02' }), () => undefined);
    expect(again).toMatchObject({ daysDone: 2, daysSkipped: 0, roomsWithHistory: 0 });
  });

  it('starts over when the saved file is not an audit', async () => {
    log('2026-05-01', 'x', 'A hall.');
    mkdirSync(path.dirname(args().out), { recursive: true });
    writeFileSync(args().out, '{"version":2}');
    expect((await auditFolder(args(), () => undefined)).daysDone).toBe(1);
    writeFileSync(args().out, 'not json');
    expect((await auditFolder(args(), () => undefined)).daysDone).toBe(1);
  });

  it('resumes a saved audit from before ignored views were counted, and reports none', async () => {
    log('2026-05-01', 'x', 'A hall.');
    mkdirSync(path.dirname(args().out), { recursive: true });
    writeFileSync(args().out, JSON.stringify({ version: 1, lastDay: '2026-05-01', days: 1, audit: { rooms: {}, sure: 0, renamed: 0 } }));
    expect(await auditFolder(args(), () => undefined)).toMatchObject({ daysSkipped: 1, ignoredViews: 0 });
  });

  it('refuses a folder that is not the audited layer', async () => {
    writeFileSync(path.join(root, 'map', 'manifest.json'), JSON.stringify({ status: 'candidate', areas: [] }));
    await expect(readPublishedMap(path.join(root, 'map'))).rejects.toThrow('not an audited layer');
  });
});

describe('runAuditCli', () => {
  const run = async (argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const code = await runAuditCli(argv, { out: (l) => out.push(l), err: (l) => err.push(l) });
    return { code, out, err };
  };

  it('prints help, refuses bad arguments, reports a failure and prints the summary of a run', async () => {
    expect((await run(['--help'])).code).toBe(0);
    const bad = await run([]);
    expect(bad.code).toBe(2);
    expect(bad.err[0]).toContain('required');
    const failed = await run(['--logs', 'x', '--map', path.join(root, 'nowhere'), '--out', path.join(root, 'o.json')]);
    expect(failed.code).toBe(1);
    expect(failed.err[0]).toContain('audit stopped:');
    expect(existsSync(path.join(root, 'o.json'))).toBe(false);
    log('2026-05-01', 'x', 'A hall.');
    const done = await run(['--logs', args().logs, '--map', args().map, '--out', args().out]);
    expect(done.code).toBe(0);
    expect(JSON.parse(done.out.at(-1)!)).toMatchObject({ daysDone: 1, rooms: 1 });
  });
});
