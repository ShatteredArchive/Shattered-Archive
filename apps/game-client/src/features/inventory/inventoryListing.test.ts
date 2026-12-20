import { createListingReader } from './inventoryListing';

/** The lists handed over while reading the lines. */
function read(lines: string[], reader = createListingReader()) {
  return lines.map((line) => reader.line(line)).filter(Boolean);
}

const names = (list: ReturnType<typeof read>) => list[0]?.map((item) => `${item.quantity} ${item.name}`);
const PAUSE = '[Hit Return to continue]';

describe('the carried listing', () => {
  it('is handed over at the blank line, with stacks and repeated lines added up', () => {
    const list = read([
      'You are carrying:',
      '( 2) a test apple',
      '     (Glowing) a test ring',
      '     (Humming) a test ring',
      '',
      '     a later indented line',
    ]);

    expect(list).toHaveLength(1);
    expect(names(list)).toEqual(['2 a test apple', '2 a test ring']);
  });

  it('can be empty', () => {
    expect(read(['You are carrying:', '     Nothing.', ''])).toEqual([[]]);
  });

  it('ends at a line that is not an item, such as something happening in the room', () => {
    expect(names(read(['You are carrying:', '     a test apple', 'A test goldfish looks hurt. ']))).toEqual(['1 a test apple']);
  });

  it('is not one without an item: a header quoted in some text changes nothing', () => {
    expect(read(['You are carrying:', 'more than you think.', ''])).toEqual([]);
  });

  it('starts again at a second header', () => {
    const list = read(['You are carrying:', '     a test apple', 'You are carrying:', '     a test pear', '']);

    expect(names(list)).toEqual(['1 a test pear']);
  });

  it.each([
    [["You can't see a thing!", '']],
    [['You peek at the inventory:', '     a test apple', '']],
    [['a test box holds:', '     a test apple', '']],
    [[PAUSE, '     a test apple', '']],
  ])('is not read from %j', (lines) => {
    expect(read(lines)).toEqual([]);
  });

  it('ends at a prompt that has no newline', () => {
    const reader = createListingReader();
    read(['You are carrying:', '     a test apple'], reader);

    expect(reader.idle('')).toBeNull();
    expect(reader.idle('     a test pe')).toBeNull();
    expect(reader.idle('( 2) a')).toBeNull();
    expect(reader.idle('my own prompt> ')).toHaveLength(1);
    expect(reader.idle('my own prompt> ')).toBeNull();
  });

  it('carries over the pager, whose prompt shares a line with the next page', () => {
    const reader = createListingReader();
    read(['You are carrying:', '     a test apple'], reader);
    expect(reader.idle(PAUSE)).toBeNull();
    reader.commandSent(''); // Return

    const list = read([`${PAUSE}     a test pear`, `${PAUSE}`, '', '     a test plum', ''], reader);

    expect(names(list)).toEqual(['1 a test apple', '1 a test pear', '1 a test plum']);
  });

  it('ends at the prompt after the pager when nothing was left to show', () => {
    const reader = createListingReader();
    read(['You are carrying:', '     a test apple', '[Push Enter to Continue]'], reader);

    expect(reader.idle('<100hp> ')).toHaveLength(1);
  });

  it('is dropped when a command quits the pager, but not by a command sent while it is still arriving', () => {
    const reader = createListingReader();
    read(['You are carrying:', '     a test apple'], reader);
    reader.commandSent('north');
    expect(reader.reading()).toBe(true);

    reader.idle(PAUSE);
    reader.commandSent('north');

    expect(reader.reading()).toBe(false);
    expect(read([''], reader)).toEqual([]);
  });
});
