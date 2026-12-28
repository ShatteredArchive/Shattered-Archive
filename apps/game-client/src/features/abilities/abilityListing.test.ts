import { createAbilityReader, parseAbilityRow } from './abilityListing';

const spell = (name: string, level: number, cost: number | null, percent: number | null) => ({ name, level, cost, percent });
const read = (lines: string[], reader = createAbilityReader()) => lines.map((line) => reader.line(line)).filter(Boolean);
const PAUSE = '[Hit Return to continue]';

describe('parseAbilityRow', () => {
  it('reads two to a line, with and without costs, and n/a', () => {
    expect(parseAbilityRow(' test light         10 mana,   1% test fire          5 mana,  75% ', 3)).toEqual([
      spell('test light', 3, 10, 1),
      spell('test fire', 3, 5, 75),
    ]);
    expect(parseAbilityRow('  test axe                100%      test dagger              75%      ', 1)).toEqual([
      spell('test axe', 1, null, 100),
      spell('test dagger', 1, null, 75),
    ]);
    expect(parseAbilityRow("tester's we come, we try  n/a", 51)).toEqual([spell("tester's we come, we try", 51, null, null)]);
  });

  it('reads a cost one space from the name', () => {
    expect(parseAbilityRow('create test symbol 100 mana, 75%', 40)).toEqual([spell('create test symbol', 40, 100, 75)]);
  });

  it.each([[''], ['A tester looks hurt.'], ['test light 10 mana, 1% and more'], ['you gain 5 practices']])(
    'does not read %j',
    (text) => {
      expect(parseAbilityRow(text, 1)).toBeNull();
    },
  );
});

describe('the ability listing', () => {
  it('collects the level blocks until the blank line, as one listing with costs', () => {
    const [listing, ...more] = read([
      'Level  1: test light          10 mana,   1% ',
      'Level  3: test cause         15 mana,   1% test fire          5 mana,  75% ',
      '          test unlearned   n/a ',
      '',
      '          test afterwards   5% ',
    ]);

    expect(more).toEqual([]);
    expect(listing?.costed).toBe(true);
    expect(listing?.abilities).toEqual([
      spell('test light', 1, 10, 1),
      spell('test cause', 3, 15, 1),
      spell('test fire', 3, 5, 75),
      spell('test unlearned', 3, null, null),
    ]);
  });

  it('is a listing without costs when nothing has one', () => {
    expect(read(['Level  1: test axe 100% test dagger 75%', ''])[0]).toMatchObject({ costed: false });
  });

  it.each([
    [['          test axe 100%', '']],
    [['Level up! You are now level 12.', '']],
    [['Level  5: a few words of help.', '']],
  ])('does not start at %j', (lines) => {
    expect(read(lines)).toEqual([]);
  });

  it('waits for a row still arriving, and ends at a prompt', () => {
    const reader = createAbilityReader();
    read(['Level  1: test axe 100%'], reader);

    for (const part of ['   ', 'L', 'Lev', 'Level ', 'Level  3: test f']) expect(reader.idle(part)).toBeNull();
    expect(reader.idle('Look> ')?.abilities).toHaveLength(1);
  });

  it('carries over the pager, and is dropped when a command quits it', () => {
    const reader = createAbilityReader();
    read(['Level  1: test axe 100%'], reader);
    reader.idle(PAUSE);
    reader.commandSent('');

    const [whole] = read([`${PAUSE}Level  3: test mace 75%`, ''], reader);
    expect(whole?.abilities.map((a) => a.name)).toEqual(['test axe', 'test mace']);

    read(['Level  1: test axe 100%'], reader);
    reader.idle(PAUSE);
    reader.commandSent('north');
    expect(read([''], reader)).toEqual([]);
  });
});
