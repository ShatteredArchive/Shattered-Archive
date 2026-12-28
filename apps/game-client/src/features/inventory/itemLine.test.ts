import { findItem, itemKey, looksListed, mergeItem, parseItemLine, splitFlags } from './itemLine';

const item = (name: string, quantity = 1) => ({ name, quantity, flags: [] });

describe('parseItemLine', () => {
  it.each([
    ['     a test apple', { name: 'a test apple', quantity: 1, flags: [] }],
    ['      pair of test pants', { name: 'pair of test pants', quantity: 1, flags: [] }],
    ['( 2) a test apple', { name: 'a test apple', quantity: 2, flags: [] }],
    ['(12) (Glowing) a test ring', { name: 'a test ring', quantity: 12, flags: ['Glowing'] }],
    ['     (Glowing) (Green Aura) a test staff (worn)  ', { name: 'a test staff (worn)', quantity: 1, flags: ['Glowing', 'Green Aura'] }],
    ['     Nothing.', { name: 'Nothing.', quantity: 1, flags: [] }],
  ])('reads %j', (line, expected) => {
    expect(parseItemLine(line)).toEqual(expected);
  });

  it.each([[''], ['a test apple'], ['    a test apple'], ['     (Glowing)'], ['<100hp> ']])('does not read %j', (line) => {
    expect(parseItemLine(line)).toBeNull();
  });
});

describe('item names', () => {
  it('are the same whatever their case, spacing or leading flags', () => {
    expect(itemKey('(Humming) A  Test Ring')).toBe(itemKey('a test ring'));
    expect(itemKey('a test ring (cracked)')).not.toBe(itemKey('a test ring'));
    expect(splitFlags('(Fireproof) a box')).toEqual({ name: 'a box', flags: ['Fireproof'] });
  });

  it('match the game\'s plural, which drops the article and adds an s', () => {
    const items = [item('a test apple'), item('some test leggings'), item('a bag of test scalps')];

    expect(findItem(items, 'test apples', 2)).toBe(0);
    expect(findItem(items, 'test leggingss', 2)).toBe(1);
    expect(findItem(items, 'bag of test scalpss', 3)).toBe(2);
    expect(findItem(items, 'test apple', 2)).toBe(0);
    expect(findItem(items, 'test apples', 1)).toBe(-1);
    expect(findItem(items, 'test pears', 2)).toBe(-1);
    expect(findItem(items, 'A Test Apple')).toBe(0);
  });

  it('add up', () => {
    expect(mergeItem([item('a test apple', 2)], item('A Test Apple'))).toEqual([item('a test apple', 3)]);
    expect(mergeItem([item('a test apple')], item('a test pear'))).toHaveLength(2);
  });

  it('tell a line that may still be an item from a prompt', () => {
    expect(['  ', '     a te', '( 2) a', '(Glow'].every(looksListed)).toBe(true);
    expect(looksListed('<100hp> ')).toBe(false);
  });
});
