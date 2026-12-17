import { SessionLogRecorder, type RecorderNotice, type SessionLogRecorderDeps } from './sessionLogRecorder';
import {
  INTERRUPTED_AFTER_MS,
  SessionLogStoreError,
  sessionStatus,
  type SessionChunk,
  type SessionLogStore,
  type SessionSummary,
} from './sessionLogStore';

const SOH = '\u0001';
const START = Date.parse('2026-12-15T10:00:00.000Z');
const MINUTE = 60 * 1000;

type StoreCall = 'create' | 'append' | 'finish' | 'delete' | 'list' | 'total';

/** An in-memory SessionLogStore that can be told to fail any call. */
class FakeStore implements SessionLogStore {
  readonly sessions = new Map<string, SessionSummary>();
  readonly chunks = new Map<string, SessionChunk[]>();
  readonly calls: string[] = [];
  readonly failing = new Set<StoreCall>();
  /** The next this many appends fail as if another tab blocked the database. */
  blockedAppends = 0;

  private check(call: StoreCall, detail: string): void {
    this.calls.push(`${call}:${detail}`);
    if (this.failing.has(call)) throw new Error(`${call} failed`);
  }

  seed(summary: SessionSummary): void {
    this.sessions.set(summary.id, { ...summary });
    this.chunks.set(summary.id, []);
  }

  async createSession(summary: SessionSummary): Promise<void> {
    this.check('create', summary.id);
    this.seed(summary);
  }

  async appendChunk(sessionId: string, chunk: SessionChunk): Promise<void> {
    this.check('append', sessionId);
    if (this.blockedAppends > 0) {
      this.blockedAppends -= 1;
      throw new SessionLogStoreError('blocked');
    }
    const current = this.sessions.get(sessionId);
    if (!current) throw new Error('no such session');
    this.sessions.set(sessionId, {
      ...current,
      records: current.records + chunk.records,
      bytes: current.bytes + chunk.bytes,
      lastWriteAt: chunk.lastWriteAt,
    });
    this.chunks.get(sessionId)?.push(chunk);
  }

  async finishSession(sessionId: string, endedAt: number, endReason: string): Promise<void> {
    this.check('finish', `${sessionId}:${endReason}`);
    const current = this.sessions.get(sessionId);
    if (current) this.sessions.set(sessionId, { ...current, endedAt, endReason });
  }

  async listSessions(): Promise<SessionSummary[]> {
    this.check('list', '');
    return [...this.sessions.values()].sort((a, b) => b.startedAt - a.startedAt);
  }

  async *readChunks(sessionId: string): AsyncIterable<string> {
    for (const chunk of this.chunks.get(sessionId) ?? []) yield chunk.text;
  }

  async deleteSession(sessionId: string): Promise<void> {
    this.check('delete', sessionId);
    this.sessions.delete(sessionId);
    this.chunks.delete(sessionId);
  }

  async totalBytes(): Promise<number> {
    this.check('total', '');
    return [...this.sessions.values()].reduce((sum, s) => sum + s.bytes, 0);
  }

  /** Every stored record of a session, parsed, in write order. */
  records(sessionId: string): Array<{ type: string; timestamp: string; payload: unknown }> {
    return (this.chunks.get(sessionId) ?? []).flatMap((c) =>
      c.text
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { type: string; timestamp: string; payload: unknown }),
    );
  }

  text(sessionId: string): string {
    return (this.chunks.get(sessionId) ?? []).map((c) => c.text).join('');
  }
}

class FakeTimers {
  private next = 1;
  readonly pending = new Map<number, () => void>();
  readonly cleared: number[] = [];

  set(fn: () => void): unknown {
    const id = this.next++;
    this.pending.set(id, fn);
    return id;
  }

  clear(handle: unknown): void {
    this.cleared.push(handle as number);
    this.pending.delete(handle as number);
  }

  fireAll(): void {
    const fns = [...this.pending.values()];
    this.pending.clear();
    fns.forEach((fn) => fn());
  }
}

function setup(overrides: Partial<SessionLogRecorderDeps> = {}) {
  const clock = { t: START };
  const store = new FakeStore();
  const timers = new FakeTimers();
  const notices: RecorderNotice[] = [];
  let ids = 0;
  const recorder = new SessionLogRecorder({
    store,
    now: () => clock.t,
    newId: () => `s${(ids += 1)}`,
    timers,
    notify: (n) => notices.push(n),
    ...overrides,
  });
  return { recorder, store, timers, clock, notices };
}

