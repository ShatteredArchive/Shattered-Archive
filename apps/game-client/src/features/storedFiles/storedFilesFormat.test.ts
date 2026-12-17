import { formatBytes, formatWhen, unitFor, UNIT_BYTES } from './storedFilesFormat';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [999, '999 B'],
    [1024, '1 KB'],
    [1536, '1.5 KB'],
    [150 * 1024, '150 KB'],
    [5 * 1024 ** 2, '5 MB'],
    [3 * 1024 ** 3, '3 GB'],
    [NaN, '0 B'],
    [-5, '0 B'],
  ])('formats %p as %p', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe('unitFor', () => {
  it.each([
    [1, 'KB'],
    [UNIT_BYTES.MB - 1, 'KB'],
    [UNIT_BYTES.MB, 'MB'],
    [UNIT_BYTES.GB - 1, 'MB'],
    [UNIT_BYTES.GB, 'GB'],
  ])('uses the unit for %p bytes: %p', (bytes, unit) => {
    expect(unitFor(bytes)).toBe(unit);
  });
});

describe('formatWhen', () => {
  it('writes the date the way the browser writes it for this player', () => {
    const ms = Date.UTC(2026, 11, 16, 12, 30, 0);
    expect(formatWhen(ms)).toBe(new Date(ms).toLocaleString());
    expect(formatWhen(ms)).toMatch(/2026/);
  });
});
