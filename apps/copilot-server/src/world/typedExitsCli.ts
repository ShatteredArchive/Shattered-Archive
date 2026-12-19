import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { findLogFiles } from './replayCli.js';
import { TypedExitCounter, type TypedExit, type TypedExitCounters } from './typedExits.js';

const USAGE = `usage: audit:typed-exits --logs <game-server log folder> --out <counts file> [--from YYYY-MM-DD] [--to YYYY-MM-DD]

Counts the typed exits (\`enter tempest\` and its abbreviations) the DSL's players used, from the game-server jsonl logs (OFFLINE: nothing connects to any
game), into <counts file>: for each exit the room it was typed in, the room shown next, the longest command, how often, on how many days, the first day and the
last month. Only connections to the DSL's own port are used, nothing typed before the login counts, and the file holds room titles and numbers only: no character
name and no line of text. The connections seen are printed by target first, so a wrong target is seen before anything is used.`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface TypedExitsArgs {
  logs: string;
  out: string;
  from?: string;
  to?: string;
}

export function parseTypedExitsArgs(argv: readonly string[]): TypedExitsArgs | { error: string } | { help: true } {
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
  const args: TypedExitsArgs = { logs, out };
  const from = values.get('--from');
  const to = values.get('--to');
  if (from !== undefined) args.from = from;
  if (to !== undefined) args.to = to;
  return args;
}

export interface TypedExitsSummary {
  days: number;
  exits: TypedExit[];
  counters: TypedExitCounters;
}

/** The file written: a version, the world and the counts. */
export interface TypedExitsFile {
  version: 1;
  world: 'dsl';
  counters: TypedExitCounters;
  exits: TypedExit[];
}

/** Reads the chosen days oldest first through ONE counter (a connection can span two files) and writes the counts. */
export async function countFolder(
  args: TypedExitsArgs,
  say: (line: string) => void = () => undefined,
): Promise<TypedExitsSummary> {
  const files = (await findLogFiles(args.logs)).filter(
    (f) => (args.from === undefined || f.day >= args.from) && (args.to === undefined || f.day <= args.to),
  );
  const counter = new TypedExitCounter();
  for (const { file } of files) {
    const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of lines) await counter.line(line);
  }
  await counter.finish();
  const exits = counter.exits();
  say(`connections seen by target: ${JSON.stringify(counter.counters.connections)}`);
  await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  const file: TypedExitsFile = { version: 1, world: 'dsl', counters: counter.counters, exits };
  await writeFile(args.out, JSON.stringify(file, null, 2) + '\n', 'utf8');
  return { days: files.length, exits, counters: counter.counters };
}

export async function runTypedExitsCli(
  argv: readonly string[],
  io: { out: (line: string) => void; err: (line: string) => void },
): Promise<number> {
  const args = parseTypedExitsArgs(argv);
  if ('help' in args) {
    io.out(USAGE);
    return 0;
  }
  if ('error' in args) {
    io.err(`${args.error}\n${USAGE}`);
    return 2;
  }
  try {
    const summary = await countFolder(args, io.out);
    const ready = summary.exits.filter((e) => e.meetsThreshold).length;
    io.out(
      `counted ${summary.exits.length} typed exit(s) (${ready} seen often enough to publish) from ${summary.counters.counted} DSL connection(s) in ${summary.days} day file(s) into ${args.out}`,
    );
    return 0;
  } catch (error) {
    io.err(`audit:typed-exits failed: ${(error as Error).message}`);
    return 1;
  }
}
