// The path from the recall room to the task master, as the route feature reads it.
import { directionsOf, questMasterPath, setQuestMasterPathProvider } from './questMasterPath';

afterEach(() => setQuestMasterPathProvider(null));

describe('directionsOf', () => {
  it('keeps the moves in order and drops a door to open (the move after it is the move through it)', () => {
    expect(directionsOf(['n', 'open south', 's', 'NE', ' w '])).toEqual(['n', 's', 'ne', 'w']);
    expect(directionsOf(['north', 'up', 'Southwest'])).toEqual(['n', 'u', 'sw']);
  });

  it.each([
    ['a spell', ['n', 'c fly', 's']],
    ['stand', ['stand', 'n']],
    ['an enter', ['n', 'enter mirror']],
    ['a word that is not a direction', ['n', 'nn']],
    ['no commands', []],
    ['only doors', ['open north']],
  ])('gives none for %s, so a path that is not a walk is never guessed at', (_name, commands) => {
    expect(directionsOf(commands)).toBeNull();
  });
});

describe('the registered provider', () => {
  it('gives none until a plugin registers one, or after it is removed', () => {
    expect(questMasterPath()).toBeNull();
    setQuestMasterPathProvider(() => ({ home: 'Somewhere', directions: ['n'] }));
    expect(questMasterPath()).toEqual({ home: 'Somewhere', directions: ['n'] });
    setQuestMasterPathProvider(null);
    expect(questMasterPath()).toBeNull();
  });

  it('asks the provider each time (the player may change home or edit the route in between), and the latest registration wins', () => {
    let directions = ['n'];
    setQuestMasterPathProvider(() => ({ home: 'A', directions }));
    expect(questMasterPath()?.directions).toEqual(['n']);
    directions = ['s', 's'];
    expect(questMasterPath()?.directions).toEqual(['s', 's']);
    setQuestMasterPathProvider(() => ({ home: 'B', directions: ['e'] }));
    expect(questMasterPath()).toEqual({ home: 'B', directions: ['e'] });
  });
});