function summary(id: string, over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    host: 'mud.example.test',
    port: 4000,
    startedAt: START - 10 * MINUTE,
    endedAt: START - 9 * MINUTE,
    lastWriteAt: START - 9 * MINUTE,
    records: 1,
    bytes: 100,
    startedMidConnection: false,
    ...over,
  };
}

describe('SessionLogRecorder: recording', () => {
  it('stores nothing while logging is off, whatever the game sends', async () => {
    const { recorder, store } = setup();
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('You see a door.\r\n', START);
    recorder.onCommand('look');
    recorder.onClose();
    await recorder.flush();
    expect(store.calls).toEqual([]);
    expect(recorder.activeSessionId()).toBeUndefined();
  });

  it('starts a session at the open event and stores the start marker, the target, output and commands in order', async () => {
    const { recorder, store, clock } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('You see a door.\r\n', START + 500);
    clock.t = START + 900;
    recorder.onCommand('open door');
    await recorder.flush();

    expect(store.sessions.get('s1')).toMatchObject({
      id: 's1',
      host: 'mud.example.test',
      port: 4000,
      startedAt: START,
      startedMidConnection: false,
      records: 4,
    });
    expect(store.records('s1').map((r) => r.type)).toEqual([
      'game:client:session:start',
      'game:client:input',
      'game:remote-server:raw',
      'game:client:input',
    ]);
    expect(store.records('s1')[0].payload).toEqual({
      host: 'mud.example.test',
      port: 4000,
      startedMidConnection: false,
    });
    expect(JSON.parse(store.records('s1')[1].payload as string)).toEqual({
      type: 'connect',
      host: 'mud.example.test',
      port: 4000,
    });
    expect(store.records('s1')[2].payload).toEqual({ type: 'raw', data: 'You see a door.\r\n' });
    expect(JSON.parse(store.records('s1')[3].payload as string)).toEqual({ type: 'data', data: 'open door' });
    expect(recorder.activeSessionId()).toBe('s1');
  });

  it('counts the stored bytes of the chunk it wrote', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('héllo ✓', START);
    await recorder.flush();
    const text = store.text('s1');
    expect(store.sessions.get('s1')?.bytes).toBe(Buffer.byteLength(text, 'utf8'));
    expect(store.chunks.get('s1')?.[0].records).toBe(store.records('s1').length);
  });

  it('stamps output with the event time and commands with the clock, and falls back to the clock for a bad time (E13)', async () => {
    const { recorder, store, clock } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('a', START + 1234);
    clock.t = START + 5000;
    recorder.onCommand('north');
    recorder.onRaw('b', Number.NaN);
    await recorder.flush();
    const [, , rawA, command, rawB] = store.records('s1');
    expect(rawA.timestamp).toBe('2026-12-15T10:00:01.234Z');
    expect(command.timestamp).toBe('2026-12-15T10:00:05.000Z');
    expect(rawB.timestamp).toBe('2026-12-15T10:00:05.000Z');
  });

  it('keeps ANSI and BEL text exactly as it arrived (C8, C9)', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    const text = '\u001b[1;31mRed\u001b[0m\u0007\u001b]0;Title\u0007';
    recorder.onRaw(text, START);
    await recorder.flush();
    expect((store.records('s1')[2].payload as { data: string }).data).toBe(text);
  });

  it('ignores a command sent before any connection was seen', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onCommand('look');
    await recorder.flush();
    expect(store.calls).toEqual([]);
  });

  it('works when output arrives before any open event: unknown target, no connect record', async () => {
    const { recorder, store } = setup();
    recorder.onRaw(`Password:${SOH}`, START);
    recorder.setEnabled(true);
    recorder.onRaw('echo of the secret', START);
    recorder.onRaw(SOH, START);
    recorder.onRaw('visible', START);
    await recorder.flush();
    expect(store.sessions.get('s1')).toMatchObject({ host: '', port: 0, startedMidConnection: true });
    expect(store.records('s1').map((r) => r.type)).toEqual(['game:client:session:start', 'game:remote-server:raw']);
    expect(store.text('s1')).not.toContain('secret');
  });
});

