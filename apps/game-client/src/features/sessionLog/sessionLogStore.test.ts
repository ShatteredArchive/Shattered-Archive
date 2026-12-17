import { installFakeIndexedDb, type FakeIndexedDbController } from '../../testing/fakeIndexedDb';
import {
  SESSION_LOG_DB_NAME,
  SessionLogStoreError,
  indexedDbSessionLogStore,
  isStoreErrorKind,
  memorySessionLogStore,
  type SessionChunk,
  type SessionLogStore,
  type SessionSummary,
} from './sessionLogStore';

const START = Date.parse('2026-12-15T10:00:00.000Z');

function summary(id: string, over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    host: 'mud.example.test',
    port: 4000,
    startedAt: START,
    lastWriteAt: START,
    records: 0,
    bytes: 0,
    startedMidConnection: false,
    ...over,
  };
}

function chunk(seq: number, text: string, over: Partial<SessionChunk> = {}): SessionChunk {
  return { seq, text, records: 1, bytes: text.length, lastWriteAt: START + 1000 * (seq + 1), ...over };
}

async function chunksOf(store: SessionLogStore, id: string): Promise<string[]> {
  const out: string[] = [];
  for await (const text of store.readChunks(id)) out.push(text);
  return out;
}

let fake: FakeIndexedDbController | null = null;

afterEach(() => {
  fake?.uninstall();
  fake = null;
});

const factories: Array<[string, () => SessionLogStore]> = [
  ['memory', () => memorySessionLogStore()],
  [
    'IndexedDB (fake)',
    () => {
      fake = installFakeIndexedDb();
      return indexedDbSessionLogStore();
    },
  ],
];

describe.each(factories)('SessionLogStore contract: %s', (_name, make) => {
  it('lists nothing and counts zero bytes when empty', async () => {
    const store = make();
    expect(await store.listSessions()).toEqual([]);
    expect(await store.totalBytes()).toBe(0);
    expect(await chunksOf(store, 'nobody')).toEqual([]);
  });

  it('creates a session and lists it', async () => {
    const store = make();
    await store.createSession(summary('a'));
    expect(await store.listSessions()).toEqual([summary('a')]);
  });

  it('lists the newest session first', async () => {
    const store = make();
    await store.createSession(summary('old', { startedAt: START }));
    await store.createSession(summary('new', { startedAt: START + 5000 }));
    await store.createSession(summary('middle', { startedAt: START + 2000 }));
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['new', 'middle', 'old']);
  });

  it('appends chunks, adds their counters to the summary and reads the chunks back in seq order', async () => {
    const store = make();
    await store.createSession(summary('a'));
    await store.appendChunk('a', chunk(0, 'zero\n', { records: 2, bytes: 5 }));
    await store.appendChunk('a', chunk(2, 'two\n', { records: 1, bytes: 4 }));
    await store.appendChunk('a', chunk(1, 'one\n', { records: 3, bytes: 4 }));

    expect(await chunksOf(store, 'a')).toEqual(['zero\n', 'one\n', 'two\n']);
    // lastWriteAt is the time of the most recent write: the last append here was chunk 1, stamped START + 2000.
    expect((await store.listSessions())[0]).toMatchObject({ records: 6, bytes: 13, lastWriteAt: START + 2000 });
    expect(await store.totalBytes()).toBe(13);
  });

  it('keeps a field it does not know when it updates a summary (C5)', async () => {
    const store = make();
    await store.createSession({ ...summary('a'), addedLater: 'kept' } as SessionSummary);
    await store.appendChunk('a', chunk(0, 'x'));
    await store.finishSession('a', START + 9000, 'connection closed');
    expect((await store.listSessions())[0]).toMatchObject({
      addedLater: 'kept',
      records: 1,
      endedAt: START + 9000,
      endReason: 'connection closed',
    });
  });

  it('finishing an unknown session changes nothing', async () => {
    const store = make();
    await store.finishSession('ghost', START, 'connection closed');
    expect(await store.listSessions()).toEqual([]);
  });

  it('refuses a chunk for a session that does not exist, and stores no chunk for it', async () => {
    const store = make();
    await expect(store.appendChunk('ghost', chunk(0, 'x'))).rejects.toMatchObject({ kind: 'missing' });
    expect(await chunksOf(store, 'ghost')).toEqual([]);
    expect(await store.totalBytes()).toBe(0);
  });

  it('deletes a session with its chunks and nothing else, and ignores an unknown id', async () => {
    const store = make();
    await store.createSession(summary('a'));
    await store.createSession(summary('ab')); // an id that starts like another's
    await store.appendChunk('a', chunk(0, 'for a'));
    await store.appendChunk('ab', chunk(0, 'for ab'));

    await store.deleteSession('a');
    await store.deleteSession('ghost');

    expect((await store.listSessions()).map((s) => s.id)).toEqual(['ab']);
    expect(await chunksOf(store, 'a')).toEqual([]);
    expect(await chunksOf(store, 'ab')).toEqual(['for ab']);
    expect(await store.totalBytes()).toBe('for ab'.length);
  });

  it('reads many chunks back one at a time, in order (E9)', async () => {
    const store = make();
    await store.createSession(summary('long'));
    const expected: string[] = [];
    for (let seq = 0; seq < 40; seq += 1) {
      expected.push(`chunk ${seq}\n`);
      await store.appendChunk('long', chunk(seq, expected[seq]));
    }
    expect(await chunksOf(store, 'long')).toEqual(expected);
  });

  it('totals the bytes of every session', async () => {
    const store = make();
    await store.createSession(summary('a'));
    await store.createSession(summary('b'));
    await store.appendChunk('a', chunk(0, 'x', { bytes: 100 }));
    await store.appendChunk('b', chunk(0, 'y', { bytes: 250 }));
    expect(await store.totalBytes()).toBe(350);
  });
});

