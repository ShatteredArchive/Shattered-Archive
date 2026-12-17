import {
  isExitVariant,
  seeVariant,
  variantWeight,
  variantsFor,
  MAX_VARIANT_DAYS,
  MAX_VARIANTS_PER_ROOM,
  type ExitSighting,
} from './variants.js';

const seen = (days: string[], mask = 4, n = days.length): ExitSighting => ({
  mask,
  n,
  days,
  last: days[days.length - 1],
});

describe('isExitVariant', () => {
  it('is a list that holds the map’s exits or is held by them, and is not the same', () => {
    expect(isExitVariant(['E'], ['E', 'W'])).toBe(true);
    expect(isExitVariant(['E', 'W', 'U'], ['E', 'W'])).toBe(true);
    expect(isExitVariant([], ['E'])).toBe(true);
    expect(isExitVariant(['W', 'E'], ['E', 'W'])).toBe(false);
    expect(isExitVariant(['N'], ['E', 'W'])).toBe(false);
    expect(isExitVariant(['E', 'N'], ['E', 'W'])).toBe(false);
  });
});

describe('seeVariant', () => {
  it('counts a day once however often it was seen on it, and does not change the list given', () => {
    const first = seeVariant([], 4, '2026-03-01');
    const again = seeVariant(first, 4, '2026-03-01');
    expect(first).toEqual([{ mask: 4, n: 1, days: ['2026-03-01'], last: '2026-03-01' }]);
    expect(again).toEqual([{ mask: 4, n: 2, days: ['2026-03-01'], last: '2026-03-01' }]);
    expect(variantWeight(again[0], '2026-03-01')).toBe(1);
    const next = seeVariant(again, 4, '2026-03-02');
    expect(variantWeight(next[0], '2026-03-02')).toBe(2);
  });

  it('keeps the latest day when the clock goes back, a limited number of days, and a field it does not know', () => {
    const later = { ...seen(['2026-03-05']), note: 'kept' } as ExitSighting;
    const [back] = seeVariant([later], 4, '2026-03-01');
    expect(back.last).toBe('2026-03-05');
    expect(back).toMatchObject({ note: 'kept' });
    let list: ExitSighting[] = [];
    for (let day = 1; day <= MAX_VARIANT_DAYS + 3; day += 1)
      list = seeVariant(list, 4, `2026-03-${String(day).padStart(2, '0')}`);
    expect(list[0].days).toHaveLength(MAX_VARIANT_DAYS);
    expect(list[0].days[0]).toBe('2026-03-04');
  });

  it('drops the lightest, and of two as light the older, when a room has too many', () => {
    const full = [
      seen(['2026-03-01'], 1),
      seen(['2026-03-02'], 2),
      seen(['2026-03-01', '2026-03-02'], 3),
      seen(['2026-03-01', '2026-03-02'], 5),
      seen(['2026-03-03'], 6),
    ];
    const masks = seeVariant(full, 7, '2026-03-04').map((s) => s.mask);
    expect(masks).toHaveLength(MAX_VARIANTS_PER_ROOM);
    expect(masks).not.toContain(1);
    expect(masks).toContain(7);
  });
});

describe('variantWeight', () => {
  it('halves for each half-life without a sighting', () => {
    const sighting = seen(['2026-01-01', '2026-01-02']);
    expect(variantWeight(sighting, '2026-02-15')).toBe(2); // 44 days
    expect(variantWeight(sighting, '2026-02-16')).toBe(1);
    expect(variantWeight(sighting, '2026-04-02')).toBe(0.5);
    expect(variantWeight(sighting, '2025-12-01')).toBe(2);
    expect(variantsFor([sighting], '2026-02-16')).toEqual([{ mask: 4, weight: 1 }]);
  });
});