describe('SessionLogRecorder: hidden input (CLOGREC-01)', () => {
  it('never stores a password, the text around the marks, or the marks (C31)', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('Name: Tester\r\n', START);
    recorder.onRaw(`Password:${SOH}`, START);
    recorder.onCommand('sample-secret-value');
    recorder.onRaw('\r\n', START);
    recorder.onRaw(`${SOH}Welcome\r\n`, START);
    recorder.onRaw('You are in a room.\r\n', START);
    recorder.onCommand('look');
    await recorder.flush();

    const text = store.text('s1');
    expect(text).not.toContain('sample-secret-value');
    expect(text).not.toContain('Password');
    expect(text).not.toContain('Welcome');
    expect(text).not.toContain(SOH);
    expect(text).not.toContain('\\u0001');
    const raws = store
      .records('s1')
      .filter((r) => r.type === 'game:remote-server:raw')
      .map((r) => (r.payload as { data: string }).data);
    expect(raws).toEqual(['Name: Tester\r\n', 'You are in a room.\r\n']);
    expect(store.records('s1').filter((r) => r.type === 'game:client:input')).toHaveLength(2); // connect + look
  });

  it('keeps hiding while logging is off, so turning it on in the middle of a prompt cannot record the password (E2)', async () => {
    const { recorder, store } = setup();
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw(`Password:${SOH}`, START);
    recorder.setEnabled(true);
    recorder.onCommand('sample-secret-value');
    recorder.onRaw(`${SOH}Welcome`, START);
    recorder.onRaw('visible after', START);
    await recorder.flush();

    expect(store.sessions.get('s1')?.startedMidConnection).toBe(true);
    expect(store.text('s1')).not.toContain('sample-secret-value');
    expect(store.text('s1')).toContain('visible after');
  });

  it('lets typed text neither open nor close a hidden span', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onCommand(`say a${SOH}b`);
    recorder.onRaw('still recorded', START);
    await recorder.flush();
    expect(store.text('s1')).toContain('still recorded');

    recorder.onRaw(`Password:${SOH}`, START);
    recorder.onCommand(`typed ${SOH} mark`);
    recorder.onRaw('echo', START);
    await recorder.flush();
    expect(store.text('s1')).not.toContain('echo');
    expect(store.text('s1')).not.toContain('typed');
  });

  it('forgets an unclosed span when the session ends, so the next session records from its first record (C12)', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw(`Password:${SOH}`, START);
    recorder.onClose();
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('first line of the next session', START);
    await recorder.flush();
    expect(store.text('s2')).toContain('first line of the next session');
  });

  it('resumes 5 minutes after an unpaired SOH', async () => {
    const { recorder, store, clock } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw(`Password:${SOH}`, START);
    clock.t = START + 5 * MINUTE - 1;
    recorder.onRaw('hidden at 4m59.999s', START);
    clock.t = START + 5 * MINUTE;
    recorder.onRaw('visible at 5m', START);
    await recorder.flush();
    expect(store.text('s1')).not.toContain('hidden at');
    expect(store.text('s1')).toContain('visible at 5m');
  });
});

