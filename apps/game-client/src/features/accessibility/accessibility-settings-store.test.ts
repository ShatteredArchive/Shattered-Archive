import { getAccessibilitySettings, setAccessibilitySettings } from './accessibility-settings-store';

const KEY = 'shatteredarchive.accessibility.settings.v1';
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
const put = (value: Record<string, unknown>) => window.localStorage.setItem(KEY, JSON.stringify(value));
const save = (emergencyStopKey: unknown) =>
  setAccessibilitySettings({ ...getAccessibilitySettings(), emergencyStopKey: emergencyStopKey as string });

beforeEach(() => {
  window.localStorage.clear();
});

describe('emergency stop binding', () => {
  it('defaults to ~~ with nothing stored, and for settings saved before it existed', () => {
    expect(getAccessibilitySettings().emergencyStopKey).toBe('~~');

    put({ clearStackKey: '^' });

    expect(getAccessibilitySettings().emergencyStopKey).toBe('~~');
    expect(getAccessibilitySettings().clearStackKey).toBe('^');
  });

  it('is not stored while it is the default (C6, C7)', () => {
    save('~~');
    expect(stored()).not.toHaveProperty('emergencyStopKey');
    expect(stored()).toHaveProperty('clearStackKey', '~');

    save('  ~~  ');
    expect(stored()).not.toHaveProperty('emergencyStopKey');
  });

  it('stores a chosen binding trimmed, and drops it again when set back to the default (C9)', () => {
    save('  !! ');
    expect(stored()).toHaveProperty('emergencyStopKey', '!!');
    expect(getAccessibilitySettings().emergencyStopKey).toBe('!!');

    save('~~');
    expect(stored()).not.toHaveProperty('emergencyStopKey');
    expect(getAccessibilitySettings().emergencyStopKey).toBe('~~');
  });

  it('stores a single ~ as a chosen binding, which is not strictly equal to the default (C7)', () => {
    save('~');

    expect(stored()).toHaveProperty('emergencyStopKey', '~');
  });

  it('falls back to the default for an empty or blank binding (E5)', () => {
    for (const value of ['', '   ', undefined, null]) {
      save(value);
      expect(getAccessibilitySettings().emergencyStopKey).toBe('~~');
      expect(stored()).not.toHaveProperty('emergencyStopKey');
    }
  });

  it('caps the binding at 16 characters, on write and on read (E5)', () => {
    save('abcdefghijklmnopqrstuvwxyz');
    expect(stored()).toHaveProperty('emergencyStopKey', 'abcdefghijklmnop');

    put({ emergencyStopKey: '0123456789012345678901234567' });
    expect(getAccessibilitySettings().emergencyStopKey).toBe('0123456789012345');
  });

  it('does not leave a trailing space when the cap cuts after one', () => {
    save('abcdefghijklmno pq');

    expect(getAccessibilitySettings().emergencyStopKey).toBe('abcdefghijklmno');
  });

  it('does not change the settings object that was passed in', () => {
    const next = { ...getAccessibilitySettings(), emergencyStopKey: '  ~~ ' };

    setAccessibilitySettings(next);

    expect(next.emergencyStopKey).toBe('  ~~ ');
  });
});

describe('storage failures', () => {
  it('reads the defaults from unreadable settings', () => {
    window.localStorage.setItem(KEY, '{not json');

    expect(getAccessibilitySettings().emergencyStopKey).toBe('~~');
  });

  it('does not throw when the write fails', () => {
    const settings = getAccessibilitySettings();
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(() => setAccessibilitySettings(settings)).not.toThrow();
    setItem.mockRestore();
  });
});
