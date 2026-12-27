import { FILE_NAME_MAX, isPlainFileName, isWithholdEntry, withholdMatches } from './file-names.js';

describe('isPlainFileName', () => {
  it('accepts a name, with spaces and dots inside', () => {
    for (const n of ['town.are', 'a', 'odd name.are', '.hidden', 'x'.repeat(FILE_NAME_MAX)]) expect(isPlainFileName(n)).toBe(true);
  });

  it('refuses an empty name, a dot name, a path, a control character and a long name', () => {
    for (const n of ['', '.', '..', 'a/b', 'a\\b', '/a', 'a\u0000', 'a\n', 'x'.repeat(FILE_NAME_MAX + 1)]) expect(isPlainFileName(n)).toBe(false);
  });
});

describe('isWithholdEntry', () => {
  it('accepts a plain name or a plain prefix with one trailing star', () => {
    for (const e of ['town.are', 'arkane_*', 'a*', 'odd name*']) expect(isWithholdEntry(e)).toBe(true);
  });

  it('refuses a bare star, a star anywhere else, two stars, and a path or dot prefix', () => {
    for (const e of ['*', '**', 'a**', 'a*b*', '*a', 'a*b', '../*', 'a/*', ""]) expect(isWithholdEntry(e)).toBe(false);
  });
});

describe('withholdMatches', () => {
  it('matches an exact name exactly, and a prefix entry by the start of the name only', () => {
    expect(withholdMatches('town.are', 'town.are')).toBe(true);
    expect(withholdMatches('town.are', 'town.are.bak')).toBe(false);
    expect(withholdMatches('arkane_*', 'arkane_coast.are')).toBe(true);
    expect(withholdMatches('arkane_*', 'arkane_')).toBe(true);
    expect(withholdMatches('arkane_*', 'xarkane_coast.are')).toBe(false);
    expect(withholdMatches('arkane_*', 'arkane.are')).toBe(false);
  });
});