describe('SessionLogRecorder: session lifecycle', () => {
  it('ends the session once when close arrives twice (C11)', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('bye', START);
    recorder.onClose();
    recorder.onClose();
    await recorder.flush();

    expect(store.records('s1').filter((r) => r.type === 'game:client:session:end')).toHaveLength(1);
    expect(store.calls.filter((c) => c.startsWith('finish:'))).toEqual(['finish:s1:connection closed']);
    expect(store.sessions.get('s1')?.endedAt).toBe(START);
    expect(recorder.activeSessionId()).toBeUndefined();
  });

  it('flushes pending records and ends the session when logging is turned off, and stores nothing after (E3)', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('before off', START);
    recorder.setEnabled(false);
    recorder.onRaw('after off', START);
    recorder.onCommand('after off too');
    await recorder.flush();

    expect(store.text('s1')).toContain('before off');
    expect(store.text('s1')).not.toContain('after off');
    expect(store.sessions.get('s1')).toMatchObject({ endReason: 'logging turned off' });
    const last = store.records('s1').at(-1);
    expect(last).toMatchObject({ type: 'game:client:session:end', payload: { reason: 'logging turned off' } });
  });

  it('starts a new mid-connection session when logging is turned on again, and ignores a repeated setting', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.setEnabled(false);
    recorder.setEnabled(false);
    recorder.setEnabled(true);
    await recorder.flush();
    expect([...store.sessions.keys()]).toEqual(['s1', 's2']);
    expect(store.sessions.get('s2')).toMatchObject({ startedMidConnection: true, host: 'mud.example.test' });
  });

  it('turning logging off with no session running changes nothing', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.setEnabled(false);
    await recorder.flush();
    expect(store.calls).toEqual([]);
  });

  it('waits for the next connection when logging is turned on with none open', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    await recorder.flush();
    expect(store.calls).toEqual([]);
  });

  it('ends the old session when a new open arrives without a close', async () => {
    const { recorder, store } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('first.example.test', 4000);
    recorder.onOpen('second.example.test', 4001);
    await recorder.flush();
    expect(store.sessions.get('s1')?.endReason).toBe('replaced by a new connection');
    expect(store.sessions.get('s2')).toMatchObject({ host: 'second.example.test', port: 4001 });
    expect(recorder.activeSessionId()).toBe('s2');
  });

  it('leaves a session without an end marker when the page is hidden, after writing what was pending (CLOGREC-03)', async () => {
    const { recorder, store, timers, clock } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('last words', START);
    recorder.onPageHide();
    await recorder.flush();

    expect(store.text('s1')).toContain('last words');
    expect(timers.pending.size).toBe(0);
    const stored = store.sessions.get('s1') as SessionSummary;
    expect(stored.endedAt).toBeUndefined();
    expect(sessionStatus(stored, clock.t + 1000)).toBe('recording');
    expect(sessionStatus(stored, clock.t + INTERRUPTED_AFTER_MS)).toBe('interrupted');
    expect(sessionStatus({ ...stored, endedAt: clock.t }, clock.t + INTERRUPTED_AFTER_MS * 10)).toBe('complete');
  });

  it('does nothing when the page is hidden with no session', () => {
    const { recorder, store } = setup();
    recorder.onPageHide();
    expect(store.calls).toEqual([]);
  });

  it('stops for good on dispose: ends the session, drops listeners and timers, ignores later events (C10)', async () => {
    const { recorder, store, timers } = setup();
    const heard: string[] = [];
    recorder.subscribe(() => heard.push('change'));
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('kept', START);
    await recorder.dispose();
    const heardAtDispose = heard.length;

    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('after dispose', START);
    recorder.onCommand('after dispose');
    recorder.onClose();
    recorder.setEnabled(false);
    recorder.setEnabled(true);
    await recorder.dispose();

    expect(store.text('s1')).toContain('kept');
    expect(store.text('s1')).not.toContain('after dispose');
    expect(store.sessions.get('s1')?.endReason).toBe('recorder stopped');
    expect([...store.sessions.keys()]).toEqual(['s1']);
    expect(timers.pending.size).toBe(0);
    expect(heard).toHaveLength(heardAtDispose);
  });

  it('disposes cleanly with no session', async () => {
    const { recorder, store } = setup();
    await recorder.dispose();
    expect(store.calls).toEqual([]);
  });
});

