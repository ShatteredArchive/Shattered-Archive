import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import {
  HIDDEN_INPUT_LISTENER_KEYS,
  isHiddenInputOpen,
  startHiddenInputTracking,
  subscribeHiddenInput,
} from './hiddenInputState';

const SOH = '\u0001';
const FIVE_MINUTES = 5 * 60 * 1000;

function raw(payload: unknown) {
  DispatchEvent('game:remote-server:raw', { type: 'raw', payload });
}
function open() {
  DispatchEvent('game:remote-server:open', { type: 'socket-opened', host: 'mud.example.test', port: 4000 });
}
function close() {
  DispatchEvent('game:remote-server:close', { type: 'socket-closed' });
}

/** Every change the tracker reports, as the value `isHiddenInputOpen()` has at that moment. */
function watch() {
  const seen: boolean[] = [];
  const off = subscribeHiddenInput(() => seen.push(isHiddenInputOpen()));
  return { seen, off };
}

let stop: () => void = () => undefined;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-16T10:00:00Z') });
});

afterEach(() => {
  stop();
  jest.useRealTimers();
});

describe('hidden input tracker', () => {
  it('is closed at the start and when nothing has been heard', () => {
    stop = startHiddenInputTracking();
    expect(isHiddenInputOpen()).toBe(false);
    raw('You are in the Example Realm.');
    expect(isHiddenInputOpen()).toBe(false);
  });

  it('opens on the chunk holding the first mark and closes on the chunk holding the next (C11)', () => {
    stop = startHiddenInputTracking();
    const { seen } = watch();
    raw(`Password: ${SOH}`);
    expect(isHiddenInputOpen()).toBe(true);
    raw('more text without a mark');
    expect(isHiddenInputOpen()).toBe(true);
    raw(`${SOH}\r\nWelcome.`);
    expect(isHiddenInputOpen()).toBe(false);
    expect(seen).toEqual([true, false]);
  });

  it('opens on a chunk that holds both marks, as the gate counts one flip per chunk (E15)', () => {
    stop = startHiddenInputTracking();
    raw(`${SOH}Password:${SOH}`);
    expect(isHiddenInputOpen()).toBe(true);
    raw(SOH);
    expect(isHiddenInputOpen()).toBe(false);
  });

  it('ignores an event whose payload is not text', () => {
    stop = startHiddenInputTracking();
    const { seen } = watch();
    raw(undefined);
    raw(42);
    raw({ data: SOH });
    expect(isHiddenInputOpen()).toBe(false);
    expect(seen).toEqual([]);
  });

  it('ends the span by itself after 5 minutes, with no further chunk, and tells subscribers once (E1)', () => {
    stop = startHiddenInputTracking();
    const { seen } = watch();
    raw(SOH);
    jest.advanceTimersByTime(FIVE_MINUTES - 1);
    expect(isHiddenInputOpen()).toBe(true);
    jest.advanceTimersByTime(1);
    expect(isHiddenInputOpen()).toBe(false);
    jest.advanceTimersByTime(FIVE_MINUTES);
    expect(seen).toEqual([true, false]);
    // The gate forgot it too: the next mark starts a new span instead of closing a stale one.
    raw(SOH);
    expect(isHiddenInputOpen()).toBe(true);
  });

  it('leaves no timer behind once the span closes on its own closing mark', () => {
    stop = startHiddenInputTracking();
    raw(SOH);
    expect(jest.getTimerCount()).toBe(1);
    raw(SOH);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('closes on a close event, and a second close changes nothing and tells nobody (C14)', () => {
    stop = startHiddenInputTracking();
    raw(SOH);
    const { seen } = watch();
    close();
    close();
    expect(isHiddenInputOpen()).toBe(false);
    expect(seen).toEqual([false]);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('never carries a span into the next connection (C15)', () => {
    stop = startHiddenInputTracking();
    raw(SOH);
    close();
    open();
    raw('You are in the Example Realm.');
    expect(isHiddenInputOpen()).toBe(false);
    // A span left open when a new connection opens is dropped too, and the gate forgets it: one mark opens a fresh one.
    raw(SOH);
    open();
    expect(isHiddenInputOpen()).toBe(false);
    raw(SOH);
    expect(isHiddenInputOpen()).toBe(true);
  });

  it('is one tracker when started twice (StrictMode): one flip per chunk (C13)', () => {
    const first = startHiddenInputTracking();
    const second = startHiddenInputTracking();
    expect(second).toBe(first);
    stop = first;
    const { seen } = watch();
    raw(SOH);
    raw(SOH);
    expect(seen).toEqual([true, false]);
  });

  it('does not displace a listener the app already has on the same events, before, during and after (C12)', () => {
    const heard: string[] = [];
    const offs = ['game:remote-server:raw', 'game:remote-server:open', 'game:remote-server:close'].map((name) =>
      ListenEvent<object>(name, () => heard.push(name)),
    );
    stop = startHiddenInputTracking();
    raw('a');
    open();
    close();
    expect(heard).toEqual(['game:remote-server:raw', 'game:remote-server:open', 'game:remote-server:close']);
    stop();
    heard.length = 0;
    raw('b');
    open();
    close();
    expect(heard).toEqual(['game:remote-server:raw', 'game:remote-server:open', 'game:remote-server:close']);
    offs.forEach((off) => off());
    expect(HIDDEN_INPUT_LISTENER_KEYS.raw).toBe('hiddenInput::game:remote-server:raw');
  });

  it('leaves no listener and no timer after stop, closes an open span once, and a second stop is harmless', () => {
    const first = startHiddenInputTracking();
    raw(SOH);
    const { seen } = watch();
    first();
    first();
    expect(isHiddenInputOpen()).toBe(false);
    expect(seen).toEqual([false]);
    expect(jest.getTimerCount()).toBe(0);
    raw(SOH);
    expect(isHiddenInputOpen()).toBe(false);
    // A fresh start after a stop works again (hot reload).
    stop = startHiddenInputTracking();
    raw(SOH);
    expect(isHiddenInputOpen()).toBe(true);
  });

  it('tells subscribers only about a change, and a subscriber that leaves mid-call does not hide the change from another', () => {
    stop = startHiddenInputTracking();
    const calls: string[] = [];
    const offFirst = subscribeHiddenInput(() => {
      calls.push('first');
      offFirst();
    });
    subscribeHiddenInput(() => calls.push('second'));
    raw('no mark');
    expect(calls).toEqual([]);
    raw(SOH);
    expect(calls).toEqual(['first', 'second']);
    raw('hidden text');
    raw(SOH);
    expect(calls).toEqual(['first', 'second', 'second']);
  });

  it('uses the clock and the timers it is given', () => {
    const set = jest.fn(() => 'handle');
    const clear = jest.fn();
    stop = startHiddenInputTracking({ now: () => 1_000, timers: { set, clear } });
    raw(SOH);
    expect(set).toHaveBeenCalledWith(expect.any(Function), FIVE_MINUTES);
    raw(SOH);
    expect(clear).toHaveBeenCalledWith('handle');
    expect(jest.getTimerCount()).toBe(0);
  });
});
