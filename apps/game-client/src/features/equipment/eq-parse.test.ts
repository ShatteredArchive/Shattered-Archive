import { buildEqSnapshot, isEqEnd, isEqHeader } from './eq-parse';

const rawLines = (snapshot: ReturnType<typeof buildEqSnapshot>) =>
  Object.fromEntries(Object.entries(snapshot.slots).map(([slot, entry]) => [slot, entry?.rawLine]));

describe('isEqHeader and isEqEnd', () => {
  it('recognises the header through colour codes, and a blank line as the end', () => {
    expect(isEqHeader('\u001b[1mYou are using:\u001b[0m\r\n')).toBe(true);
    expect(isEqHeader('You are carrying:')).toBe(false);
    expect(isEqEnd('  \r\n')).toBe(true);
    expect(isEqEnd('<wielded> a test blade')).toBe(false);
  });
});

describe('buildEqSnapshot', () => {
  it('keeps both of a pair in the worn list, in the game\'s order', () => {
    const snapshot = buildEqSnapshot([
      '<worn on finger>     a test ring',
      '<worn on finger>     (Glowing) a test band',
      '<worn around neck>   a test charm',
      '<something else>     a test oddity',
    ]);

    expect(snapshot.worn?.map((entry) => [entry.slot, entry.rawLine, entry.dirty])).toEqual([
      ['worn_on_finger', 'a test ring', false],
      ['worn_on_finger', '(Glowing) a test band', false],
      ['worn_around_neck', 'a test charm', false],
    ]);
  });

  it('fills the slot each tag names and keeps every line', () => {
    const snapshot = buildEqSnapshot([
      '<used as light>      a test lantern',
      '\u001b[32m<wielded>            (Glowing) a test blade\u001b[0m',
      '',
      '<secondary weapon>   a test dagger',
      '<worn as shield>     a test board',
    ]);

    expect(rawLines(snapshot)).toEqual({
      used_as_light: 'a test lantern',
      wielded: '(Glowing) a test blade',
      secondary_weapon: 'a test dagger',
      worn_as_shield: 'a test board',
    });
    expect(snapshot.allLines).toHaveLength(4);
    expect(snapshot.allLines[1]).toBe('<wielded>            (Glowing) a test blade');
  });

  it('ignores untagged lines and unknown tags', () => {
    const snapshot = buildEqSnapshot(['You are using:', '<worn on tail> a test ribbon']);

    expect(snapshot.slots).toEqual({});
    expect(snapshot.allLines).toEqual(['You are using:', '<worn on tail> a test ribbon']);
  });
});
