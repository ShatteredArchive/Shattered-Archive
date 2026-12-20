import { __resetForTests, ABILITY_STORAGE_KEY, getAbilities, saveAbilities, subscribeAbilities } from './abilityStore';

const KEY = 'dsl-mud::testchar';
const ability = (name: string, cost: number | null = null) => ({ name, level: 1, cost, percent: 75 });
const names = () => [getAbilities(KEY)?.costed.map((a) => a.name), getAbilities(KEY)?.uncosted.map((a) => a.name)];

beforeEach(() => {
  window.localStorage.clear();
  __resetForTests();
});

describe('abilityStore', () => {
  it('lets each listing replace its own kind and leave the other', () => {
    const listener = jest.fn();
    const off = subscribeAbilities(listener);

    saveAbilities(KEY, { costed: true, abilities: [ability('test fire', 5)] });
    expect(names()).toEqual([['test fire'], []]);
    saveAbilities(KEY, { costed: false, abilities: [ability('test axe')] });
    saveAbilities(KEY, { costed: true, abilities: [ability('test ice', 5)] });

    expect(names()).toEqual([['test ice'], ['test axe']]);
    expect(Number.isNaN(Date.parse(getAbilities(KEY)?.listedAt as string))).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);
    off();
  });

  it.each([[{ costed: [] }], [{ costed: [], uncosted: [{ name: 'x' }] }], [{ costed: [null], uncosted: [] }]])(
    'reads damaged records (%j) as none',
    (record) => {
      window.localStorage.setItem(ABILITY_STORAGE_KEY, JSON.stringify({ characters: { [KEY]: record } }));

      expect(getAbilities(KEY)).toBeNull();
    },
  );

  it('keeps what it was given when storage refuses it', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    saveAbilities(KEY, { costed: false, abilities: [ability('test axe')] });

    expect(names()).toEqual([[], ['test axe']]);
    jest.restoreAllMocks();
  });
});
