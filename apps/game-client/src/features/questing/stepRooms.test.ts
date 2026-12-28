import { parseStepRooms, sameRoom, STEP_NAMES } from './stepRooms';

describe('parseStepRooms', () => {
  it('reads each named step with its room, trimmed', () => {
    expect(parseStepRooms(JSON.stringify({ sell: " Ethan's Store ", vault: 'Chamber of Repose' }))).toEqual({
      rooms: { sell: "Ethan's Store", vault: 'Chamber of Repose' },
      problems: [],
    });
  });

  it.each([[undefined], [null], [''], ['  '], ['{}']])('has no rooms and no problem for %p', (setting) => {
    expect(parseStepRooms(setting)).toEqual({ rooms: {}, problems: [] });
  });

  it('says so when the text is not JSON, and uses no rooms', () => {
    expect(parseStepRooms('{"sell":')).toEqual({
      rooms: {},
      problems: ['The step rooms are not valid JSON, so none were used.'],
    });
  });

  it.each([['[]'], ['"sell"'], ['5'], ['null']])('says so when %s is not an object', (text) => {
    expect(parseStepRooms(text).rooms).toEqual({});
    expect(parseStepRooms(text).problems).toHaveLength(1);
  });

  it('leaves out a step it does not know and a room that is not text, and keeps the rest', () => {
    const parsed = parseStepRooms(JSON.stringify({ sell: 'Store', dance: 'Floor', buy: 4, vault: '  ' }));
    expect(parsed.rooms).toEqual({ sell: 'Store' });
    expect(parsed.problems).toEqual([
      `Step "dance" is not one of ${STEP_NAMES.join(', ')}: left out.`,
      'Step "buy" has no room title: left out.',
      'Step "vault" has no room title: left out.',
    ]);
  });
});

describe('sameRoom', () => {
  it('matches without case, colour codes or extra spaces', () => {
    expect(sameRoom('\u001b[1;33mChamber  of Repose\u001b[0m ', 'chamber of repose')).toBe(true);
  });
  it('does not match another room, and never an unknown room', () => {
    expect(sameRoom('The Chamber', 'Chamber of Repose')).toBe(false);
    expect(sameRoom(null, 'Chamber of Repose')).toBe(false);
  });
});
