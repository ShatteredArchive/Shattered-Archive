import { act, renderHook, waitFor } from '@testing-library/react';
import { startSessionLog } from '../features/sessionLog/sessionLogRuntime';
import { setSessionLogSettings } from '../features/sessionLog/sessionLogSettings';
import {
  SessionLogStoreError,
  memorySessionLogStore,
  type SessionLogStore,
  type SessionSummary,
} from '../features/sessionLog/sessionLogStore';
import { sessionsThatLimitWouldDelete, useSessionLogs } from './useSessionLogs';

const NOW = Date.parse('2026-12-15T12:00:00.000Z');

function summary(id: string, overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    host: 'mud.example.test',
    port: 4000,
    startedAt: NOW - 1_000_000,
    endedAt: NOW - 900_000,
    lastWriteAt: NOW - 900_000,
    records: 1,
    bytes: 100,
    startedMidConnection: false,
    ...overrides,
  };
}

describe('sessionsThatLimitWouldDelete', () => {
  const a = summary('a', { startedAt: 1, bytes: 400 });
  const b = summary('b', { startedAt: 2, bytes: 400 });
  const c = summary('c', { startedAt: 3, bytes: 400 });

  it('names the oldest finished sessions until the rest fits, and no more', () => {
    expect(sessionsThatLimitWouldDelete([c, a, b], 1200, 800, undefined, NOW).map((s) => s.id)).toEqual(['a']);
    expect(sessionsThatLimitWouldDelete([c, a, b], 1200, 400, undefined, NOW).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('names nothing when everything already fits', () => {
    expect(sessionsThatLimitWouldDelete([a, b, c], 1200, 5000, undefined, NOW)).toEqual([]);
  });

  it('never names the session being written or one another tab is writing, even when the total stays over', () => {
    const writing = summary('writing', { startedAt: 0, endedAt: undefined, lastWriteAt: NOW - 1000, bytes: 5000 });
    const active = summary('active', { startedAt: 0, bytes: 5000 });
    expect(sessionsThatLimitWouldDelete([writing, active, a], 10400, 100, 'active', NOW).map((s) => s.id)).toEqual(['a']);
  });
});

describe('useSessionLogs', () => {
  let store: SessionLogStore;
  let stop: (() => void) | undefined;

  const begin = (withStore: SessionLogStore = store) => {
    stop = startSessionLog({ store: withStore, timers: { set: () => 0, clear: () => undefined } });
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    store = memorySessionLogStore();
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
  });

  it('starts loading, then lists what is stored', async () => {
    await store.createSession(summary('a'));
    begin();
    const { result } = renderHook(() => useSessionLogs());
    expect(result.current.state).toEqual({ kind: 'loading' });
    await waitFor(() => expect(result.current.state.kind).toBe('ready'));
    expect(result.current.state).toMatchObject({ kind: 'ready', totalBytes: 100 });
  });

  it('ignores a list that arrives after the window was closed', async () => {
    let release: (v: SessionSummary[]) => void = () => undefined;
    const slow: SessionLogStore = {
      ...store,
      listSessions: () => new Promise<SessionSummary[]>((resolve) => (release = resolve)),
    };
    begin(slow);
    const { result, unmount } = renderHook(() => useSessionLogs());
    unmount();
    await act(async () => {
      release([summary('late')]);
    });
    expect(result.current.state).toEqual({ kind: 'loading' });
  });

  it('ignores a failure that arrives after closing', async () => {
    let fail: (e: unknown) => void = () => undefined;
    const slow: SessionLogStore = {
      ...store,
      listSessions: () => new Promise<SessionSummary[]>((_resolve, reject) => (fail = reject)),
    };
    begin(slow);
    const { result, unmount } = renderHook(() => useSessionLogs());
    unmount();
    await act(async () => {
      fail(new SessionLogStoreError('quota'));
    });
    expect(result.current.state).toEqual({ kind: 'loading' });
  });

  it('with no logger running the state is unavailable, and every action refuses', async () => {
    const { result } = renderHook(() => useSessionLogs());
    await waitFor(() => expect(result.current.state).toEqual({ kind: 'unavailable', reason: 'unavailable' }));
    expect(await result.current.download('a')).toEqual({ ok: false, reason: 'failed' });
    expect(await result.current.remove('a')).toEqual({ ok: false, reason: 'failed' });
    expect(result.current.previewLimit(10)).toEqual([]);
  });

  it('a refresh asked for after the window closed changes nothing, with or without a logger', async () => {
    const { result, unmount } = renderHook(() => useSessionLogs());
    await waitFor(() => expect(result.current.state.kind).toBe('unavailable'));
    unmount();
    await expect(result.current.refresh()).resolves.toBeUndefined();
  });

  it('refuses to download or delete an id that is not in the list', async () => {
    begin();
    const { result } = renderHook(() => useSessionLogs());
    await waitFor(() => expect(result.current.state.kind).toBe('ready'));
    expect(await result.current.download('nope')).toEqual({ ok: false, reason: 'missing' });
    expect(await result.current.remove('nope')).toEqual({ ok: false, reason: 'missing' });
  });

  it('previews nothing for no limit, and applying a limit stores it and deletes what no longer fits', async () => {
    await store.createSession(summary('old', { startedAt: 1, bytes: 800 }));
    await store.createSession(summary('new', { startedAt: 2, bytes: 800 }));
    begin();
    const { result } = renderHook(() => useSessionLogs());
    await waitFor(() => expect(result.current.state.kind).toBe('ready'));
    expect(result.current.previewLimit(undefined)).toEqual([]);
    expect(result.current.previewLimit(1000).map((s) => s.id)).toEqual(['old']);

    await act(async () => {
      await result.current.applyLimit(1000);
    });
    expect((await store.listSessions()).map((s) => s.id)).toEqual(['new']);
    expect(result.current.settings.limitBytes).toBe(1000);
  });

  it('the mode follows the settings funnel', async () => {
    begin();
    const { result } = renderHook(() => useSessionLogs());
    await waitFor(() => expect(result.current.state.kind).toBe('ready'));
    act(() => result.current.setMode('always'));
    expect(result.current.settings.mode).toBe('always');
    act(() => {
      setSessionLogSettings({ mode: 'off' });
    });
    expect(result.current.settings.mode).toBe('off');
  });
});
