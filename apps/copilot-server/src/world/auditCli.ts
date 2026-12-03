import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { gunzipSync } from 'node:zlib';
import { createRoomAudit, mergeSlices, type MapFile, type RoomAuditState } from '@shatteredarchive/shattered-maps-core';
import { findLogFiles } from './replayCli.js';
import { WORLD_TARGETS } from './worlds.js';

const USAGE = `usage: audit:rooms --logs <game-server log folder> --map <audited map folder> --out <audit file> [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--restart]

Reads the game-server jsonl logs, oldest day first, and keeps for every room of the published map what the DSL game last showed of it and each
description seen before (<audit file>, saved after every day, so a run can be stopped and started again: days already done are skipped unless
--restart). Only the DSL's own connections are read. The audit file holds game text and stays on this machine; apply-audit.mjs turns it into
map changes.`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface AuditArgs {
  logs: string;
  map: string;
  out: string;
  from?: string;
  to?: string;
  restart: boolean;
}

export function parseAuditArgs(argv: readonly string[]): AuditArgs | { error: string } {
  const values = new Map<string, string>();
  let restart = false;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--') continue;
    if (flag === '--restart') {
      restart = true;
      continue;
    }
    if (!['--logs', '--map', '--out', '--from', '--to'].includes(flag)) return { error: `unknown argument ${flag}` };
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) return { error: `${flag} needs a value` };
    values.set(flag, value);
    i += 1;
  }
  const logs = values.get('--logs');
  const map = values.get('--map');
  const out = values.get('--out');
  if (logs === undefined || map === undefined || out === undefined) return { error: '--logs, --map and --out are required' };
  for (const flag of ['--from', '--to']) {
    const day = values.get(flag);
    if (day !== undefined && !DAY.test(day)) return { error: `${flag} must be a day like 2026-07-03` };
  }
  const from = values.get('--from');
  const to = values.get('--to');
  return { logs, map, out, restart, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}

/** The published slices of a folder as one map; refused unless the folder says it is the audited layer. */
export async function readPublishedMap(folder: string): Promise<MapFile> {
  const manifest = JSON.parse(await readFile(path.join(folder, 'manifest.json'), 'utf8')) as { status?: string; areas: { file: string }[] };
  if (manifest.status !== 'audited') throw new Error(`${folder} is not an audited layer`);
  const slices: MapFile[] = [];
  for (const area of manifest.areas) slices.push(JSON.parse(gunzipSync(await readFile(path.join(folder, area.file))).toString('utf8')) as MapFile);
  return mergeSlices(slices);
}

interface Saved {
  version: 1;
  lastDay: string | null;
  days: number;
  audit: RoomAuditState;
}

async function readSaved(file: string): Promise<Saved | undefined> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as Saved;
    return parsed.version === 1 ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export interface AuditSummary {
  daysDone: number;
  daysSkipped: number;
  lastDay: string | null;
  rooms: number;
  sureViews: number;
  renamedViews: number;
  /** Views whose text belongs to another room: ignored. */
  ignoredViews: number;
  roomsWithHistory: number;
}

export async function auditFolder(args: AuditArgs, say: (line: string) => void): Promise<AuditSummary> {
  const map = await readPublishedMap(args.map);
  const files = (await findLogFiles(args.logs)).filter((f) => (args.from === undefined || f.day >= args.from) && (args.to === undefined || f.day <= args.to));
  const saved = args.restart ? undefined : await readSaved(args.out);
  // one audit for the whole run: a connection that spans two files is one connection
  const audit = createRoomAudit(map, { targets: WORLD_TARGETS.dsl, ...(saved ? { state: saved.audit } : {}) });
  let lastDay = saved?.lastDay ?? null;
  let daysDone = saved?.days ?? 0;
  let daysSkipped = 0;
  await mkdir(path.dirname(args.out), { recursive: true });

  for (let i = 0; i < files.length; i += 1) {
    const { day, file } = files[i];
    if (saved && saved.lastDay !== null && day <= saved.lastDay) {
      daysSkipped += 1;
      continue;
    }
    const started = Date.now();
    // a line still being written is not read: the audit counts it as unreadable and moves on
    const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const line of lines) audit.line(line);
    if (files[i + 1]?.day === day) continue; // the day is done when its last file is
    daysDone += 1;
    lastDay = day;
    const state = audit.state();
    await writeFile(args.out, JSON.stringify({ version: 1, lastDay, days: daysDone, audit: state } satisfies Saved), 'utf8');
    say(`${day} rooms=${Object.keys(state.rooms).length} views=${state.sure + state.renamed} ${Math.round((Date.now() - started) / 100) / 10}s`);
  }

  const state = audit.state();
  const rooms = Object.values(state.rooms);
  return {
    daysDone,
    daysSkipped,
    lastDay,
    rooms: rooms.length,
    sureViews: state.sure,
    renamedViews: state.renamed,
    ignoredViews: state.elsewhere ?? 0,
    roomsWithHistory: rooms.filter((r) => r.descriptions.length > 1).length,
  };
}

/** The command line. Returns the exit code. */
export async function runAuditCli(argv: readonly string[], io: { out: (line: string) => void; err: (line: string) => void }): Promise<number> {
  if (argv.includes('--help')) {
    io.out(USAGE);
    return 0;
  }
  const args = parseAuditArgs(argv);
  if ('error' in args) {
    io.err(`${args.error}\n${USAGE}`);
    return 2;
  }
  try {
    io.out(JSON.stringify(await auditFolder(args, io.out), null, 2));
    return 0;
  } catch (error) {
    io.err(`audit stopped: ${(error as Error).message}`);
    return 1;
  }
}
