import { migrateHighContrastPreference } from './highContrastMigration';
import { ACCESSIBILITY_SETTINGS_KEY, getAccessibilitySettings } from './accessibility-settings-store';
import { getHudThemeId, setHudThemeId } from '../hudLayout/hudThemeStore';
import { getAppliedCss } from '../userStyles/userStyleOverrideStore';

const APPLIED_KEY = 'shatteredarchive.userStyleOverrides.appliedCss.v1';
const BLOCK = '/* SA:HIGH_CONTRAST_BEGIN */\nbody * { color: #00ff66 !important; }\n/* SA:HIGH_CONTRAST_END */';
const stored = () => JSON.parse(window.localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY) ?? 'null') as Record<string, unknown> | null;
const putSettings = (value: unknown) => window.localStorage.setItem(ACCESSIBILITY_SETTINGS_KEY, typeof value === 'string' ? value : JSON.stringify(value));

beforeEach(() => {
  window.localStorage.clear();
});

describe('migrateHighContrastPreference (the old Prefer high contrast UI checkbox)', () => {
  it('does nothing when no settings are stored', () => {
    expect(migrateHighContrastPreference()).toBe(false);
    expect(window.localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY)).toBeNull();
    expect(getHudThemeId()).toBe('default');
  });

  it('does nothing to settings that never held the flag, and does not rewrite them', () => {
    putSettings({ fontScale: 1.2 });
    const before = window.localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY);
    expect(migrateHighContrastPreference()).toBe(false);
    expect(window.localStorage.getItem(ACCESSIBILITY_SETTINGS_KEY)).toBe(before);
    expect(getHudThemeId()).toBe('default');
  });

  it('with the flag on and the Default theme: chooses High Contrast, removes only the injected block from the player CSS, and drops the flag', () => {
    window.localStorage.setItem(APPLIED_KEY, `.mine { color: red; }\n\n${BLOCK}\n`);
    putSettings({ fontScale: 1.2, preferHighContrast: true });

    expect(migrateHighContrastPreference()).toBe(true);

    expect(getHudThemeId()).toBe('high-contrast');
    expect(getAppliedCss()).toBe('.mine { color: red; }');
    expect(stored()).toEqual({ fontScale: 1.2 });
  });

  it('with the flag on and another theme chosen: keeps that theme, still removes the block and the flag', () => {
    setHudThemeId('level-9');
    window.localStorage.setItem(APPLIED_KEY, BLOCK);
    putSettings({ preferHighContrast: true });

    expect(migrateHighContrastPreference()).toBe(true);

    expect(getHudThemeId()).toBe('level-9');
    expect(getAppliedCss()).toBe('');
    expect(stored()).toEqual({});
  });

  it('with the flag on and no block in the CSS: still chooses High Contrast and leaves the CSS alone', () => {
    window.localStorage.setItem(APPLIED_KEY, '.mine { color: red; }');
    putSettings({ preferHighContrast: true });

    expect(migrateHighContrastPreference()).toBe(true);

    expect(getHudThemeId()).toBe('high-contrast');
    expect(getAppliedCss()).toBe('.mine { color: red; }');
  });

  it('with the flag off: only drops the flag, the theme and the CSS stay', () => {
    window.localStorage.setItem(APPLIED_KEY, '.mine { color: red; }');
    putSettings({ preferHighContrast: false, fontScale: 1.4 });

    expect(migrateHighContrastPreference()).toBe(false);

    expect(getHudThemeId()).toBe('default');
    expect(getAppliedCss()).toBe('.mine { color: red; }');
    expect(stored()).toEqual({ fontScale: 1.4 });
  });

  it('runs once: a second start finds no flag and changes nothing, even after the player picked Default again', () => {
    putSettings({ preferHighContrast: true });
    expect(migrateHighContrastPreference()).toBe(true);
    setHudThemeId('default');

    expect(migrateHighContrastPreference()).toBe(false);

    expect(getHudThemeId()).toBe('default');
  });

  it('ignores settings that are not an object or not JSON, and a storage that cannot be read', () => {
    for (const bad of ['{not json', '[1,2]', 'null', '"text"']) {
      putSettings(bad);
      expect(migrateHighContrastPreference()).toBe(false);
    }
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(migrateHighContrastPreference()).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('when storage refuses every write, the flag stays and the next start finishes the job', () => {
    putSettings({ preferHighContrast: true });
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(migrateHighContrastPreference()).toBe(true);
    } finally {
      spy.mockRestore();
    }
    expect(stored()).toEqual({ preferHighContrast: true });
    expect(migrateHighContrastPreference()).toBe(true);
    expect(getHudThemeId()).toBe('high-contrast');
    expect(stored()).toEqual({});
  });
});

describe('the settings no longer carry the flag', () => {
  it('reads without it, even when an old file holds it', () => {
    putSettings({ preferHighContrast: true, fontScale: 1.2 });
    const settings = getAccessibilitySettings() as unknown as Record<string, unknown>;
    expect(settings).not.toHaveProperty('preferHighContrast');
    expect(settings.fontScale).toBe(1.2);
  });
});
