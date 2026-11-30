// apps/game-client/src/features/autoleveling/autoleveling-affect-ticks.test.ts

import { AffectTicks, affectKey } from './autoleveling-affect-ticks';

const withAffect = (d: unknown) => {
  const affects = new AffectTicks();
  affects.add({ n: 'Sanctuary', d });
  return affects;
};

describe('names', () => {
  it('are matched trimmed and lowercased; a message without one adds nothing', () => {
    expect(affectKey('  Stone Skin ')).toBe('stone skin');
    expect(affectKey(undefined)).toBe('');
    const affects = new AffectTicks();
    expect(affects.add({ n: ' Sanctuary ', d: 3 })).toBe('sanctuary');
    expect(affects.has('sanctuary')).toBe(true);
    expect([affects.add({ d: 3 }), affects.add(null), affects.add(undefined)]).toEqual([null, null, null]);
    expect(affects.size).toBe(1);
  });
});

describe('due (E1)', () => {
  it.each([
    // [duration, atTicks, due]
    [5, 2, false],
    [3, 2, false],
    [2, 2, true],
    [0, 2, true],
    [0, 0, true],
    [1, 0, false],
    [0, undefined, false],
    [-1, 999, false],
    [-5, 0, false],
  ])('%i ticks left, recast at %s -> %s', (d, atTicks, due) => {
    expect(withAffect(d).isDue('sanctuary', atTicks)).toBe(due);
  });

  it('an absent affect is due with or without a duration', () => {
    const affects = new AffectTicks();
    expect(affects.isDue('sanctuary')).toBe(true);
    expect(affects.isDue('sanctuary', 3)).toBe(true);
  });

  it('a duration that cannot be read is never counted as running out', () => {
    for (const d of [undefined, '3', Number.NaN]) expect(withAffect(d).isDue('sanctuary', 999)).toBe(false);
  });
});

describe('several entries for one name keep the longest (E3)', () => {
  it('in a full list and in repeated adds, and a permanent one outlasts any counted one', () => {
    const affects = new AffectTicks();
    affects.trueup([{ n: 'frenzy', d: 2 }, { n: 'Frenzy', d: 7 }, { n: 'frenzy', d: 4 }, null]);
    expect(affects.isDue('frenzy', 6)).toBe(false);
    expect(affects.isDue('frenzy', 7)).toBe(true);

    affects.add({ n: 'frenzy', d: 1 });
    expect(affects.isDue('frenzy', 6)).toBe(false);

    affects.add({ n: 'frenzy', d: -1 });
    affects.add({ n: 'frenzy', d: 50 });
    expect(affects.isDue('frenzy', 999)).toBe(false);
  });
});

describe('counting down and forgetting', () => {
  it('a tick lowers positive durations only; 0 stays until the game removes it', () => {
    const affects = new AffectTicks();
    affects.trueup([
      { n: 'a', d: 2 },
      { n: 'b', d: 0 },
      { n: 'c', d: -1 },
    ]);
    affects.tick();
    expect(affects.isDue('a', 0)).toBe(false);
    affects.tick();
    affects.tick();
    expect(affects.isDue('a', 0)).toBe(true);
    expect([affects.has('a'), affects.has('b'), affects.has('c')]).toEqual([true, true, true]);
    expect(affects.isDue('c', 999)).toBe(false);
  });

  it('a full list replaces what was there; remove and clear delete (C14)', () => {
    const affects = new AffectTicks();
    affects.trueup([{ n: 'a', d: 2 }, { n: 'b', d: 2 }]);
    affects.trueup([{ n: 'b', d: 9 }]);
    expect([affects.has('a'), affects.has('b'), affects.size]).toEqual([false, true, 1]);
    affects.add({ n: 'c', d: 1 });
    affects.remove(' B ');
    expect([affects.has('b'), affects.has('c')]).toEqual([false, true]);
    affects.clear();
    expect(affects.size).toBe(0);
  });
});
