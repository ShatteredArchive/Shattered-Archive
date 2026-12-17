import {
  CUSTOM_THEME_DOCUMENT_MAX_CHARS,
  CUSTOM_THEME_FORMAT,
  CUSTOM_THEME_MAX_COUNT,
  CUSTOM_THEME_NAME_MAX,
  CUSTOM_THEME_VERSION,
  cleanThemeName,
  isCustomThemeId,
  makeCustomThemeId,
} from './customThemeTypes';
import { HUD_THEME_IDS } from './hudThemeStore';

describe('custom theme constants', () => {
  it('holds the caps the plan fixed: 40 characters, 30 themes, 256 KiB, format and version 1', () => {
    expect(CUSTOM_THEME_NAME_MAX).toBe(40);
    expect(CUSTOM_THEME_MAX_COUNT).toBe(30);
    expect(CUSTOM_THEME_DOCUMENT_MAX_CHARS).toBe(262144);
    expect(CUSTOM_THEME_FORMAT).toBe('shattered-archive-themes');
    expect(CUSTOM_THEME_VERSION).toBe(1);
  });
});

describe('custom theme ids', () => {
  it('makes ids that carry the custom- prefix and a UUID, a new one each time, and recognises them (E9)', () => {
    const a = makeCustomThemeId();
    const b = makeCustomThemeId();
    expect(a).toMatch(/^custom-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
    expect(isCustomThemeId(a)).toBe(true);
  });

  it('never accepts a built-in id, a near miss, an upper-case id, a non-string or an id with anything after the UUID', () => {
    for (const id of HUD_THEME_IDS) expect(isCustomThemeId(id)).toBe(false);
    expect(isCustomThemeId('custom-')).toBe(false);
    expect(isCustomThemeId('custom-123')).toBe(false);
    expect(isCustomThemeId('CUSTOM-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c')).toBe(false);
    expect(isCustomThemeId('custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c ')).toBe(false);
    expect(isCustomThemeId('custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c\n')).toBe(false);
    expect(isCustomThemeId(42)).toBe(false);
    expect(isCustomThemeId(null)).toBe(false);
  });

  it('falls back to a generated UUID when crypto.randomUUID is not there', () => {
    const real = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    try {
      expect(isCustomThemeId(makeCustomThemeId())).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true });
    }
  });
});

describe('cleanThemeName', () => {
  it('trims, collapses white space, removes control characters and cuts at 40 characters', () => {
    expect(cleanThemeName('  My   theme  ')).toBe('My theme');
    expect(cleanThemeName('a\u0000b\tc\nd')).toBe('a b c d');
    // C1 control characters too: the server refuses them (CustomThemeRecords uses char.IsControl)
    expect(cleanThemeName('a\u0085b\u009fc')).toBe('a b c');
    expect(cleanThemeName('x'.repeat(100))).toHaveLength(CUSTOM_THEME_NAME_MAX);
  });

  it('keeps markup as plain text (it is only ever rendered as text) and gives an empty string for a non-string', () => {
    expect(cleanThemeName('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(cleanThemeName(7)).toBe('');
    expect(cleanThemeName(undefined)).toBe('');
  });
});
