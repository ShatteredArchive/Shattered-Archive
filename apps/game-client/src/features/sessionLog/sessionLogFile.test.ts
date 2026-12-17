import { SESSION_FILE_MIME, buildSessionBlob, sessionFileName } from './sessionLogFile';
import { memorySessionLogStore, type SessionSummary } from './sessionLogStore';

const START = Date.parse('2026-12-15T10:05:09.000Z');

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe('sessionFileName', () => {
  it('is sa-session, the UTC start time, the host and the port', () => {
    expect(sessionFileName({ startedAt: START, host: 'mud.example.test', port: 4000 })).toBe(
      'sa-session-20261215-100509-mud.example.test-4000.jsonl',
    );
  });

  it('replaces every character a file system could reject (E9)', () => {
    const name = sessionFileName({ startedAt: START, host: 'a/b\\c:d*e?f"g<h>i|j k\u0000l\n', port: 4000 });
    expect(name).toBe('sa-session-20261215-100509-a_b_c_d_e_f_g_h_i_j_k_l_-4000.jsonl');
    expect(name).not.toMatch(/[\\/:*?"<>|\s\u0000-\u001f]/);
  });

  it('never lets a host become a path trick or empty', () => {
    expect(sessionFileName({ startedAt: START, host: '', port: 1 })).toContain('-unknown-1.jsonl');
    expect(sessionFileName({ startedAt: START, host: '..', port: 1 })).toContain('-unknown-1.jsonl');
    expect(sessionFileName({ startedAt: START, host: '.', port: 1 })).toContain('-unknown-1.jsonl');
  });

  it('keeps a very long host to a sane length', () => {
    const name = sessionFileName({ startedAt: START, host: 'h'.repeat(500), port: 1 });
    expect(name.length).toBeLessThan(120);
  });

  it('writes port 0 for an unknown or invalid port', () => {
    expect(sessionFileName({ startedAt: START, host: 'h', port: Number.NaN })).toContain('-h-0.jsonl');
    expect(sessionFileName({ startedAt: START, host: 'h', port: 0 })).toContain('-h-0.jsonl');
    expect(sessionFileName({ startedAt: START, host: 'h', port: 4000.9 })).toContain('-h-4000.jsonl');
  });
});

describe('buildSessionBlob', () => {
  const base: SessionSummary = {
    id: 's',
    host: 'h',
    port: 1,
    startedAt: START,
    lastWriteAt: START,
    records: 0,
    bytes: 0,
    startedMidConnection: false,
  };

  it('joins the stored chunks in order, as JSON Lines', async () => {
    const store = memorySessionLogStore();
    await store.createSession(base);
    await store.appendChunk('s', { seq: 1, text: '{"b":2}\n', records: 1, bytes: 8, lastWriteAt: START });
    await store.appendChunk('s', { seq: 0, text: '{"a":1}\n', records: 1, bytes: 8, lastWriteAt: START });

    const blob = await buildSessionBlob(store, 's');
    expect(blob.type).toBe(SESSION_FILE_MIME);
    expect(await readBlob(blob)).toBe('{"a":1}\n{"b":2}\n');
  });

  it('hands the chunks to the Blob one by one, never as one string (E9)', async () => {
    const store = memorySessionLogStore();
    await store.createSession(base);
    const parts: unknown[][] = [];
    const RealBlob = Blob;
    global.Blob = class extends RealBlob {
      constructor(blobParts?: BlobPart[], options?: BlobPropertyBag) {
        super(blobParts, options);
        parts.push(blobParts ?? []);
      }
    } as typeof Blob;
    try {
      for (let seq = 0; seq < 3; seq += 1) {
        await store.appendChunk('s', { seq, text: `line ${seq}\n`, records: 1, bytes: 7, lastWriteAt: START });
      }
      await buildSessionBlob(store, 's');
    } finally {
      global.Blob = RealBlob;
    }
    expect(parts).toEqual([['line 0\n', 'line 1\n', 'line 2\n']]);
  });

  it('is an empty file for a session with no chunks, or an unknown one', async () => {
    const store = memorySessionLogStore();
    await store.createSession(base);
    expect((await buildSessionBlob(store, 's')).size).toBe(0);
    expect((await buildSessionBlob(store, 'ghost')).size).toBe(0);
  });
});
