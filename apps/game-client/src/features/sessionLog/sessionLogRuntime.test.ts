import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { SESSION_LOG_LISTENER_KEYS, getSessionLogRuntime, startSessionLog } from './sessionLogRuntime';
import { setSessionLogSettings } from './sessionLogSettings';
import { memorySessionLogStore, type SessionLogStore } from './sessionLogStore';

const SOH = '\u0001';
const HOST = 'mud.example.test';
const PORT = 4000;

const TERMINAL = 'shatteredarchive:write-terminal';

let clock = Date.parse('2026-12-15T10:00:00.000Z');
const now = () => (clock += 10);
let idCounter = 0;
const newId = () => `s${++idCounter}`;
const timers = { set: () => 0, clear: () => undefined };

function begin(store: SessionLogStore = memorySessionLogStore()) {
  const stop = startSessionLog({ store, now, newId, timers });
  return { store, stop };
}

function open(host: unknown = HOST, port: unknown = PORT) {
  DispatchEvent('game:remote-server:open', {
    type: 'socket-opened',
    host,
    port,
    receivedTimestamp: new Date(clock).toISOString(),
  });
}

function raw(payload: unknown, receivedTimestamp: unknown = new Date(clock).toISOString()) {
  DispatchEvent('game:remote-server:raw', { type: 'raw', receivedTimestamp, payload });
}

function sent(text: unknown) {
  DispatchEvent('shatteredarchive:command-sent', { text });
}

function close() {
  DispatchEvent('game:remote-server:close', { type: 'socket-closed', host: HOST, port: PORT, payload: {} });
}

/** Every stored line of every session, parsed, oldest session last (as listSessions orders them). */
async function storedRecords(store: SessionLogStore): Promise<Array<Record<string, unknown>>> {
  await getSessionLogRuntime()?.recorder.flush();
  const out: Array<Record<string, unknown>> = [];
  for (const summary of await store.listSessions()) {
    let text = '';
    for await (const chunk of store.readChunks(summary.id)) text += chunk;
    for (const line of text.split('\n')) if (line) out.push(JSON.parse(line) as Record<string, unknown>);
  }
  return out;
}

const recordTypes = (records: Array<Record<string, unknown>>) => records.map((r) => r.type);

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

let stop: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  idCounter = 0;
});

afterEach(() => {
  stop?.();
  stop = undefined;
});

