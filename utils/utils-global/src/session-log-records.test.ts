import { readFileSync } from 'node:fs';
import path from 'node:path';

import * as records from './session-log-records.js';

type RecordCase = { name: string; builder: string; args: unknown[]; expectedLine: string };
type BytesCase = { name: string; text: string; bytes: number };
type TimestampCase = { ms: number; iso: string };

const cases = JSON.parse(readFileSync(path.join(__dirname, 'session-log-records.cases.json'), 'utf8')) as {
  records: RecordCase[];
  recordBytes: BytesCase[];
  timestamps: TimestampCase[];
};

const builders: Record<string, (...args: never[]) => records.SessionLogRecord> = {
  buildRawRecord: records.buildRawRecord as never,
  buildInputRecord: records.buildInputRecord as never,
  buildConnectRecord: records.buildConnectRecord as never,
  buildSessionStartRecord: records.buildSessionStartRecord as never,
  buildSessionEndRecord: records.buildSessionEndRecord as never,
};

describe('session log records (shared cases)', () => {
  it.each(cases.records)('$name', ({ builder, args, expectedLine }) => {
    const build = builders[builder];
    expect(build).toBeDefined();
    const line = records.toJsonlLine(build(...(args as never[])));
    expect(line).toBe(expectedLine);
  });

  it.each(cases.recordBytes)('recordBytes: $name', ({ text, bytes }) => {
    expect(records.recordBytes(text)).toBe(bytes);
  });

  it.each(cases.timestamps)('toIsoTimestamp($ms)', ({ ms, iso }) => {
    expect(records.toIsoTimestamp(ms)).toBe(iso);
  });
});

describe('session log records (behaviour)', () => {
  const AT = '2026-12-15T10:00:00.000Z';

  it('every line ends in one newline and is one JSON object (C8)', () => {
    const line = records.toJsonlLine(records.buildRawRecord('a\nb', AT));
    expect(line.endsWith('}\n')).toBe(true);
    expect(line.slice(0, -1)).not.toContain('\n');
    expect(JSON.parse(line)).toEqual({
      type: 'game:remote-server:raw',
      subtype: 'raw',
      level: 'debug',
      timestamp: AT,
      payload: { type: 'raw', data: 'a\nb' },
    });
  });

  it('writes the fields in the server order: type, subtype, level, timestamp, payload', () => {
    expect(Object.keys(records.buildInputRecord('x', AT))).toEqual(['type', 'subtype', 'level', 'timestamp', 'payload']);
  });

  it('gives ANSI, BEL and OSC text back byte for byte after a parse (C8, C9)', () => {
    const text = '\u001b[1;31mRed\u001b[0m \u0007 \u001b]0;Title\u0007 tail\r\n';
    const parsed = JSON.parse(records.toJsonlLine(records.buildRawRecord(text, AT))) as { payload: { data: string } };
    expect(parsed.payload.data).toBe(text);
  });

  it('gives a typed command back through the double JSON of the server shape', () => {
    const parsed = JSON.parse(records.toJsonlLine(records.buildInputRecord('say "hi" \\ end', AT))) as {
      payload: string;
    };
    expect(JSON.parse(parsed.payload)).toEqual({ type: 'data', data: 'say "hi" \\ end' });
  });

  it('counts the bytes of a real line as its UTF-8 length', () => {
    const line = records.toJsonlLine(records.buildRawRecord('héllo ✓ 😀', AT));
    expect(records.recordBytes(line)).toBe(Buffer.byteLength(line, 'utf8'));
  });
});
