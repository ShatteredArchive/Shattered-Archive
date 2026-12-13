import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inputLine, loginLine, rawLine } from '../testing/worldFixtures';
import { parseAuditActionsArgs, recordFolder, runAuditActionsCli } from './auditActionsCli';

const T0 = Date.parse('2026-12-10T13:00:00Z');
const connectLine = (at: number): string =>
  JSON.stringify({ type: 'game:remote-server:connect', subtype: '', level: 'info', timestamp: new Date(at).toISOString(), payload: { host: 'dsl-mud.org', port: 4000 } });

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'audit-actions-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function day(name: string, lines: string[]): Promise<void> {
  const folder = path.join(dir, 'logs', name.slice(0, 4), name.slice(5, 7), name.slice(8, 10));
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, `server.log-${name}.jsonl`), lines.join('\n') + '\n', 'utf8');
}

describe('parseAuditActionsArgs', () => {
  it('reads the folders and the day range', () => {
    expect(parseAuditActionsArgs(['--logs', 'l', '--out', 'o', '--from', '2026-12-01', '--to', '2026-12-10'])).toEqual({ logs: 'l', out: 'o', from: '2026-12-01', to: '2026-12-10' });
    expect(parseAuditActionsArgs(['--logs', 'l', '--out', 'o'])).toEqual({ logs: 'l', out: 'o' });
  });

  it('refuses a missing folder, an unknown flag, a missing value and a bad day, and answers help', () => {
    expect(parseAuditActionsArgs(['--out', 'o'])).toEqual({ error: '--logs and --out are required' });
    expect(parseAuditActionsArgs(['--bogus', 'x'])).toEqual({ error: 'unknown argument --bogus' });
    expect(parseAuditActionsArgs(['--logs'])).toEqual({ error: '--logs needs a value' });
    expect(parseAuditActionsArgs(['--logs', '--out'])).toEqual({ error: '--logs needs a value' });
    expect(parseAuditActionsArgs(['--logs', 'l', '--out', 'o', '--from', 'yesterday'])).toEqual({ error: '--from must be a day like 2026-12-10' });
    expect(parseAuditActionsArgs(['-h'])).toEqual({ help: true });
  });
});

describe('recordFolder and the CLI', () => {
  it('writes one JSON step per line from the chosen days, one connection spanning two files', async () => {
    await day('2026-12-09', [connectLine(T0), loginLine(T0 + 1, 'Quartz-X'), inputLine(T0 + 2, 'look')]);
    await day('2026-12-10', [inputLine(T0 + 3, 'score'), rawLine(T0 + 4, 'Level 5\r\n')]);
    await day('2026-12-11', [inputLine(T0 + 5, 'out-of-range-example')]);
    const out = path.join(dir, 'steps', 'steps.jsonl');

    const summary = await recordFolder({ logs: path.join(dir, 'logs'), out, to: '2026-12-10' });

    expect(summary).toMatchObject({ days: 2, steps: 2, counters: { recorded: 1 } });
    const written = (await readFile(out, 'utf8')).trim().split('\n').map((l) => JSON.parse(l) as { command: string; world: string });
    expect(written.map((s) => [s.command, s.world])).toEqual([['look', 'dsl'], ['score', 'dsl']]);
  });

  it('honours --from and writes an empty file when nothing was recorded', async () => {
    await day('2026-12-09', [connectLine(T0), loginLine(T0 + 1, 'Quartz-X'), inputLine(T0 + 2, 'look')]);
    const out = path.join(dir, 'none.jsonl');
    const summary = await recordFolder({ logs: path.join(dir, 'logs'), out, from: '2026-12-10' });
    expect(summary).toMatchObject({ days: 0, steps: 0 });
    expect(await readFile(out, 'utf8')).toBe('');
  });

  it('prints the summary and exits 0, prints help, and exits 2 on bad arguments', async () => {
    await day('2026-12-09', [connectLine(T0), loginLine(T0 + 1, 'Quartz-X'), inputLine(T0 + 2, 'look')]);
    const said: string[] = [];
    const io = { out: (l: string) => said.push(l), err: (l: string) => said.push(`ERR ${l}`) };
    const out = path.join(dir, 'cli.jsonl');
    expect(await runAuditActionsCli(['--logs', path.join(dir, 'logs'), '--out', out], io)).toBe(0);
    expect(said[0]).toBe(`recorded 1 step(s) from 1 DSL connection(s) in 1 day file(s) into ${out}`);
    expect(await runAuditActionsCli(['--help'], io)).toBe(0);
    expect(said[1]).toContain('usage: audit:actions');
    expect(await runAuditActionsCli(['--out', 'x'], io)).toBe(2);
    expect(said[2]).toContain('ERR --logs and --out are required');
  });

  it('exits 1 with the reason when the log folder cannot be read', async () => {
    const said: string[] = [];
    const code = await runAuditActionsCli(['--logs', path.join(dir, 'missing'), '--out', path.join(dir, 'o.jsonl')], { out: () => undefined, err: (l) => said.push(l) });
    expect(code).toBe(1);
    expect(said[0]).toContain('audit:actions failed:');
  });
});
