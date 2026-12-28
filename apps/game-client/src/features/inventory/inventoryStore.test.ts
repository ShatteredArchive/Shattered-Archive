import { __resetForTests, applyItemEvent, getInventory, INVENTORY_STORAGE_KEY, saveListing, subscribeInventory } from './inventoryStore';

const KEY = 'dsl-mud::testchar';
const item = (name: string, quantity = 1, flags: string[] = []) => ({ name, quantity, flags });
const add = (name: string, count = 1) => applyItemEvent(KEY, { kind: 'add', names: [name], count });
const remove = (name: string, count = 1) => applyItemEvent(KEY, { kind: 'remove', names: [name], count });
const items = () => getInventory(KEY)?.items;
const unconfirmed = () => getInventory(KEY)?.unconfirmed;

beforeEach(() => {
  window.localStorage.clear();
  __resetForTests();
});

describe('inventoryStore', () => {
  it('keeps the listing per character, and tells listeners', () => {
    const listener = jest.fn();
    const off = subscribeInventory(listener);

    saveListing(KEY, [item('a test apple')]);
    off();

    expect(items()).toEqual([item('a test apple')]);
    expect(unconfirmed()).toBe(false);
    expect(Number.isNaN(Date.parse(getInventory(KEY)?.listedAt as string))).toBe(false);
    expect(getInventory('dsl-mud::other')).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('leaves messages alone before there is a listing', () => {
    add('a test apple');

    expect(getInventory(KEY)).toBeNull();
  });

  it('adds what is got and takes off what goes', () => {
    saveListing(KEY, [item('a test apple', 2), item('a test potion')]);

    add('(Glowing) a test ring');
    add('test potions', 2);
    remove('a test apple');
    expect(items()).toEqual([item('a test apple'), item('a test potion', 3), item('a test ring', 1, ['Glowing'])]);

    remove('test potions', 3);
    remove('a test apple');
    expect(items()).toEqual([item('a test ring', 1, ['Glowing'])]);
    expect(unconfirmed()).toBe(false);
  });

  it('uses whichever reading of a message names a listed item', () => {
    saveListing(KEY, [item('a letter from the king')]);

    applyItemEvent(KEY, { kind: 'add', names: ['a letter', 'a letter from the king'], count: 1 });

    expect(items()).toEqual([item('a letter from the king', 2)]);
  });

  it.each([
    ['removing something not listed', () => remove('a test pear')],
    ['removing more than is listed', () => remove('test apples', 3)],
    ['several of something not listed', () => add('test pears', 2)],
    ['death', () => applyItemEvent(KEY, { kind: 'death' })],
  ])('keeps the counts and marks the list unconfirmed on %s', (_, act) => {
    saveListing(KEY, [item('a test apple', 2)]);

    act();

    expect(items()).toEqual([item('a test apple', 2)]);
    expect(unconfirmed()).toBe(true);
  });

  it('writes an unconfirmed mark once, and a new listing clears it', () => {
    saveListing(KEY, [item('a test apple')]);
    remove('a test pear');
    const marked = getInventory(KEY);
    remove('a test plum');
    expect(getInventory(KEY)).toBe(marked);

    saveListing(KEY, []);
    expect(unconfirmed()).toBe(false);
  });

  it.each([[{ items: 'no' }], [{ items: [{ name: 'x' }] }], [{ items: [null] }], [{ items: [{ name: 'x', quantity: 1 }] }]])('reads damaged records (%j) as none', (record) => {
    window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify({ characters: { [KEY]: record } }));

    expect(getInventory(KEY)).toBeNull();
  });
});
