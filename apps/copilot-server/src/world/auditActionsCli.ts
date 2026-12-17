import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ActionRecorder, type RecorderCounters } from './actionRecorder.js';
import { findLogFiles } from './replayCli.js';

const USAGE = `usage: audit:actions --logs <game-server log folder> --out <steps file> [--from YYYY-MM-DD] [--to YYYY-MM-DD]

Records what a player did on the DSL from the game-server jsonl logs (OFFLINE: nothing connects to any game) into <steps file>, one JSON step per line
(command, the room before and after, the lines the game printed, world "dsl"). Only connections to the DSL's own port are used, nothing typed before the
login is kept, and the character's name is replaced by <name>. The steps are what the auditing replay sends to the Simulacrum (docs/copilot/auditing.md).`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface AuditActionsArgs {
  logs: string;
  out: string;
  from?: string;
  to?: string;
}

export function parseAuditActionsArgs(argv: readonly string[]): AuditActionsArgs | { error: string } | { help: true } {
  if (argv.includes('--help') || argv.includes('-h')) return { help: true };
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]!;
    if (!['--logs', '--out', '--from', '--to'].includes(flag)) return { error: `unknown argument ${flag}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: `${flag} needs a value` };
    values.set(flag, value);
  }
  const logs = values.get('--logs');
  const out = values.get('--out');
  if (logs === undefined || out === undefined) return { error: '--logs and --out are required' };
  for (const flag of ['--from', '--to']) {
    const day = values.get(flag);
    if (day !== undefined && !DAY.test(day)) return { error: `${flag} must be a day like 2026-12-10` };
  }
  const args: AuditActionsArgs = { logs, out };
  const from = values.get('--from');
  const to = values.get('--to');
  if (from !== undefined) args.from = from;
  if (to !== undefined) args.to = to;
  return args;
}

export interface AuditActionsSummary {
  days: number;
  steps: number;
  counters: RecorderCounters;
}

/** Reads the chosen days oldest first through ONE recorder (a connection can span two files) and writes the steps. */
export async function recordFolder(args: AuditActionsArgs): Promise<AuditActionsSummary> {
  const files = (await findLogFiles(args.logs)).filter((f) => (args.from === undefined || f.day >= args.from) && (args.to === undefined || f.day <= args.to));
  const recorder = new ActionRecorder();
  for (const { file } of files) {
    const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of lines) await recorder.line(line);
  }
  await recorder.finish();
  await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  await writeFile(args.out, recorder.steps.map((s) => JSON.stringify(s)).join('\n') + (recorder.steps.length > 0 ? '\n' : ''), 'utf8');
  return { days: files.length, steps: recorder.steps.length, counters: recorder.counters };
}

export async function runAuditActionsCli(argv: readonly string[], io: { out: (line: string) => void; err: (line: string) => void }): Promise<number> {
  const args = parseAuditActionsArgs(argv);
  if ('help' in args) {
    io.out(USAGE);
    return 0;
  }
  if ('error' in args) {
    io.err(`${args.error}\n${USAGE}`);
    return 2;
  }
  try {
    const summary = await recordFolder(args);
    io.out(`recorded ${summary.steps} step(s) from ${summary.counters.recorded} DSL connection(s) in ${summary.days} day file(s) into ${args.out}`);
    return 0;
  } catch (error) {
    io.err(`audit:actions failed: ${(error as Error).message}`);
    return 1;
  }
}
