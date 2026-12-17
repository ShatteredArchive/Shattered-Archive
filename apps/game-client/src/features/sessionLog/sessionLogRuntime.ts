import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { SessionLogRecorder, type RecorderNotice, type RecorderTimers } from './sessionLogRecorder';
import { getSessionLogSettings, subscribeSessionLogSettings, type SessionLogSettings } from './sessionLogSettings';
import { indexedDbSessionLogStore, type SessionLogStore } from './sessionLogStore';

/**
 * Listener keys. The event bus keeps ONE listener per key and a default-key listener replaces any other on the same
 * event, so the recorder uses keys of its own and never displaces (or is displaced by) a feature that listens to the
 * same events (EVENTBUS-01).
 */
export const SESSION_LOG_LISTENER_KEYS = {
  open: 'sessionLog::game:remote-server:open',
  raw: 'sessionLog::game:remote-server:raw',
  close: 'sessionLog::game:remote-server:close',
  sent: 'sessionLog::shatteredarchive:command-sent',
} as const;

export interface SessionLogRuntimeOptions {
  store?: SessionLogStore;
  now?: () => number;
  newId?: () => string;
  timers?: RecorderTimers;
}

export interface SessionLogRuntime {
  recorder: SessionLogRecorder;
  store: SessionLogStore;
}

let running: { runtime: SessionLogRuntime; stop: () => void } | null = null;

/** The recorder and store of the running logger, for the window; null before `startSessionLog` and after its stop. */
export function getSessionLogRuntime(): SessionLogRuntime | null {
  return running?.runtime ?? null;
}

function defaultNewId(): string {
  const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
  return c?.randomUUID ? c.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** One local line in the terminal. It never carries game text, a host or a setting value. */
function writeNotice(notice: RecorderNotice): void {
  const ESC = String.fromCharCode(27);
  const body =
    notice.kind === 'limit-reached'
      ? 'The size limit was reached, so this session is no longer being recorded. Older sessions can be deleted in Game > Settings > Session Logs.'
      : 'Writing to browser storage failed, so this session is no longer being recorded.';
  DispatchEvent('shatteredarchive:write-terminal', {
    rawText: `\r\n${ESC}[1;93m[session log]${ESC}[0m ${ESC}[93m${body}${ESC}[0m\r\n`,
  });
}

/**
 * Start recording sessions as the player's settings say. Safe to call twice (React StrictMode, hot reload): the second
 * call returns the first call's stop function and changes nothing, so exactly one recorder feeds the store (EVENTBUS-02).
 * The stop function removes every listener and ends the session being written.
 */
export function startSessionLog(options: SessionLogRuntimeOptions = {}): () => void {
  if (running) return running.stop;

  const store = options.store ?? indexedDbSessionLogStore();
  const recorder = new SessionLogRecorder({
    store,
    now: options.now ?? (() => Date.now()),
    newId: options.newId ?? defaultNewId,
    timers: options.timers ?? {
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
    notify: writeNotice,
  });

  const apply = (settings: SessionLogSettings) => {
    recorder.setLimit(settings.limitBytes);
    recorder.setEnabled(settings.mode !== 'off');
  };
  apply(getSessionLogSettings());
  const offSettings = subscribeSessionLogSettings(apply);

  const offOpen = ListenEvent<{ host?: unknown; port?: unknown }>(
    'game:remote-server:open',
    (event) => {
      // Read now, from the event itself: the connection state may change before anything reads it later (CONNLIFE-03).
      recorder.onOpen(typeof event?.host === 'string' ? event.host : '', typeof event?.port === 'number' ? event.port : 0);
    },
    { key: SESSION_LOG_LISTENER_KEYS.open },
  );
  const offRaw = ListenEvent<{ payload?: unknown; receivedTimestamp?: unknown }>(
    'game:remote-server:raw',
    (event) => {
      if (typeof event?.payload !== 'string') return;
      const at = typeof event.receivedTimestamp === 'string' ? Date.parse(event.receivedTimestamp) : Number.NaN;
      recorder.onRaw(event.payload, at);
    },
    { key: SESSION_LOG_LISTENER_KEYS.raw },
  );
  const offClose = ListenEvent<object>('game:remote-server:close', () => recorder.onClose(), {
    key: SESSION_LOG_LISTENER_KEYS.close,
  });
  const offSent = ListenEvent<{ text?: unknown }>(
    'shatteredarchive:command-sent',
    (event) => {
      if (typeof event?.text === 'string') recorder.onCommand(event.text);
    },
    { key: SESSION_LOG_LISTENER_KEYS.sent },
  );

  const onPageHide = () => recorder.onPageHide();
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') recorder.onPageHide();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);

  const stop = () => {
    if (running?.stop !== stop) return;
    running = null;
    offSettings();
    offOpen();
    offRaw();
    offClose();
    offSent();
    window.removeEventListener('pagehide', onPageHide);
    document.removeEventListener('visibilitychange', onVisibility);
    void recorder.dispose();
  };

  running = { runtime: { recorder, store }, stop };
  return stop;
}
