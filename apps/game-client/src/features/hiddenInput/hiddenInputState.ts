import { SohGate, SOH_MAX_SUPPRESS_MS } from '@shatteredarchive/utils-global';

import { ListenEvent } from '../event-emitter/event-dispatcher';

/**
 * Listener keys. The event bus keeps ONE listener per key and a default-key listener replaces any other on the same
 * event, so the tracker uses keys of its own and never displaces (or is displaced by) a feature that listens to the same
 * events (EVENTBUS-01).
 */
export const HIDDEN_INPUT_LISTENER_KEYS = {
  open: 'hiddenInput::game:remote-server:open',
  raw: 'hiddenInput::game:remote-server:raw',
  close: 'hiddenInput::game:remote-server:close',
} as const;

const RAW_EVENT = 'game:remote-server:raw';

/** What the terminal shows for a line sent while the span is open: the same eight dots whatever was typed, even nothing. */
export const HIDDEN_INPUT_DOTS = '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022';

export interface HiddenInputTrackingOptions {
  now?: () => number;
  timers?: {
    set: (fn: () => void, ms: number) => unknown;
    clear: (handle: unknown) => void;
  };
}

let isOpen = false;
const subscribers = new Set<() => void>();
let running: (() => void) | null = null;

/** True while the game has opened a hidden-input span (the two SOH marks around a password prompt) and not yet closed it. */
export function isHiddenInputOpen(): boolean {
  return isOpen;
}

/** Calls `callback` when the span opens or closes (not otherwise). Returns the function that removes it. */
export function subscribeHiddenInput(callback: () => void): () => void {
  subscribers.add(callback);
  return () => {
    subscribers.delete(callback);
  };
}

function setOpen(next: boolean): void {
  if (isOpen === next) return;
  isOpen = next;
  // A copy, so a subscriber that unsubscribes while being called cannot skip another.
  for (const callback of [...subscribers]) callback();
}

/**
 * Learn from the game's raw text whether a hidden-input span is open. Safe to call twice (React StrictMode, hot
 * reload): the second call returns the first call's stop function and changes nothing, so exactly one gate hears each
 * chunk (EVENTBUS-02). The stop function removes every listener and the timer and closes the span.
 *
 * It owns a `SohGate` of its own: the session logger has another, because the logger's gate must keep following the
 * stream whether or not this tracker runs, and the tracker's span ends on events the logger's gate never sees.
 */
export function startHiddenInputTracking(options: HiddenInputTrackingOptions = {}): () => void {
  if (running) return running;

  const gate = new SohGate({ enabled: true, sohToggleEventTypes: [RAW_EVENT], now: options.now });
  const timers = options.timers ?? {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  let timer: unknown = null;

  const clearTimer = () => {
    if (timer !== null) timers.clear(timer);
    timer = null;
  };

  /** The span is over: forget the gate's state for it, stop the timer, tell the subscribers once. */
  const closeSpan = () => {
    clearTimer();
    gate.endConnection('');
    setOpen(false);
  };

  const offRaw = ListenEvent<{ payload?: unknown }>(
    RAW_EVENT,
    (event) => {
      if (typeof event?.payload !== 'string') return;
      gate.shouldDrop(RAW_EVENT, event.payload);
      const open = gate.isOpen();
      if (open === isOpen) return;
      clearTimer();
      setOpen(open);
      // An unpaired mark would leave the field masked for ever: the gate lets it go after 5 minutes but only notices on
      // the next chunk, so the tracker ends the span on its own clock.
      if (open) timer = timers.set(closeSpan, SOH_MAX_SUPPRESS_MS);
    },
    { key: HIDDEN_INPUT_LISTENER_KEYS.raw },
  );
  // A new connection or a closed one never inherits a span (CONNLIFE-02); a second close changes nothing (CONNLIFE-01).
  const offOpen = ListenEvent<object>('game:remote-server:open', closeSpan, { key: HIDDEN_INPUT_LISTENER_KEYS.open });
  const offClose = ListenEvent<object>('game:remote-server:close', closeSpan, { key: HIDDEN_INPUT_LISTENER_KEYS.close });

  const stop = () => {
    if (running !== stop) return;
    running = null;
    offRaw();
    offOpen();
    offClose();
    closeSpan();
  };

  running = stop;
  return stop;
}