describe('indexedDbSessionLogStore (failure behaviour)', () => {
  it('creates the database with its two stores and reuses one connection (database name is part of the contract)', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    await store.appendChunk('a', chunk(0, 'x'));
    await store.listSessions();
    expect(fake.opens).toBe(1);
    expect(fake.openConnections).toBe(1);
    expect(fake.rows(SESSION_LOG_DB_NAME, 'sessions')).toHaveLength(1);
    expect(fake.rows(SESSION_LOG_DB_NAME, 'chunks')).toEqual([{ sessionId: 'a', seq: 0, text: 'x' }]);
  });

  it('reports unavailable when IndexedDB does not exist, and again on the next call', async () => {
    const store = indexedDbSessionLogStore();
    await expect(store.listSessions()).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(store.createSession(summary('a'))).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('reports unavailable when open throws instead of failing (private browsing in some browsers)', async () => {
    const scope = globalThis as unknown as { indexedDB?: unknown };
    scope.indexedDB = {
      open: () => {
        throw new Error('SecurityError');
      },
    };
    try {
      await expect(indexedDbSessionLogStore().listSessions()).rejects.toMatchObject({ kind: 'unavailable' });
    } finally {
      delete scope.indexedDB;
    }
  });

  it('reports unavailable when the open fails, and works on the next call once it can (E1)', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    fake.failNextOpen();
    await expect(store.createSession(summary('a'))).rejects.toMatchObject({ kind: 'unavailable' });
    await store.createSession(summary('a'));
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
    expect(fake.opens).toBe(2);
  });

  it('reports blocked while another tab holds an old version, gives the late connection back, and recovers (E11)', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    fake.blockNextOpen();
    const blocked = store.listSessions();
    await expect(blocked).rejects.toMatchObject({ kind: 'blocked', name: 'SessionLogStoreError' });

    fake.unblock();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(fake.openConnections).toBe(0);

    expect(await store.listSessions()).toEqual([]);
    expect(fake.openConnections).toBe(1);
  });

  it('reopens after another tab asks for a version change', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    fake.versionChange();
    expect(fake.openConnections).toBe(0);
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
    expect(fake.opens).toBe(2);
  });

  it('rolls the whole append back when the browser has no room, and reports quota (C32)', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    await store.appendChunk('a', chunk(0, 'stored', { bytes: 6 }));

    // The chunk row is written first: its failure must be the one reported, not the AbortError the second write gets.
    fake.failNextRequest({ op: 'put', store: 'chunks' }, { name: 'QuotaExceededError' });
    await expect(store.appendChunk('a', chunk(1, 'refused', { bytes: 7 }))).rejects.toMatchObject({ kind: 'quota' });

    expect(await chunksOf(store, 'a')).toEqual(['stored']);
    expect((await store.listSessions())[0]).toMatchObject({ records: 1, bytes: 6 });
  });

  it('reports quota when the browser refuses at commit time, and keeps nothing of that write (C32)', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    fake.failNextCommit({ name: 'QuotaExceededError' });
    await expect(store.appendChunk('a', chunk(0, 'refused at commit', { bytes: 17 }))).rejects.toMatchObject({
      kind: 'quota',
    });
    expect(await chunksOf(store, 'a')).toEqual([]);
    expect((await store.listSessions())[0]).toMatchObject({ records: 0, bytes: 0 });
  });

  it('rolls a delete back whole when it fails half way', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    await store.appendChunk('a', chunk(0, 'kept'));

    fake.failNextRequest({ op: 'delete', store: 'chunks' }, { name: 'UnknownError' });
    await expect(store.deleteSession('a')).rejects.toMatchObject({ kind: 'failed' });

    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
    expect(await chunksOf(store, 'a')).toEqual(['kept']);
  });

  it('reopens the next time when the browser closed the connection without a notice', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    fake.dropConnections();

    await expect(store.listSessions()).rejects.toMatchObject({ kind: 'failed' });
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
    expect(fake.opens).toBe(2);
  });

  it('reports a value the browser refuses to store as a failure and leaves the store usable', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await expect(store.createSession({} as SessionSummary)).rejects.toMatchObject({ kind: 'failed' });
    await store.createSession(summary('a'));
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
  });

  it('reports a transaction the browser aborted with no error as a failure', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    await store.createSession(summary('a'));
    fake.abortNextTransaction();
    await expect(store.listSessions()).rejects.toMatchObject({ kind: 'failed' });
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['a']);
  });

  it('reports a failed read as a failure the caller can catch', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore();
    fake.failNextRequest({ op: 'getAll', store: 'sessions' }, { name: 'UnknownError' });
    await expect(store.totalBytes()).rejects.toBeInstanceOf(SessionLogStoreError);
  });

  it('uses its own database name when given one', async () => {
    fake = installFakeIndexedDb();
    const store = indexedDbSessionLogStore('another_db');
    await store.createSession(summary('a'));
    expect(fake.rows('another_db', 'sessions')).toHaveLength(1);
    expect(fake.rows(SESSION_LOG_DB_NAME, 'sessions')).toEqual([]);
  });
});

describe('store errors', () => {
  it('carry a fixed message that holds no game text, and a kind', () => {
    const error = new SessionLogStoreError('quota');
    expect(error.kind).toBe('quota');
    expect(error.name).toBe('SessionLogStoreError');
    expect(error.message).toBe('The browser has no room left for session logs.');
    expect(isStoreErrorKind(error, 'quota')).toBe(true);
    expect(isStoreErrorKind(error, 'blocked')).toBe(false);
    expect(isStoreErrorKind(new Error('x'), 'quota')).toBe(false);
  });
});