describe('startSessionLog: recording from real events', () => {
  it('records nothing while logging is off', async () => {
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('Welcome\r\n');
    sent('look');
    close();
    expect(await store.listSessions()).toEqual([]);
  });

  it('records a whole connection when logging is always on: start, game text, command, end', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('Welcome to the game\r\n');
    sent('look');
    close();
    await getSessionLogRuntime()?.recorder.flush();

    const sessions = await store.listSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ host: HOST, port: PORT });
    const records = await storedRecords(store);
    expect(recordTypes(records)).toEqual(
      expect.arrayContaining([
        'game:client:session:start',
        'game:remote-server:raw',
        'game:client:input',
        'game:client:session:end',
      ]),
    );
    const text = JSON.stringify(records);
    expect(text).toContain('Welcome to the game');
    expect(text).toContain('look');
    expect(sessions[0].endedAt).toEqual(expect.any(Number));
  });

  it('uses the receive time carried by the raw event for the record timestamp (E13)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('stamped', '2026-01-02T03:04:05.000Z');
    const rec = (await storedRecords(store)).find((r) => r.type === 'game:remote-server:raw');
    expect(rec?.timestamp).toBe('2026-01-02T03:04:05.000Z');
  });

  it('a password typed between two SOH marks never reaches the store (C31)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw(`Password:${SOH}`);
    sent('hunter2-placeholder');
    raw(SOH);
    raw('Welcome back\r\n');
    sent('look');
    close();
    const text = JSON.stringify(await storedRecords(store));
    expect(text).not.toContain('hunter2-placeholder');
    expect(text).not.toContain('Password:');
    expect(text).toContain('Welcome back');
    expect(text).toContain('look');
  });

  it('a password prompt that began while logging was off still hides what follows once logging is on (CLOGREC-01)', async () => {
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw(`Password:${SOH}`);
    setSessionLogSettings({ mode: 'always' });
    sent('hunter2-placeholder');
    raw(SOH);
    raw('after');
    const text = JSON.stringify(await storedRecords(store));
    expect(text).not.toContain('hunter2-placeholder');
    expect(text).toContain('after');
  });

  it('turning logging on mid-connection starts a session at once, and off ends it (C3, E2, E3)', async () => {
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('before the switch');
    setSessionLogSettings({ mode: 'always' });
    raw('after the switch');
    let text = JSON.stringify(await storedRecords(store));
    expect(text).toContain('after the switch');
    expect(text).not.toContain('before the switch');

    setSessionLogSettings({ mode: 'off' });
    raw('after it was turned off');
    text = JSON.stringify(await storedRecords(store));
    expect(text).not.toContain('after it was turned off');
    expect((await store.listSessions())[0].endedAt).toEqual(expect.any(Number));
  });

  it('this-browser-session mode records too', async () => {
    setSessionLogSettings({ mode: 'session' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('hello');
    expect(JSON.stringify(await storedRecords(store))).toContain('hello');
  });

  it('a second close does not start or end anything else (C11)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('x');
    close();
    close();
    const records = await storedRecords(store);
    expect(await store.listSessions()).toHaveLength(1);
    expect(records.filter((r) => r.type === 'game:client:session:end')).toHaveLength(1);
    expect(records.filter((r) => r.type === 'game:client:session:start')).toHaveLength(1);
    expect((await store.listSessions())[0].endReason).toBe('connection closed');
  });

  it('reads host and port from the open event itself, and falls back when they are missing (C13)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    window.dispatchEvent(new CustomEvent('game:remote-server:open', { detail: { type: 'socket-opened' } }));
    raw('x');
    await getSessionLogRuntime()?.recorder.flush();
    expect((await store.listSessions())[0]).toMatchObject({ host: '', port: 0 });
  });

  it('keeps the target of the open event even when a later event names another host (C13)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open('first.example.test', 4000);
    raw('x');
    DispatchEvent('game:remote-server:close', {
      type: 'socket-closed',
      host: 'other.example.test',
      port: 9,
      payload: {},
    });
    await getSessionLogRuntime()?.recorder.flush();
    expect((await store.listSessions())[0]).toMatchObject({ host: 'first.example.test', port: 4000 });
  });

  it('ignores a raw event with no text, a command with no text, and a missing timestamp still records', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw(undefined);
    raw(42);
    sent(undefined);
    sent(7);
    // No receivedTimestamp key at all (the helper would fill in a default for undefined).
    DispatchEvent('game:remote-server:raw', { type: 'raw', payload: 'kept' });
    const text = JSON.stringify(await storedRecords(store));
    expect(text).toContain('kept');
    expect(text).not.toContain('42');
  });

  it('a raw event with no detail at all does not throw', () => {
    setSessionLogSettings({ mode: 'always' });
    const { stop: s } = begin();
    stop = s;
    expect(() => {
      window.dispatchEvent(new CustomEvent('game:remote-server:raw'));
      window.dispatchEvent(new CustomEvent('game:remote-server:open'));
      window.dispatchEvent(new CustomEvent('shatteredarchive:command-sent'));
    }).not.toThrow();
  });
});

describe('startSessionLog: page lifetime (C33)', () => {
  it('pagehide writes what is pending without waiting for the timer', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('pending text');
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    let text = '';
    for (const summary of await store.listSessions()) for await (const c of store.readChunks(summary.id)) text += c;
    expect(text).toContain('pending text');
  });

  it('a tab that becomes hidden writes what is pending; one that becomes visible does not need to', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    open();
    raw('hidden text');
    const state = jest.spyOn(document, 'visibilityState', 'get');
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(await store.totalBytes()).toBe(0);
    state.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(await store.totalBytes()).toBeGreaterThan(0);
    state.mockRestore();
  });
});

