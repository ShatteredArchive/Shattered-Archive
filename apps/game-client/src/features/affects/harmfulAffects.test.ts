import { harmfulAffects } from './harmfulAffects';

const affect = (n: string, d: number, lc = 'none', m = 0) => ({ n, d, lc, m, t: 0 });
const names = (...affects: Parameters<typeof harmfulAffects>[0]) => harmfulAffects(affects).map((a) => a.name);
const at = (lc: string, m: number, n = 'x') => affect(n, 3, lc, m);

describe('harmfulAffects', () => {
  it.each([
    'blindness',
    'charm person',
    'choke',
    'curse',
    'deafen',
    'drown',
    'entwine',
    'plague',
    'Poison',
    'silence',
    'sleep',
    'strangle',
    'suffocate',
    'weaken',
  ])('lists %s with no stat change at all', (name) => {
    expect(harmfulAffects([affect(name, 4)])).toEqual([{ name, ticks: 4, modifiers: [] }]);
  });

  it.each([
    'hit roll',
    'damage roll',
    'strength',
    'dexterity',
    'intelligence',
    'wisdom',
    'constitution',
    'hp',
    'mana',
    'moves',
    'level',
  ])('counts %s as bad below zero only', (location) => {
    expect(names(at(location, -1))).toEqual(['x']);
    expect(names(at(location, 1))).toEqual([]);
  });

  it.each(['armor class', 'saves', 'save vs spell'])('counts %s as bad above zero only', (location) => {
    expect(names(at(location, 1))).toEqual(['x']);
    expect(names(at(location, -1))).toEqual([]);
  });

  it('ignores sex, none, no location and places it does not know', () => {
    // the game's data is not checked against its type: a line can come without a location
    const bare = { n: 'fly', d: 3, m: -1 } as unknown as ReturnType<typeof affect>;

    expect(names(at('sex', -1), at('none', -1), at('mental', -1), bare, at('hit roll', 0))).toEqual([]);
  });

  it.each(['frenzy', 'berserk', 'We come, we come', 'dragonskin setbonus'])('never lists the buff %s for its cost', (name) => {
    expect(names(at('dexterity', -5, name), at('armor class', 5, name))).toEqual([]);
  });

  it('joins the lines of one effect: the bad changes and the longest time', () => {
    expect(
      harmfulAffects([
        affect('random', 2, 'strength', -2),
        affect('random ', 6, 'hp', 5),
        affect('random', 4, 'Armor Class', 10),
        affect('random', 3, 'mana', -9),
      ]),
    ).toEqual([
      {
        name: 'random',
        ticks: 4,
        modifiers: [
          { location: 'strength', amount: -2 },
          { location: 'armor class', amount: 10 },
          { location: 'mana', amount: -9 },
        ],
      },
    ]);
  });

  it.each([
    [-1, 5],
    [5, -1],
  ])('is permanent when any line is (%i, %i)', (first, second) => {
    expect(harmfulAffects([affect('curse', first), affect('curse', second)])[0].ticks).toBe(-1);
  });
});
