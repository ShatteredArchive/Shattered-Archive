import {
  DEFAULT_SESSION_LOG_SETTINGS,
  SESSION_LOG_SETTINGS_KEY,
  SESSION_LOG_THIS_SESSION_KEY,
  getSessionLogSettings,
  normalizeLimitBytes,
  parseLimitInput,
  setSessionLogSettings,
  subscribeSessionLogSettings,
} from './sessionLogSettings';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('normalizeLimitBytes (C2: one normaliser for every route in)', () => {
  it.each([
    [0, undefined],
    ['0', undefined],
    [null, undefined],
    [undefined, undefined],
    [NaN, undefined],
    [Infinity, undefined],
    [-5, undefined],
    [1.5, undefined],
    ['1024', undefined],
    [Number.MAX_SAFE_INTEGER + 2, undefined],
    [1, 1],
    [1024, 1024],
    [5 * 1024 ** 3, 5 * 1024 ** 3],
  ])('%p becomes %p', (input, expected) => {
    expect(normalizeLimitBytes(input)).toBe(expected);
  });
});

describe('getSessionLogSettings', () => {
  it('is off with no limit when nothing is stored', () => {
    expect(getSessionLogSettings()).toEqual(DEFAULT_SESSION_LOG_SETTINGS);
  });

  it('reads always and a limit from local storage', () => {
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify({ always: true, limitBytes: 2048 }));
    expect(getSessionLogSettings()).toEqual({ mode: 'always', limitBytes: 2048 });
  });

  it('reads this-browser-session from session storage', () => {
    sessionStorage.setItem(SESSION_LOG_THIS_SESSION_KEY, '1');
    expect(getSessionLogSettings()).toEqual({ mode: 'session' });
  });

  it('prefers always over this-session when both are set', () => {
    sessionStorage.setItem(SESSION_LOG_THIS_SESSION_KEY, '1');
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify({ always: true }));
    expect(getSessionLogSettings().mode).toBe('always');
  });

  it('normalises a hand-edited limit instead of trusting it', () => {
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify({ always: 'yes', limitBytes: '0' }));
    expect(getSessionLogSettings()).toEqual({ mode: 'off' });
  });

  it('treats unparseable stored text as the defaults and warns once, with fixed text', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, '{not json');
    expect(getSessionLogSettings()).toEqual({ mode: 'off' });
    expect(getSessionLogSettings()).toEqual({ mode: 'off' });
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
    for (const call of warn.mock.calls) expect(String(call[0])).not.toContain('{not json');
    warn.mockRestore();
  });

  it('survives storage that throws on read', () => {
    const local = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(getSessionLogSettings()).toEqual({ mode: 'off' });
    local.mockRestore();
  });

  it('treats a stored "null" as the defaults', () => {
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, 'null');
    expect(getSessionLogSettings()).toEqual({ mode: 'off' });
  });
});

describe('setSessionLogSettings (C1, C2, C4: one write funnel)', () => {
  it('writes nothing for the defaults and removes a key left by an earlier choice (C1)', () => {
    setSessionLogSettings({ mode: 'always', limitBytes: 4096 });
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).not.toBeNull();
    setSessionLogSettings({ mode: 'off' });
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY)).toBeNull();
  });

  it('stores always and the limit together, and reads them back', () => {
    expect(setSessionLogSettings({ mode: 'always', limitBytes: 1024 })).toBe(true);
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ always: true, limitBytes: 1024 });
    expect(getSessionLogSettings()).toEqual({ mode: 'always', limitBytes: 1024 });
  });

  it('keeps a limit while logging is off', () => {
    setSessionLogSettings({ mode: 'off', limitBytes: 1024 });
    expect(getSessionLogSettings()).toEqual({ mode: 'off', limitBytes: 1024 });
  });

  it('this-session sets the session key and leaves local storage clean', () => {
    setSessionLogSettings({ mode: 'session' });
    expect(sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY)).toBe('1');
    expect(localStorage.getItem(SESSION_LOG_SETTINGS_KEY)).toBeNull();
    expect(getSessionLogSettings()).toEqual({ mode: 'session' });
  });

  it('moving from this-session to always clears the session key', () => {
    setSessionLogSettings({ mode: 'session' });
    setSessionLogSettings({ mode: 'always' });
    expect(sessionStorage.getItem(SESSION_LOG_THIS_SESSION_KEY)).toBeNull();
  });

  it.each([0, NaN, -1, 1.5])('drops an invalid limit %p instead of storing it', (limitBytes) => {
    setSessionLogSettings({ mode: 'always', limitBytes });
    expect(JSON.parse(localStorage.getItem(SESSION_LOG_SETTINGS_KEY) as string)).toEqual({ always: true });
  });

  it('reports false when the browser refuses both writes, and still notifies', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const remove = jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const seen: unknown[] = [];
    const off = subscribeSessionLogSettings((s) => seen.push(s));
    expect(setSessionLogSettings({ mode: 'always' })).toBe(false);
    expect(setSessionLogSettings({ mode: 'off' })).toBe(false);
    expect(seen).toHaveLength(2);
    off();
    set.mockRestore();
    remove.mockRestore();
    warn.mockRestore();
  });
});