describe('SessionLogRecorder: batching (C10, E5)', () => {
  it('writes a batch after the interval, and not again when nothing is pending', async () => {
    const { recorder, store, timers } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    expect(store.chunks.get('s1') ?? []).toHaveLength(0);
    expect(timers.pending.size).toBe(1);

    timers.fireAll();
    await recorder.flush();
    expect(store.chunks.get('s1')).toHaveLength(1);

    await recorder.flush();
    expect(store.chunks.get('s1')).toHaveLength(1);
    expect(timers.pending.size).toBe(0);
  });

  it('writes at once when the record cap is reached and cancels the interval timer', async () => {
    const { recorder, store, timers } = setup({ maxPendingRecords: 3 });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000); // start marker + connect = 2 records
    recorder.onRaw('third', START); // reaches the cap
    await recorder.flush();
    expect(store.chunks.get('s1')).toHaveLength(1);
    expect(store.chunks.get('s1')?.[0].records).toBe(3);
    expect(timers.cleared.length).toBeGreaterThan(0);
    expect(timers.pending.size).toBe(0);
  });

  it('numbers chunks in order and keeps every record when the cap splits a burst', async () => {
    const { recorder, store } = setup({ maxPendingRecords: 2 });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    for (let i = 0; i < 5; i += 1) recorder.onRaw(`line ${i}`, START);
    await recorder.flush();
    expect(store.chunks.get('s1')?.map((c) => c.seq)).toEqual([0, 1, 2, 3]);
    expect(store.records('s1')).toHaveLength(7);
    expect(store.sessions.get('s1')?.records).toBe(7);
  });

  it('starts a new batch rather than let a batch pass the byte cap, and writes an oversized record alone', async () => {
    const { recorder, store } = setup({ maxPendingBytes: 600 });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000); // two small records
    recorder.onRaw('x'.repeat(400), START); // would pass 600: the waiting records go first
    recorder.onRaw('y'.repeat(1500), START); // alone above the cap: its own chunk
    recorder.onRaw('z', START);
    await recorder.flush();

    const chunks = store.chunks.get('s1') ?? [];
    expect(chunks.map((c) => c.records)).toEqual([2, 1, 1, 1]);
    expect(chunks[2].text).toContain('y'.repeat(1500));
    expect(chunks.reduce((n, c) => n + c.records, 0)).toBe(5);
  });
});

describe('SessionLogRecorder: failures (CLOGREC-02, C32)', () => {
  it('stops with a notice when a write fails, keeps what was stored, and ignores later events', async () => {
    const { recorder, store, notices } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('stored before the failure', START);
    await recorder.flush();

    store.failing.add('append');
    recorder.onRaw('lost with the failed write', START);
    await recorder.flush();
    store.failing.delete('append');
    recorder.onRaw('after the stop', START);
    recorder.onCommand('after the stop');
    await recorder.flush();

    expect(notices).toEqual([{ kind: 'write-failed' }]);
    expect(store.text('s1')).toContain('stored before the failure');
    expect(store.text('s1')).not.toContain('lost with the failed write');
    expect(store.text('s1')).not.toContain('after the stop');
    expect(store.sessions.get('s1')?.endReason).toBe('write failed');
    expect(recorder.activeSessionId()).toBeUndefined();
  });

  it('drops the pending batch and its timer when a write fails while newer records are waiting', async () => {
    const { recorder, store, timers, notices } = setup();
    recorder.setEnabled(true);
    store.failing.add('append');
    recorder.onOpen('mud.example.test', 4000);
    recorder.onPageHide(); // queues the failing write
    recorder.onRaw('waiting behind the failing write', START); // arms a new timer
    expect(timers.pending.size).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 0)); // let the queue run without flushing again

    expect(notices).toEqual([{ kind: 'write-failed' }]);
    expect(timers.pending.size).toBe(0);
    expect(store.text('s1')).toBe('');
  });

  it('still reports a failed write of the last chunk after the session already ended', async () => {
    const { recorder, store, notices } = setup();
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    store.failing.add('append');
    recorder.onClose(); // the final chunk is queued while the session is no longer the current one
    await recorder.flush();
    expect(notices).toEqual([{ kind: 'write-failed' }]);
    expect(store.sessions.get('s1')?.endReason).toBe('write failed');
  });

  it('keeps a chunk a blocked database refused and writes it first on the next flush, in order (E11)', async () => {
    const { recorder, store, timers, notices } = setup();
    recorder.setEnabled(true);
    store.blockedAppends = 1;
    recorder.onOpen('mud.example.test', 4000);
    recorder.onPageHide(); // chunk 0 is refused
    recorder.onRaw('newer than the refused chunk', START);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.chunks.get('s1')).toHaveLength(0);
    expect(notices).toEqual([]);

    await recorder.flush(); // chunk 0 again, then chunk 1
    expect(notices).toEqual([]);
    expect(store.chunks.get('s1')?.map((c) => c.seq)).toEqual([0, 1]);
    expect(store.records('s1').map((r) => r.type)).toEqual([
      'game:client:session:start',
      'game:client:input',
      'game:remote-server:raw',
    ]);
    expect(timers.pending.size).toBe(0);
  });

  it('retries a refused chunk from the timer when nothing new arrives', async () => {
    const { recorder, store, timers, notices } = setup();
    recorder.setEnabled(true);
    store.blockedAppends = 1;
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush();
    expect(timers.pending.size).toBe(1);

    timers.fireAll();
    await recorder.flush();
    expect(store.chunks.get('s1')).toHaveLength(1);
    expect(notices).toEqual([]);
  });

  it('stops with a notice when the chunk is refused a second time', async () => {
    const { recorder, store, notices } = setup();
    recorder.setEnabled(true);
    store.blockedAppends = 2;
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush(); // refused once, kept
    await recorder.flush(); // retried, refused again
    expect(notices).toEqual([{ kind: 'write-failed' }]);
    expect(store.chunks.get('s1')).toHaveLength(0);
    expect(recorder.activeSessionId()).toBeUndefined();
  });

  it('records the next connection after a failure was cleared', async () => {
    const { recorder, store, notices } = setup();
    recorder.setEnabled(true);
    store.failing.add('append');
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush();
    store.failing.delete('append');
    recorder.onClose();
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('fresh', START);
    await recorder.flush();
    expect(notices).toHaveLength(1);
    expect(store.text('s2')).toContain('fresh');
  });

  it('stops with a notice when the session cannot be created', async () => {
    const { recorder, store, notices } = setup();
    store.failing.add('create');
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('nowhere to go', START);
    await recorder.flush();
    expect(notices).toEqual([{ kind: 'write-failed' }]);
    expect(store.sessions.size).toBe(0);
    expect(store.calls.filter((c) => c.startsWith('append'))).toEqual([]);
  });

  it('survives a store that fails the end-of-session write as well, and a notice sink that throws', async () => {
    const throwing = setup({
      notify: () => {
        throw new Error('sink failed');
      },
    });
    throwing.recorder.setEnabled(true);
    throwing.store.failing.add('append');
    throwing.store.failing.add('finish');
    throwing.recorder.onOpen('mud.example.test', 4000);
    await throwing.recorder.flush();
    throwing.store.failing.clear();
    throwing.recorder.onClose();
    throwing.recorder.onOpen('mud.example.test', 4000);
    throwing.recorder.onRaw('queue still works', START);
    await throwing.recorder.flush();
    expect(throwing.store.text('s2')).toContain('queue still works');
  });

  it('keeps recording when a listener throws', async () => {
    const { recorder, store } = setup();
    recorder.subscribe(() => {
      throw new Error('listener failed');
    });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('still stored', START);
    await recorder.flush();
    expect(store.text('s1')).toContain('still stored');
  });
});

