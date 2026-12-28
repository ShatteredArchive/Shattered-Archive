import { describeHomeSource, homeOfAffiliation, isHomeKey, resolveHome, type HomeInputs } from './questHome';

const none: HomeInputs = { choice: null, affiliation: null, recallKingdom: null, userDefault: null };
const clan = (name: string | null | undefined) => ({ clan: name, kingdom: null });
const kingdom = (name: string | null | undefined) => ({ clan: null, kingdom: name });

describe('homeOfAffiliation', () => {
  it.each([
    ['Wargar', 'wargar'],
    ['wargar', 'wargar'],
    ['  SHADOW ', 'shadow'],
    ['Thaxanos', 'thaxanos'],
    ['thax', 'thaxanos'],
    ['Darkonin', 'darkonin'],
    ['Verminasia', 'verm'],
    ['VR', 'verm'],
  ])('%p belongs to the %s home (E48)', (name, home) => {
    expect(homeOfAffiliation(name)).toBe(home);
  });

  it.each(['New Thalos', 'NT', 'Nordmaar Free Company', 'nobody at all', '', '   ', null, undefined])(
    '%p belongs to no home, and is never guessed into one (E48)',
    (name) => {
      expect(homeOfAffiliation(name)).toBeNull();
    },
  );
});

describe('isHomeKey', () => {
  it.each([
    ['wargar', true],
    ['verm', true],
    ['auto', false],
    ['', false],
    ['toString', false],
    [5, false],
    [null, false],
  ])('%p -> %p', (value, expected) => {
    expect(isHomeKey(value)).toBe(expected);
  });
});

describe('resolveHome', () => {
  it("the character's own choice comes first, over a clan, a recall room and the default", () => {
    expect(
      resolveHome({
        choice: 'darkonin',
        affiliation: clan('Shadow'),
        recallKingdom: 'Verminasia',
        userDefault: 'wargar',
      }),
    ).toEqual({ home: 'darkonin', source: 'choice', recallHome: 'verm' });
  });

  it('"auto" or an unknown value is no choice', () => {
    expect(resolveHome({ ...none, choice: 'auto', affiliation: clan('Shadow') })).toEqual({
      home: 'shadow',
      source: 'affiliation',
    });
    expect(resolveHome({ ...none, choice: 'atlantis', affiliation: clan('Shadow') }).home).toBe('shadow');
  });

  it('a clan gives its home, and the clan is read before the kingdom', () => {
    expect(resolveHome({ ...none, affiliation: { clan: 'Wargar', kingdom: 'Verminasia' } })).toEqual({
      home: 'wargar',
      source: 'affiliation',
    });
  });

  it('a kingdom gives its home when the character has no clan', () => {
    expect(resolveHome({ ...none, affiliation: kingdom('Thaxanos') })).toEqual({
      home: 'thaxanos',
      source: 'affiliation',
    });
  });

  it('a clan that is not one of the five falls to the kingdom, and a pair of unknown names falls on to the default (E48)', () => {
    expect(resolveHome({ ...none, affiliation: { clan: 'Invented Order', kingdom: 'Verminasia' } }).home).toBe('verm');
    expect(
      resolveHome({
        ...none,
        affiliation: { clan: 'Invented Order', kingdom: 'Made-up Realm' },
        userDefault: 'shadow',
      }),
    ).toEqual({ home: 'shadow', source: 'user-default' });
  });

  it('the affiliation wins over a recall room that points elsewhere, and says so (E50)', () => {
    expect(resolveHome({ ...none, affiliation: clan('Wargar'), recallKingdom: 'Darkonin' })).toEqual({
      home: 'wargar',
      source: 'affiliation',
      recallHome: 'darkonin',
    });
  });

  it('says nothing when the recall room points at the same home (E50)', () => {
    expect(resolveHome({ ...none, affiliation: kingdom('Darkonin'), recallKingdom: 'Darkonin' })).toEqual({
      home: 'darkonin',
      source: 'affiliation',
    });
  });

  it('a renegade or loner is placed by the kingdom around the recall room, marked as a guess (E49)', () => {
    expect(resolveHome({ ...none, affiliation: { clan: null, kingdom: null }, recallKingdom: 'Verminasia' })).toEqual({
      home: 'verm',
      source: 'recall-guess',
    });
  });

  it('no guess without a recall room that is sure, or when its area is no kingdom of the five (E49)', () => {
    const renegade = { clan: null, kingdom: null };
    expect(resolveHome({ ...none, affiliation: renegade, recallKingdom: null }).home).toBeNull();
    expect(resolveHome({ ...none, affiliation: renegade, recallKingdom: 'New Thalos' }).home).toBeNull();
  });

  it('no guess when the game did not say whether the character has a clan or kingdom (E47)', () => {
    expect(
      resolveHome({ ...none, affiliation: { clan: undefined, kingdom: null }, recallKingdom: 'Verminasia' }).home,
    ).toBeNull();
    expect(resolveHome({ ...none, affiliation: null, recallKingdom: 'Verminasia' }).home).toBeNull();
  });

  it('a guess never overrides a choice or a known affiliation (E49)', () => {
    expect(
      resolveHome({ ...none, choice: 'wargar', affiliation: { clan: null, kingdom: null }, recallKingdom: 'Darkonin' })
        .home,
    ).toBe('wargar');
  });

  it('the user default is used last, and a default that is not a home is none', () => {
    expect(resolveHome({ ...none, userDefault: 'thaxanos' })).toEqual({ home: 'thaxanos', source: 'user-default' });
    expect(resolveHome({ ...none, userDefault: 'auto' })).toEqual({ home: null });
    expect(resolveHome(none)).toEqual({ home: null });
  });
});

describe('describeHomeSource', () => {
  it.each([
    [{ home: 'wargar', source: 'choice' }, 'your choice'],
    [{ home: 'wargar', source: 'affiliation' }, 'from your clan or kingdom'],
    [{ home: 'verm', source: 'recall-guess' }, 'from your recall room, a guess'],
    [{ home: 'verm', source: 'user-default' }, 'your default'],
    [{ home: null }, 'not chosen'],
  ] as const)('%j -> %s', (resolution, words) => {
    expect(describeHomeSource(resolution as never)).toBe(words);
  });
});
