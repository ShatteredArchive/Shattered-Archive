import { groupAbilities, inOrder } from './abilityGroups';

const listed = (name: string, level = 1, cost: number | null = null) => ({ name, level, cost, percent: 75 });
const record = {
  costed: [listed('test hymn', 3, 20), listed('test fire', 5, 5), listed('test ice', 1, 10)],
  uncosted: [listed('test axe'), listed('test kick')],
  listedAt: '',
};
const catalog = (abilities: Array<[string, 'skill' | 'spell' | 'song', string[]]>) =>
  [{ name: 'Tester', isReclass: false, abilities: abilities.map(([name, type, groups]) => ({ name, type, groups, level: 1 })) }] as never;
const shape = (groups: ReturnType<typeof groupAbilities>) => groups.map((g) => [g.label, g.abilities.map((a) => a.name)]);

describe('groupAbilities', () => {
  it('types them by cost when there is no catalog, by level and name', () => {
    expect(shape(groupAbilities(record, [], 'type'))).toEqual([
      ['Spells', ['test ice', 'test hymn', 'test fire']],
      ['Skills', ['test axe', 'test kick']],
    ]);
  });

  it('takes the type the catalog gives, songs last', () => {
    const groups = groupAbilities(record, catalog([['Test Hymn', 'song', []], ['test axe', 'skill', []]]), 'type');

    expect(groups.map((g) => g.label)).toEqual(['Spells', 'Skills', 'Songs']);
    expect(groups[2].abilities.map((a) => a.name)).toEqual(['test hymn']);
  });

  it('groups by catalog group, preferring an entry that has one, with the rest last', () => {
    const classes = catalog([
      ['test fire', 'spell', []],
      ['test fire', 'spell', ['Attack', 'Elemental']],
      ['test fire', 'spell', ['Zed']],
      ['test ice', 'spell', ['Attack']],
      ['test axe', 'skill', ['Weapons']],
    ]);

    expect(shape(groupAbilities(record, classes, 'group'))).toEqual([
      ['Attack', ['test ice', 'test fire']],
      ['Weapons', ['test axe']],
      ['Other', ['test kick', 'test hymn']],
    ]);
  });

  it('takes the broadest of several groups, the first of two as broad, and names them in words', () => {
    const classes = catalog([
      ['test hymn', 'song', ['OneClassUtility', 'WideProtection']],
      ['test ice', 'spell', ['WideProtection']],
      ['test fire', 'spell', ['HymnsOfLife', 'Weather']],
    ]);

    const groups = groupAbilities(record, classes, 'group');

    expect(shape(groups).slice(0, 2)).toEqual([
      ['Hymns Of Life', ['test fire']],
      ['Wide Protection', ['test ice', 'test hymn']],
    ]);
    // the saved layout goes by the catalog's own id, not the words shown
    expect(groups.map((g) => g.key)).toEqual(['group:HymnsOfLife', 'group:WideProtection', 'group:Other']);
  });
});

describe('inOrder', () => {
  it('puts the placed groups first, in their places', () => {
    const groups = groupAbilities(record, catalog([['test hymn', 'song', []]]), 'type');

    expect(inOrder(groups, ['type:Songs', 'group:Attack']).map((g) => g.label)).toEqual(['Songs', 'Spells', 'Skills']);
  });
});
