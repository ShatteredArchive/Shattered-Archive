import { parseCustomThemeDocument, sanitizeCustomTheme, serializeCustomThemeDocument } from './customThemeDocument';
import { CUSTOM_THEME_DOCUMENT_MAX_CHARS, CUSTOM_THEME_MAX_COUNT, makeCustomThemeId, type CustomTheme } from './customThemeTypes';
import { getPalette } from './themePalettes';

const ID_A = 'custom-3f2b8c1e-5a7d-4e9a-8b1c-2d3e4f5a6b7c';

function theme(over: Partial<CustomTheme> = {}): CustomTheme {
  const palette = JSON.parse(JSON.stringify(getPalette('level-9')));
  return { id: ID_A, name: 'My Level 9', palette, updatedAt: 1000, ...over };
}

function doc(themes: unknown[], over: Record<string, unknown> = {}): string {
  return JSON.stringify({ format: 'shattered-archive-themes', version: 1, themes, ...over });
}

describe('parseCustomThemeDocument', () => {
  it('reads a valid document: a fresh theme with the id, name, time and a palette that equals the source', () => {
    const result = parseCustomThemeDocument(doc([theme()]));
    expect(result.error).toBeUndefined();
    expect(result.rejected).toEqual([]);
    expect(result.themes).toHaveLength(1);
    expect(result.themes[0].id).toBe(ID_A);
    expect(result.themes[0].name).toBe('My Level 9');
    expect(result.themes[0].updatedAt).toBe(1000);
    expect(result.themes[0].palette.ui.bg).toBe(getPalette('level-9').ui.bg);
    expect(result.themes[0].palette.label).toBe('My Level 9');
  });

  it('round-trips through serializeCustomThemeDocument', () => {
    const text = serializeCustomThemeDocument([theme(), theme({ id: makeCustomThemeId(), name: 'Second' })]);
    const result = parseCustomThemeDocument(text);
    expect(result.rejected).toEqual([]);
    expect(result.themes.map((t) => t.name)).toEqual(['My Level 9', 'Second']);
  });

  it('reads text that starts with a byte order mark and uses Windows line ends (a file saved by a Windows tool, E13)', () => {
    const text = `\uFEFF${serializeCustomThemeDocument([theme()]).replace(/\n/g, '\r\n')}`;
    const result = parseCustomThemeDocument(text);
    expect(result.error).toBeUndefined();
    expect(result.themes.map((t) => t.name)).toEqual(['My Level 9']);
  });

  it('refuses text that is not JSON, not text, the wrong format, or has no version or list (CLOUDSYNC-04)', () => {
    expect(parseCustomThemeDocument('{nope').error).toMatch(/not valid JSON/);
    expect(parseCustomThemeDocument(42).error).toMatch(/not text/);
    expect(parseCustomThemeDocument(JSON.stringify({ format: 'other', version: 1, themes: [] })).error).toMatch(/not a Shattered Archive theme file/);
    expect(parseCustomThemeDocument(JSON.stringify([1, 2])).error).toMatch(/not a Shattered Archive theme file/);
    expect(parseCustomThemeDocument(doc([], { version: 'one' })).error).toMatch(/no valid version/);
    expect(parseCustomThemeDocument(doc([], { version: 0 })).error).toMatch(/no valid version/);
    expect(parseCustomThemeDocument(doc([], { version: 1.5 })).error).toMatch(/no valid version/);
    expect(parseCustomThemeDocument(JSON.stringify({ format: 'shattered-archive-themes', version: 1 })).error).toMatch(/no list of themes/);
  });

  it('refuses a newer version with a reason that says to update, and returns no themes', () => {
    const result = parseCustomThemeDocument(doc([theme()], { version: 2 }));
    expect(result.error).toMatch(/newer version/);
    expect(result.themes).toEqual([]);
  });

  it('refuses a document of 31 themes (the cap is 30) and one over 256 KiB', () => {
    const many = Array.from({ length: CUSTOM_THEME_MAX_COUNT + 1 }, () => theme({ id: makeCustomThemeId() }));
    expect(parseCustomThemeDocument(doc(many)).error).toMatch(/more than 30/);
    expect(parseCustomThemeDocument(doc(many.slice(0, CUSTOM_THEME_MAX_COUNT))).error).toBeUndefined();
    const huge = ' '.repeat(CUSTOM_THEME_DOCUMENT_MAX_CHARS + 1);
    expect(parseCustomThemeDocument(huge).error).toMatch(/too big/);
  });

  it('rejects a theme with a malformed colour, says which key, and keeps its siblings (E13)', () => {
    const bad = theme({ name: 'Bad' });
    bad.palette.ui.accent = 'red';
    const result = parseCustomThemeDocument(doc([theme({ name: 'One' }), bad, theme({ id: makeCustomThemeId(), name: 'Three' })]));
    expect(result.themes.map((t) => t.name)).toEqual(['One', 'Three']);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].index).toBe(1);
    expect(result.rejected[0].reason).toMatch(/ui\.accent/);
  });

  it('rejects a colour with anything around the pattern: CSS after a hex value, a trailing newline, an rgba with a comment (E14)', () => {
    for (const value of ['#aabbcc; } body { display:none', '#aabbcc\n', 'url(javascript:1)', '#aabbccdd']) {
      const bad = theme();
      bad.palette.ui.bg = value;
      expect(parseCustomThemeDocument(doc([bad])).themes).toEqual([]);
    }
    const glow = theme();
    glow.palette.hud.accentGlow = 'rgba(1, 2, 3, 0.5); x: y';
    expect(parseCustomThemeDocument(doc([glow])).themes).toEqual([]);
    const triplet = theme();
    triplet.palette.ui['shade-rgb'] = '16 16 300';
    expect(parseCustomThemeDocument(doc([triplet])).themes).toEqual([]);
    const scheme = theme();
    scheme.palette.ui.scheme = 'dim';
    expect(parseCustomThemeDocument(doc([scheme])).themes).toEqual([]);
  });

  it('rejects a colour that is a number, an object or null instead of a string, naming the key, and a section that is not an object', () => {
    for (const value of [5, { x: 1 }, null, true]) {
      const bad = theme();
      (bad.palette.ui as Record<string, unknown>).bg = value;
      const result = parseCustomThemeDocument(doc([bad]));
      expect(result.themes).toEqual([]);
      expect(result.rejected[0].reason).toMatch(/ui\.bg/);
    }
    const noHud = theme();
    (noHud.palette as unknown as Record<string, unknown>).hud = 'text';
    expect(parseCustomThemeDocument(doc([noHud])).themes).toEqual([]);
  });

  it('rejects a theme with no name, a missing palette, or that is not an object', () => {
    const noName = theme({ name: '   ' });
    const noPalette = { id: ID_A, name: 'x' };
    const result = parseCustomThemeDocument(doc([noName, noPalette, 5, null]));
    expect(result.themes).toEqual([]);
    expect(result.rejected.map((r) => r.index)).toEqual([0, 1, 2, 3]);
    expect(result.rejected[0].reason).toMatch(/no name/);
    expect(result.rejected[2].reason).toMatch(/not an object/);
  });

  it('copies only the known keys: __proto__, constructor and extra keys are dropped and pollute nothing', () => {
    const text =
      '{"format":"shattered-archive-themes","version":1,"__proto__":{"polluted":true},"themes":[' +
      JSON.stringify({ ...theme(), extra: 'x', constructor: { bad: 1 } }).replace('{', '{"__proto__":{"polluted":true},') +
      ']}';
    const result = parseCustomThemeDocument(text);
    expect(result.themes).toHaveLength(1);
    const t = result.themes[0] as unknown as Record<string, unknown>;
    expect(Object.keys(t).sort()).toEqual(['id', 'name', 'palette', 'updatedAt']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(t, 'extra')).toBe(false);
    expect(Object.keys(result.themes[0].palette).sort()).toEqual(['hud', 'label', 'terminal', 'ui']);
  });

  it('keeps a name with markup as text and gives a theme with a foreign or missing id a new custom id', () => {
    const result = parseCustomThemeDocument(doc([theme({ name: '<b>Bold</b>', id: 'slate-amber' as never }), { ...theme(), id: undefined }]));
    expect(result.themes[0].name).toBe('<b>Bold</b>');
    expect(result.themes[0].id).toMatch(/^custom-/);
    expect(result.themes[1].id).toMatch(/^custom-/);
    expect(result.themes[0].id).not.toBe(result.themes[1].id);
  });

  it('uses the given time for a theme with no usable updatedAt, and keeps a usable one', () => {
    const result = parseCustomThemeDocument(doc([{ ...theme(), updatedAt: 'later' }, { ...theme({ id: makeCustomThemeId() }), updatedAt: -5 }, theme({ id: makeCustomThemeId(), updatedAt: 77 })]), 5000);
    expect(result.themes.map((t) => t.updatedAt)).toEqual([5000, 5000, 77]);
  });

  it('cuts a name longer than 40 characters instead of refusing the theme', () => {
    const result = parseCustomThemeDocument(doc([theme({ name: 'n'.repeat(90) })]));
    expect(result.themes[0].name).toHaveLength(40);
  });
});

describe('sanitizeCustomTheme', () => {
  it('returns the theme or a reason, never throws, for any input', () => {
    for (const input of [undefined, null, 'x', 3, [], {}, { name: 'a' }, { name: 'a', palette: 'x' }]) {
      expect(() => sanitizeCustomTheme(input, 1)).not.toThrow();
      expect('reason' in sanitizeCustomTheme(input, 1)).toBe(true);
    }
    expect('theme' in sanitizeCustomTheme(theme(), 1)).toBe(true);
  });
});
