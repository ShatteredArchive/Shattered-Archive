import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { Replay, type ReplayCounters } from './replay.js';
import { findLogFiles } from './replayCli.js';
import { PathTracer } from './pathTrace.js';
import { RegionTracer, type RegionTrace } from './regionTrace.js';

const USAGE = `usage: audit:region-trace --logs <game-server log folder> --out <layer file> --title <room title> [--title <room title>]... [--method path|views] [--from YYYY-MM-DD] [--to YYYY-MM-DD]

Counts the compass moves between the rooms of a region, from the game-server jsonl logs (OFFLINE: nothing connects to any game), and writes them as a walked
layer (<layer file>, the shape \`replay:world\` writes, so \`add-area.mjs --walked\` reads it) plus a report beside it (<layer file>.report.json: titles and numbers
only). With --method path (the default) a room is told apart by where it lies on the walked paths: the moves typed and the room texts printed after each (a corridor of look-alike rooms is as many rooms as moves, a refused move is not a move, a gate or portal breaks the walk), and walks are joined where at least two different rooms lie in the same places. With --method views a room is told apart by its title, exits and description only, so look-alike rooms are one node. The rooms asked for
by --title and the rooms a move joins them to are kept; nothing else. Only connections to the DSL's own port are used. The layer holds room descriptions: keep it
outside the repository.`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface RegionTraceArgs {
  logs: string;
  out: string;
  titles: string[];
  from?: string;
  to?: string;
  method?: 'path' | 'views';
}

export function parseRegionTraceArgs(argv: readonly string[]): RegionTraceArgs | { error: string } | { help: true } {
  if (argv.includes('--help') || argv.includes('-h')) return { help: true };
  const values = new Map<string, string>();
  const titles: string[] = [];
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]!;
    if (!['--logs', '--out', '--title', '--from', '--to', '--method'].includes(flag))
      return { error: `unknown argument ${flag}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: `${flag} needs a value` };
    if (flag === '--title') titles.push(value);
    else values.set(flag, value);
  }
  const logs = values.get('--logs');
  const out = values.get('--out');
  if (logs === undefined || out === undefined) return { error: '--logs and --out are required' };
  if (titles.length === 0) return { error: 'at least one --title is required' };
  for (const flag of ['--from', '--to']) {
    const day = values.get(flag);
    if (day !== undefined && !DAY.test(day)) return { error: `${flag} must be a day like 2026-12-10` };
  }
  const method = values.get('--method');
  if (method !== undefined && method !== 'path' && method !== 'views')
    return { error: '--method must be path or views' };
  const args: RegionTraceArgs = { logs, out, titles };
  if (method !== undefined) args.method = method;
  const from = values.get('--from');
  const to = values.get('--to');
  if (from !== undefined) args.from = from;
  if (to !== undefined) args.to = to;
  return args;
}

/** The report beside the layer: no description, no line of text. */
export interface RegionTraceReport {
  version: 1;
  world: 'dsl';
  titles: string[];
  counters: ReplayCounters;
  trace: RegionTrace['counters'];
  /** What the path tracer counted: moves typed, refused, rooms passed through, pictures joined. */
  detail?: Record<string, number>;
  nodes: RegionTrace['nodes'];
  edges: {
    from: string;
    fromTitle: string;
    dir: string;
    targets: { to: string; toTitle: string; count: number; days: number }[];
  }[];
}

export interface RegionTraceSummary {
  days: number;
  trace: RegionTrace;
  counters: ReplayCounters;
  reportFile: string;
}

/** The report file that goes with a layer file. */
export function reportPath(out: string): string {
  return out.replace(/\.json$/i, '') + '.report.json';
}

/** Reads the chosen days oldest first through ONE tracer (a connection can span two files) and writes the layer and its report. */
export async function traceFolder(
  args: RegionTraceArgs,
  say: (line: string) => void = () => undefined,
): Promise<RegionTraceSummary> {
  const files = (await findLogFiles(args.logs)).filter(
    (f) => (args.from === undefined || f.day >= args.from) && (args.to === undefined || f.day <= args.to),
  );
  const tracer = args.method === 'views' ? new RegionTracer(args.titles) : new PathTracer(args.titles);
  const replay = new Replay({ memory: tracer });
  for (const { file } of files) {
    const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of lines) await replay.line(line);
    await replay.drain();
  }
  say(`connections seen by target: ${JSON.stringify(replay.counters.connections)}`);
  const trace = tracer.result();
  const titleOf = new Map(trace.nodes.map((n) => [n.id, n.title]));
  const report: RegionTraceReport = {
    version: 1,
    world: 'dsl',
    titles: args.titles,
    counters: replay.counters,
    trace: trace.counters,
    ...(trace.detail === undefined ? {} : { detail: trace.detail }),
    nodes: trace.nodes,
    edges: trace.edges.map((e) => ({
      from: e.from,
      fromTitle: titleOf.get(e.from) as string,
      dir: e.dir,
      targets: e.targets.map((t) => ({ ...t, toTitle: titleOf.get(t.to) as string })),
    })),
  };
  await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  await writeFile(args.out, JSON.stringify({ v: 1, map: trace.map }), 'utf8');
  const reportFile = reportPath(args.out);
  await writeFile(reportFile, JSON.stringify(report, null, 2) + '\n', 'utf8');
  return { days: files.length, trace, counters: replay.counters, reportFile };
}

export async function runRegionTraceCli(
  argv: readonly string[],
  io: { out: (line: string) => void; err: (line: string) => void },
): Promise<number> {
  const args = parseRegionTraceArgs(argv);
  if ('help' in args) {
    io.out(USAGE);
    return 0;
  }
  if ('error' in args) {
    io.err(`${args.error}\n${USAGE}`);
    return 2;
  }
  try {
    const summary = await traceFolder(args, io.out);
    const rooms = summary.trace.nodes.length;
    const inside = summary.trace.nodes.filter((n) => n.region).length;
    io.out(
      `traced ${summary.trace.counters.steps} move(s) between ${rooms} room(s) (${inside} of the region) from ${summary.trace.counters.regionViews} view(s) of the region in ${summary.days} day file(s) into ${args.out} and ${summary.reportFile}`,
    );
    if (summary.trace.detail !== undefined) io.out(`counts: ${JSON.stringify(summary.trace.detail)}`);
    return 0;
  } catch (error) {
    io.err(`audit:region-trace failed: ${(error as Error).message}`);
    return 1;
  }
}
