import { exitMask, hashText, normalizeDescription, viewFingerprint } from './fingerprint.js';

describe('hashText', () => {
  it('is the same for a text with other spacing and case, and another for one other word', () => {
    expect(hashText('  A  stone\r\nbench. ')).toBe(hashText('a STONE bench.'));
    expect(hashText('A stone bench.')).not.toBe(hashText('A wooden bench.'));
    expect(hashText('')).toBe(0x811c9dc5);
    expect(normalizeDescription(undefined)).toBe('');
  });
});

describe('exitMask', () => {
  it('has one bit for each direction, whatever the order', () => {
    expect(exitMask([])).toBe(0);
    expect(exitMask(['N'])).toBe(1);
    expect(exitMask(['W', 'E'])).toBe(exitMask(['E', 'W']));
    expect(exitMask(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'U', 'D'])).toBe(1023);
  });
});

describe('viewFingerprint', () => {
  const long = 'x'.repeat(100);

  it('tells apart texts that differ only after the start, and still matches them by the start', () => {
    const a = viewFingerprint({ title: 'Cell', mask: 5, description: `${long} summer` });
    const b = viewFingerprint({ title: 'Cell', mask: 5, description: `${long} winter` });
    expect(a.mask).toBe(5);
    expect(a.whole).not.toBe(b.whole);
    expect(a.start).toBe(b.start);
  });

  it('keeps the title in both numbers', () => {
    const a = viewFingerprint({ title: 'Cell', mask: 0, description: 'Straw.' });
    const b = viewFingerprint({ title: 'Hall', mask: 0, description: 'Straw.' });
    expect(a.whole).not.toBe(b.whole);
    expect(a.start).not.toBe(b.start);
  });

  it('says nothing of a description it was not given', () => {
    expect(viewFingerprint({ title: 'Cell', mask: 3 })).toEqual({ mask: 3 });
    expect(viewFingerprint({ title: 'Cell', mask: 3, description: '  ' })).toEqual({ mask: 3 });
  });
});
