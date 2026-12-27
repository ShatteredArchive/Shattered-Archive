import { act, renderHook } from '@testing-library/react';
import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { startHiddenInputTracking } from '../features/hiddenInput/hiddenInputState';
import { useGameConnection } from './useGameConnection';

/** A stand-in for the browser WebSocket that records what the client writes and lets the test play the server. */
class FakeSocket {
  static readonly OPEN = 1;
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  private handlers: Record<string, Array<(ev: unknown) => void>> = {};
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: unknown) => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void) {
    this.handlers[type] = (this.handlers[type] ?? []).filter((h) => h !== fn);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  emit(type: string, ev: unknown = {}) {
    for (const h of [...(this.handlers[type] ?? [])]) h(ev);
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.emit('open');
  }
  server(message: object) {
    this.emit('message', { data: JSON.stringify(message) });
  }
}

const realSocket = global.WebSocket;
const stops: Array<() => void> = [];
let events: string[];
let echoes: string[];

beforeEach(() => {
  FakeSocket.instances = [];
  (global as unknown as { WebSocket: unknown }).WebSocket = FakeSocket;
  events = [];
  echoes = [];
  for (const name of ['game:remote-server:open', 'game:remote-server:close', 'game:remote-server:raw', 'game:socket-error']) {
    stops.push(ListenEvent(name, () => events.push(name), { key: `useGameConnection.test::${name}` }));
  }
  stops.push(
    ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => echoes.push(p.rawText), {
      key: 'useGameConnection.test::terminal',
    }),
  );
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  (global as unknown as { WebSocket: unknown }).WebSocket = realSocket;
});

const sendCommand = (cmd: string) => act(() => DispatchEvent('shatteredarchive:send-command', { cmd }));
const sentData = (socket: FakeSocket) => socket.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'data');

function connect() {
  const hook = renderHook(() => useGameConnection());
  act(() => hook.result.current.connect('simulacrum.shatteredarchive.dev', 65001));
  return hook;
}

describe('a command while there is no open socket', () => {
  it('is neither echoed nor sent before the socket opens, after it closes, or after a disconnect', () => {
    const { result, unmount } = connect();
    const socket = FakeSocket.instances[0];

    sendCommand('look');
    expect(echoes).toEqual([]);

    act(() => socket.open());
    sendCommand('look');
    expect(echoes).toHaveLength(1);
    expect(sentData(socket)).toEqual([{ type: 'data', data: 'look' }]);

    act(() => {
      socket.close();
      socket.emit('close');
    });
    sendCommand('score');
    expect(echoes).toHaveLength(1);
    expect(sentData(socket)).toHaveLength(1);

    act(() => result.current.disconnect());
    sendCommand('score');
    expect(echoes).toHaveLength(1);
    unmount();
  });
});