describe('subscribeSessionLogSettings (C3, E10)', () => {
  it('tells a subscriber the new settings after each write and stops after unsubscribe', () => {
    const seen: unknown[] = [];
    const off = subscribeSessionLogSettings((s) => seen.push(s));
    setSessionLogSettings({ mode: 'always', limitBytes: 10 });
    setSessionLogSettings({ mode: 'off' });
    expect(seen).toEqual([{ mode: 'always', limitBytes: 10 }, { mode: 'off' }]);
    off();
    setSessionLogSettings({ mode: 'always' });
    expect(seen).toHaveLength(2);
  });

  it('one faulty subscriber does not stop the others', () => {
    const seen: unknown[] = [];
    const offBad = subscribeSessionLogSettings(() => {
      throw new Error('boom');
    });
    const offGood = subscribeSessionLogSettings((s) => seen.push(s));
    setSessionLogSettings({ mode: 'always' });
    expect(seen).toEqual([{ mode: 'always' }]);
    offBad();
    offGood();
  });

  it('a second tab changing the setting arrives through the storage event, normalised (E10)', () => {
    const seen: unknown[] = [];
    const off = subscribeSessionLogSettings((s) => seen.push(s));
    localStorage.setItem(SESSION_LOG_SETTINGS_KEY, JSON.stringify({ always: true, limitBytes: 0 }));
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOG_SETTINGS_KEY }));
    expect(seen).toEqual([{ mode: 'always' }]);
    off();
  });

  it('a second tab clearing all storage (key null) re-reads too', () => {
    const seen: unknown[] = [];
    const off = subscribeSessionLogSettings((s) => seen.push(s));
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(seen).toEqual([{ mode: 'off' }]);
    off();
  });

  it('ignores storage events about other keys, and ignores all after unsubscribe', () => {
    const seen: unknown[] = [];
    const off = subscribeSessionLogSettings((s) => seen.push(s));
    window.dispatchEvent(new StorageEvent('storage', { key: 'something.else' }));
    expect(seen).toEqual([]);
    off();
    window.dispatchEvent(new StorageEvent('storage', { key: SESSION_LOG_SETTINGS_KEY }));
    expect(seen).toEqual([]);
  });
});

describe('parseLimitInput (E6)', () => {
  it('an empty or blank field means no limit', () => {
    expect(parseLimitInput('', 'MB')).toEqual({ ok: true, bytes: undefined });
    expect(parseLimitInput('   ', 'GB')).toEqual({ ok: true, bytes: undefined });
  });

  it.each([
    ['1', 'KB', 1024],
    ['1', 'MB', 1024 ** 2],
    ['2', 'GB', 2 * 1024 ** 3],
    ['0.5', 'MB', 512 * 1024],
    [' 10 ', 'KB', 10240],
  ] as const)('%s %s is %i bytes', (text, unit, bytes) => {
    expect(parseLimitInput(text, unit)).toEqual({ ok: true, bytes });
  });

  it.each(['abc', '1e3', '1,5', '5 MB', '.5', '1.', '--1', '0x10'])('refuses %p as not a number', (text) => {
    expect(parseLimitInput(text, 'MB')).toEqual({ ok: false, reason: 'not-a-number' });
  });

  it.each(['0', '0.0', '-1', '-0.5'])('refuses %p as not positive', (text) => {
    expect(parseLimitInput(text, 'MB')).toEqual({ ok: false, reason: 'not-positive' });
  });

  it('refuses a size that rounds below one byte', () => {
    expect(parseLimitInput('0.0000001', 'KB')).toEqual({ ok: false, reason: 'too-small' });
  });

  it('refuses a size beyond what can be counted exactly', () => {
    expect(parseLimitInput('99999999999999999', 'GB')).toEqual({ ok: false, reason: 'too-large' });
  });
});
