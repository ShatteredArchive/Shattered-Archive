// What the player chose for session logging, kept in the browser. Two places, because the choices live differently:
//  - "always" and the size limit last across visits: localStorage, key LOCAL_KEY.
//  - "this browser session" lasts until the tab is closed: sessionStorage, key SESSION_KEY.
// Only values that differ from the defaults are stored (the default is "off, no limit", and a later change to a default
// must reach players who never chose), so a player on the defaults has no key at all.

export type SessionLogMode = 'off' | 'session' | 'always';

export interface SessionLogSettings {
  mode: SessionLogMode;
  /** The most the stored sessions may take, in bytes. `undefined` is "no limit": the only value that means it. */
  limitBytes?: number;
}

export const SESSION_LOG_SETTINGS_KEY = 'shatteredarchive.sessionLog.settings.v1';
export const SESSION_LOG_THIS_SESSION_KEY = 'shatteredarchive.sessionLog.thisSession.v1';

export const DEFAULT_SESSION_LOG_SETTINGS: SessionLogSettings = { mode: 'off' };

type Listener = (settings: SessionLogSettings) => void;

const listeners = new Set<Listener>();
let warned = false;

/** One fixed line, once: it names no game text, setting value or key content. */
function warnOnce(): void {
  if (warned) return;
  warned = true;
  console.warn('[session-log] browser storage for the session log settings is not available');
}

/** A limit is a positive whole number of bytes that is safe to count with. Anything else (0, '0', null, NaN, 1.5) is not one. */
export function normalizeLimitBytes(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** The settings as they are now, normalised: whatever is in storage (edited by hand, or written by a later version) is made valid. */
export function getSessionLogSettings(): SessionLogSettings {
  let always = false;
  let limitBytes: number | undefined;
  let thisSession = false;
  try {
    const raw = localStorage.getItem(SESSION_LOG_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { always?: unknown; limitBytes?: unknown } | null;
      always = parsed?.always === true;
      limitBytes = normalizeLimitBytes(parsed?.limitBytes);
    }
  } catch {
    warnOnce();
  }
  try {
    thisSession = sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY) === '1';
  } catch {
    warnOnce();
  }
  const mode: SessionLogMode = always ? 'always' : thisSession ? 'session' : 'off';
  return limitBytes === undefined ? { mode } : { mode, limitBytes };
}

/**
 * The one way settings are written (the window, a test, and a second tab's change all end up reading through
 * getSessionLogSettings). Returns false when the browser would not store them. Subscribers are told after a write.
 */
export function setSessionLogSettings(next: SessionLogSettings): boolean {
  const limitBytes = normalizeLimitBytes(next.limitBytes);
  let ok = true;

  try {
    const stored: { always?: true; limitBytes?: number } = {};
    if (next.mode === 'always') stored.always = true;
    if (limitBytes !== undefined) stored.limitBytes = limitBytes;
    if (Object.keys(stored).length === 0) localStorage.removeItem(SESSION_LOG_SETTINGS_KEY);
    else localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify(stored));
  } catch {
    warnOnce();
    ok = false;
  }

  try {
    if (next.mode === 'session') sessionStorage.setItem(SESSION_LOG_THIS_SESSION_KEY, '1');
    else sessionStorage.removeItem(SESSION_LOG_THIS_SESSION_KEY);
  } catch {
    warnOnce();
    ok = false;
  }

  notify();
  return ok;
}

function notify(): void {
  const settings = getSessionLogSettings();
  for (const listener of [...listeners]) {
    try {
      listener(settings);
    } catch {
      // A faulty subscriber must not stop the others.
    }
  }
}

/**
 * Hear every change: a write in this tab, and a write by another tab (the browser's `storage` event, which fires only
 * in the OTHER tabs). The listener always gets freshly normalised settings. Returns the unsubscribe function.
 */
export function subscribeSessionLogSettings(listener: Listener): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // key is null when another tab cleared storage.
    if (event.key === null || event.key === SESSION_LOG_SETTINGS_KEY) listener(getSessionLogSettings());
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

// ---- the limit as the player types it ----------------------------------------------------------------------------

export type LimitUnit = 'KB' | 'MB' | 'GB';

const UNIT_BYTES: Record<LimitUnit, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

export type LimitParse =
  | { ok: true; bytes: number | undefined }
  | { ok: false; reason: 'not-a-number' | 'not-positive' | 'too-small' | 'too-large' };

/**
 * Strict: an empty field is "no limit"; digits with an optional decimal part are a size; anything else is refused, so a
 * typo never turns into a limit. A size is rounded to a whole byte and must be at least one. KB, MB and GB are 1024-based.
 */
export function parseLimitInput(text: string, unit: LimitUnit): LimitParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, bytes: undefined };
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return { ok: false, reason: 'not-a-number' };
  const value = Number(trimmed);
  if (!(value > 0)) return { ok: false, reason: 'not-positive' };
  const bytes = Math.round(value * UNIT_BYTES[unit]);
  if (bytes < 1) return { ok: false, reason: 'too-small' };
  if (!Number.isSafeInteger(bytes)) return { ok: false, reason: 'too-large' };
  return { ok: true, bytes };
}