describe('startSessionLog: lifecycle (C10, C14, C15)', () => {
  it('starting twice returns the same stop function and records every event once (C15)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const first = begin();
    stop = first.stop;
    const second = startSessionLog({ store: memorySessionLogStore(), now, newId, timers });
    expect(second).toBe(first.stop);
    open();
    raw('once only');
    const records = await storedRecords(first.store);
    expect(records.filter((r) => JSON.stringify(r).includes('once only'))).toHaveLength(1);
    expect(await first.store.listSessions()).toHaveLength(1);
  });

  it('stop removes every listener, ends the session, and is safe to call twice (C10)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    open();
    raw('while running');
    expect(getSessionLogRuntime()).not.toBeNull();
    s();
    s();
    expect(getSessionLogRuntime()).toBeNull();
    raw('after stop');
    sent('after stop');
    setSessionLogSettings({ mode: 'off' });
    await settle();
    let text = '';
    for (const summary of await store.listSessions()) for await (const c of store.readChunks(summary.id)) text += c;
    expect(text).toContain('while running');
    expect(text).not.toContain('after stop');
  });

  it('can be started again after a stop, with a fresh recorder', () => {
    const a = begin();
    const firstRuntime = getSessionLogRuntime();
    a.stop();
    const b = begin();
    stop = b.stop;
    expect(getSessionLogRuntime()).not.toBe(firstRuntime);
    expect(getSessionLogRuntime()?.store).toBe(b.store);
  });

  it('uses keys of its own, so another feature listening with the default key neither displaces it nor is displaced (C14)', async () => {
    const seen: string[] = [];
    setSessionLogSettings({ mode: 'always' });
    const { store, stop: s } = begin();
    stop = s;
    // The bus keeps one listener per key and the default key is per event name: this listener would replace any other
    // default-key listener, but must leave the recorder's own key alone.
    const offOther = ListenEvent<{ payload: string }>('game:remote-server:raw', (e) => seen.push(e.payload));
    open();
    raw('shared');
    expect(seen).toEqual(['shared']);
    offOther();
    raw('after the other feature unbound');
    const text = JSON.stringify(await storedRecords(store));
    expect(text).toContain('shared');
    expect(text).toContain('after the other feature unbound');
    expect(Object.values(SESSION_LOG_LISTENER_KEYS).every((k) => k.startsWith('sessionLog::'))).toBe(true);
  });

  it('works with only a store given: real timers and a generated id (defaults)', async () => {
    setSessionLogSettings({ mode: 'always' });
    const store = memorySessionLogStore();
    stop = startSessionLog({ store });
    open();
    raw('default wiring');
    expect(JSON.stringify(await storedRecords(store))).toContain('default wiring');
    const [summary] = await store.listSessions();
    expect(summary.id).toEqual(expect.any(String));
    expect(summary.id.length).toBeGreaterThan(0);
  });

  it('generates an id even where crypto.randomUUID is missing', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      setSessionLogSettings({ mode: 'always' });
      const store = memorySessionLogStore();
      stop = startSessionLog({ store, now });
      open();
      raw('no crypto');
      await getSessionLogRuntime()?.recorder.flush();
      const [summary] = await store.listSessions();
      expect(summary.id).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
    } finally {
      if (original) Object.defineProperty(globalThis, 'crypto', original);
      else delete (globalThis as { crypto?: unknown }).crypto;
    }
  });

  it('with no options at all it starts against the browser store and stays quiet while logging is off', () => {
    stop = startSessionLog();
    expect(() => {
      open();
      raw('nothing is stored');
      close();
    }).not.toThrow();
  });
});

describe('startSessionLog: notices to the player', () => {
  it('a failed write halts the session and writes one local terminal line with no game text', async () => {
    setSessionLogSettings({ mode: 'always' });
    const memory = memorySessionLogStore();
    const failing: SessionLogStore = {
      ...memory,
      appendChunk: () => Promise.reject(new Error('disk says no')),
    };
    const lines: string[] = [];
    const off = ListenEvent<{ rawText: string }>(TERMINAL, (e) => lines.push(e.rawText), { key: 'test::terminal' });
    stop = begin(failing).stop;
    open();
    raw('secret-looking game text');
    await getSessionLogRuntime()?.recorder.flush();
    await settle();
    off();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('[session log]');
    expect(lines[0]).toContain('Writing to browser storage failed');
    expect(lines[0]).not.toContain('secret-looking game text');
    expect(lines[0]).not.toContain('disk says no');
  });

  it('reaching the size limit halts the session and says so locally (C4)', async () => {
    setSessionLogSettings({ mode: 'always', limitBytes: 200 });
    const lines: string[] = [];
    const off = ListenEvent<{ rawText: string }>(TERMINAL, (e) => lines.push(e.rawText), { key: 'test::terminal' });
    const { stop: s } = begin();
    stop = s;
    open();
    raw('x'.repeat(2000));
    await getSessionLogRuntime()?.recorder.flush();
    await settle();
    off();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('size limit was reached');
    expect(lines[0]).not.toContain('xxxx');
  });

  it('a changed limit applies without a reload, and removing it lifts the cap (C3)', async () => {
    setSessionLogSettings({ mode: 'always', limitBytes: 200 });
    const lines: string[] = [];
    const off = ListenEvent<{ rawText: string }>(TERMINAL, (e) => lines.push(e.rawText), { key: 'test::terminal' });
    const { store, stop: s } = begin();
    stop = s;
    setSessionLogSettings({ mode: 'always' });
    open();
    raw('y'.repeat(2000));
    await getSessionLogRuntime()?.recorder.flush();
    await settle();
    off();
    expect(lines).toHaveLength(0);
    expect(await store.totalBytes()).toBeGreaterThan(2000);
  });
});
