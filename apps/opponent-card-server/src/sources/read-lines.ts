// A log file as clean lines: no colour codes, bells, carriage returns, arena room prefix or damage note, and no blank lines.
// A last line with no newline is left out: the file may still be being written, and it is read again when it changes.

import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { stripAnsi } from '@shatteredarchive/combat-text';
import type { LogKind } from './list-files.js';

const ARENA_PREFIX_RE = /^\[ [^\]]+ \] /;

/** Some logs end a hit with what it was worth, "(50.5 damage)", which would read as part of the target's name. */
const DAMAGE_NOTE_RE = /\s*\(\d+(?:\.\d+)? damage\)$/;

export function cleanLine(raw: string): string {
  return stripAnsi(raw).replace(/[\x07\r]/g, '').trim().replace(ARENA_PREFIX_RE, '').replace(DAMAGE_NOTE_RE, '');
}

/** Splits a stream of chunks that may break anywhere into the whole lines it holds. */
export class LineJoiner {
  private rest = '';

  constructor(clean: (raw: string) => string = cleanLine) {
    this.clean = clean;
  }

  private readonly clean: (raw: string) => string;

  push(chunk: string): string[] {
    const parts = (this.rest + chunk).split('\n');
    this.rest = parts.pop()!;
    return parts.map((part) => this.clean(part)).filter((line) => line !== '');
  }
}

export interface ReadStats {
  /** Server-log records that could not be parsed. */
  badRecords: number;
}

/** The game text of one server-log record, or null for any other record. Throws on a record that is not JSON. */
function gameText(record: string): string | null {
  if (!record.includes('"game:remote-server:raw"')) return null;
  const data = (JSON.parse(record) as { payload?: { data?: unknown } }).payload?.data;
  return typeof data === 'string' ? data : null;
}

export async function readLogLines(
  file: string,
  kind: LogKind,
  onLine: (line: string) => void,
  stats: ReadStats,
): Promise<void> {
  // arena lines keep their colour codes: the name colours are what is read
  const joiner = new LineJoiner(kind === 'arena' ? (raw) => raw.replace(/\r/g, '') : cleanLine);
  const take = (chunk: string) => joiner.push(chunk).forEach(onLine);
  const stream = createReadStream(file, { encoding: 'utf8' });
  if (kind === 'text') {
    for await (const chunk of stream) take(chunk as string);
    return;
  }
  for await (const record of createInterface({ input: stream, crlfDelay: Infinity })) {
    try {
      const text = gameText(record);
      if (text !== null) take(text);
    } catch {
      stats.badRecords++;
    }
  }
}