describe('events of a replaced socket', () => {
  it('are ignored, so the new connection stays up', () => {
    const { result, unmount } = connect();
    const first = FakeSocket.instances[0];
    act(() => first.open());
    act(() => result.current.connect('simulacrum.shatteredarchive.dev', 65001));
    const second = FakeSocket.instances[1];
    act(() => second.open());
    expect(result.current.isConnected).toBe(true);
    events.length = 0;

    // the old socket reports late
    act(() => {
      first.emit('close');
      first.emit('error');
      first.emit('open');
      first.server({ type: 'raw', data: 'stale\n\r' });
    });

    expect(events).toEqual([]);
    expect(result.current.isConnected).toBe(true);
    expect(result.current.lastError).toBeNull();

    act(() => second.server({ type: 'raw', data: 'fresh\n\r' }));
    expect(events).toEqual(['game:remote-server:raw']);
    unmount();
  });

  it('still reports a close and an error of the current socket', () => {
    const { result, unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    events.length = 0;

    act(() => {
      socket.emit('error');
      socket.emit('close');
    });

    expect(events).toEqual(['game:socket-error', 'game:remote-server:close']);
    expect(result.current.isConnected).toBe(false);
    expect(result.current.lastError).toBe('WebSocket error');
    unmount();
  });

  it('announces one close when the server ends the session, not a second one from the closed socket', () => {
    const { result, unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    events.length = 0;

    act(() => socket.server({ type: 'close', reason: 'bye' }));
    const afterServerClose = events.length;
    act(() => socket.emit('close'));

    expect(events).toHaveLength(afterServerClose);
    expect(result.current.isConnected).toBe(false);
    unmount();
  });
});

describe('what other features hear while the game asks for a password (C4, C17, E7)', () => {
  const SOH = '\u0001';
  let heard: string[];
  let stopTracking: () => void;
  let stopHearing: () => void;

  beforeEach(() => {
    heard = [];
    stopTracking = startHiddenInputTracking();
    stopHearing = ListenEvent<{ text: string }>('shatteredarchive:command-sent', (p) => heard.push(p.text), {
      key: 'useGameConnection.test::command-sent',
    });
  });

  afterEach(() => {
    stopHearing();
    stopTracking();
  });

  const raw = (payload: string) => act(() => DispatchEvent('game:remote-server:raw', { payload }));

  it('announces an empty text for a typed line and for a script line, while the socket still gets the real text', () => {
    const { result, unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    raw(`Password: ${SOH}`);

    act(() => result.current.sendRaw('hunter2'));
    sendCommand('p4ss;word');

    expect(heard).toEqual(['', '']);
    expect(sentData(socket).map((m) => m.data)).toEqual(['hunter2', 'p4ss;word']);
    unmount();
  });

  it('still echoes a script line as before (the redaction is the announcement only)', () => {
    const { unmount } = connect();
    act(() => FakeSocket.instances[0].open());
    raw(SOH);

    sendCommand('look');

    expect(echoes).toHaveLength(1);
    expect(echoes[0]).toContain('look');
    unmount();
  });

  it('announces the real text again once the span has closed', () => {
    const { result, unmount } = connect();
    act(() => FakeSocket.instances[0].open());
    raw(SOH);
    act(() => result.current.sendRaw('hunter2'));
    raw(SOH);

    act(() => result.current.sendRaw('look'));
    sendCommand('score');

    expect(heard).toEqual(['', 'look', 'score']);
    unmount();
  });
});

describe('the client\u2019s own terminal lines reach the server log as client-log messages', () => {
  const printed = (rawText: string) => act(() => DispatchEvent('shatteredarchive:write-terminal', { rawText }));
  const logged = (socket: FakeSocket) => socket.sent.map((m) => JSON.parse(m)).filter((m) => m.type === 'client-log');

  it('sends a tagged line as a client-log message, not as data, and not the echo of a command', () => {
    const { unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    printed('\u001b[1;33m[QuestBot] The shortcut walk failed (the walk ended): recalling.\u001b[0m\r\n');
    sendCommand('look'); // its echo is not a client line
    expect(logged(socket)).toEqual([
      { type: 'client-log', source: 'questbot', text: 'The shortcut walk failed (the walk ended): recalling.' },
    ]);
    expect(sentData(socket)).toEqual([{ type: 'data', data: 'look' }]);
    unmount();
  });

  it('sends nothing while the socket is not open, while the game asks for a password, or for text that is not a string', () => {
    const stopTracking = startHiddenInputTracking();
    const { unmount } = connect();
    const socket = FakeSocket.instances[0];
    printed('[route] before the socket opened');
    act(() => socket.open());
    act(() => DispatchEvent('game:remote-server:raw', { payload: 'Password: \u0001' }));
    printed('[route] while the password prompt is open');
    act(() => DispatchEvent('shatteredarchive:write-terminal', { rawText: 42 }));
    act(() => DispatchEvent('shatteredarchive:write-terminal', {}));
    expect(logged(socket)).toEqual([]);
    unmount();
    stopTracking();
  });

  it('survives a socket that refuses the send', () => {
    const { unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    const send = jest.spyOn(socket, 'send').mockImplementation(() => {
      throw new Error('closing');
    });
    expect(() => printed('[route] a line the socket refuses')).not.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('stops sending once the hook is gone', () => {
    const { unmount } = connect();
    const socket = FakeSocket.instances[0];
    act(() => socket.open());
    unmount();
    printed('[route] after unmount');
    expect(logged(socket)).toEqual([]);
  });
});