describe('SessionLogRecorder: the size limit (CLOGREC-02)', () => {
  it('deletes finished sessions oldest first until the total fits, never the active one or one another tab is writing', async () => {
    const { recorder, store, clock } = setup();
    store.seed(summary('old-complete', { startedAt: START - 50 * MINUTE, bytes: 400 }));
    store.seed(summary('old-interrupted', { startedAt: START - 40 * MINUTE, endedAt: undefined, lastWriteAt: START - 30 * MINUTE, bytes: 400 }));
    store.seed(summary('other-tab', { startedAt: START - 20 * MINUTE, endedAt: undefined, lastWriteAt: START - 1000, bytes: 400 }));
    store.seed(summary('newer-complete', { startedAt: START - 10 * MINUTE, bytes: 400 }));
    recorder.setLimit(1500);
    recorder.setEnabled(true);
    clock.t = START;
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush();

    // 1600 stored plus the new session first chunk is over 1500: the two oldest finished go, then it fits.
    expect(store.calls.filter((c) => c.startsWith('delete:'))).toEqual(['delete:old-complete', 'delete:old-interrupted']);
    expect(store.sessions.has('other-tab')).toBe(true);
    expect(store.sessions.has('newer-complete')).toBe(true);
    expect(store.sessions.has('s1')).toBe(true);
  });

  it('leaves everything alone while the stored total is within the limit', async () => {
    const { recorder, store, notices } = setup();
    store.seed(summary('older', { bytes: 100 }));
    recorder.setLimit(1_000_000);
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('a record', START);
    await recorder.flush();
    expect(notices).toEqual([]);
    expect(store.sessions.has('older')).toBe(true);
    expect(store.calls.filter((c) => c.startsWith('delete:'))).toEqual([]);
    expect(recorder.activeSessionId()).toBe('s1');
  });

  it('stops the active session with a notice when it alone is over the limit, and keeps what it wrote', async () => {
    const { recorder, store, notices } = setup();
    store.seed(summary('older', { bytes: 300 }));
    recorder.setLimit(500);
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onRaw('r'.repeat(600), START);
    await recorder.flush();
    recorder.onRaw('after the stop', START);
    await recorder.flush();

    expect(notices).toEqual([{ kind: 'limit-reached', limitBytes: 500 }]);
    expect(store.sessions.has('older')).toBe(false);
    expect(store.text('s1')).toContain('r'.repeat(600));
    expect(store.text('s1')).not.toContain('after the stop');
    expect(store.sessions.get('s1')?.endReason).toBe('size limit reached');
    expect(recorder.activeSessionId()).toBeUndefined();
  });

  it('does not report a limit stop for a session that already ended in an orderly way', async () => {
    const { recorder, store, notices } = setup({ maxPendingRecords: 1000 });
    recorder.setLimit(50);
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    recorder.onClose();
    await recorder.flush();
    expect(notices).toEqual([]);
    expect(store.sessions.get('s1')?.endReason).toBe('connection closed');
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY, undefined, '10' as unknown as number])(
    'treats %p as no limit',
    async (value) => {
      const { recorder, store, notices } = setup();
      store.seed(summary('older', { bytes: 10_000_000 }));
      recorder.setLimit(value);
      recorder.setEnabled(true);
      recorder.onOpen('mud.example.test', 4000);
      recorder.onRaw('a record', START);
      await recorder.flush();
      expect(notices).toEqual([]);
      expect(store.sessions.has('older')).toBe(true);
      expect(store.calls.filter((c) => c.startsWith('total'))).toEqual([]);
    },
  );

  it('deletes the oldest finished sessions on request when the limit was lowered, and leaves the active one alone (E7)', async () => {
    const { recorder, store } = setup();
    store.seed(summary('a', { startedAt: START - 30 * MINUTE, bytes: 500 }));
    store.seed(summary('b', { startedAt: START - 20 * MINUTE, bytes: 500 }));
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush();
    const activeBytes = store.sessions.get('s1')?.bytes ?? 0;

    recorder.setLimit(500 + activeBytes);
    await recorder.enforceLimit();
    expect([...store.sessions.keys()].sort()).toEqual(['b', 's1']);

    recorder.setLimit(1);
    await recorder.enforceLimit();
    expect([...store.sessions.keys()]).toEqual(['s1']);
  });

  it('enforcing with no limit set, or with a failing store, changes nothing and does not throw', async () => {
    const { recorder, store } = setup();
    store.seed(summary('a', { bytes: 500 }));
    await recorder.enforceLimit();
    expect(store.sessions.has('a')).toBe(true);

    recorder.setLimit(1);
    store.failing.add('total');
    await recorder.enforceLimit();
    expect(store.sessions.has('a')).toBe(true);
  });
});

describe('SessionLogRecorder: change notifications', () => {
  it('tells subscribers after the session is created, written and ended, and stops after unsubscribe', async () => {
    const { recorder } = setup();
    let changes = 0;
    const unsubscribe = recorder.subscribe(() => {
      changes += 1;
    });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    await recorder.flush();
    const afterWrite = changes;
    expect(afterWrite).toBeGreaterThan(0);

    unsubscribe();
    recorder.onClose();
    await recorder.flush();
    expect(changes).toBe(afterWrite);
  });

  it('never tells subscribers about a session before the store holds it, so a window that refreshes then can read it', async () => {
    const { recorder, store } = setup();
    const seenAtNotice: number[] = [];
    recorder.subscribe(() => {
      seenAtNotice.push(store.sessions.size);
    });
    recorder.setEnabled(true);
    recorder.onOpen('mud.example.test', 4000);
    expect(seenAtNotice).toEqual([]);
    await recorder.flush();
    expect(seenAtNotice.length).toBeGreaterThan(0);
    expect(seenAtNotice.every((count) => count === 1)).toBe(true);
  });
});
