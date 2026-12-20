import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter } from '../character/characterStore';
import { __resetForTests as resetCapture, startAbilityCapture } from './abilityCapture';
import { __resetForTests as resetStore, getAbilities } from './abilityStore';

const KEY = 'dsl-mud::testchar';
const raw = (text: string) => DispatchEvent('shatteredarchive:raw-data', { text });
const say = (...lines: string[]) => raw(lines.map((line) => `${line}\n\r`).join(''));
const login = (name = 'Testchar') => DispatchEvent('game:character-login', { name });
const spells = (key = KEY) => getAbilities(key)?.costed.map((a) => a.name);

beforeEach(() => {
  window.localStorage.clear();
  resetCharacter();
  resetStore();
  resetCapture();
  startAbilityCapture();
  login();
});

afterAll(() => {
  resetCapture();
  resetCharacter();
});

describe('ability capture', () => {
  it('records a listing sent in pieces, colour codes and all', () => {
    const text = 'Level  1: \u001b[0;36mtest light\u001b[0m   10 mana,  50%\n\r\n\r';
    for (const character of text) raw(character);

    expect(spells()).toEqual(['test light']);
  });

  it('records nothing before a character is known', () => {
    DispatchEvent('game:remote-server:close', {});

    say('Level  1: test light 10 mana, 50%', '');

    expect(getAbilities(KEY)).toBeNull();
  });

  it('writes a listing to the character it started under, and drops one cut off by a disconnect', () => {
    say('Level  1: test light 10 mana, 50%');
    login('Otherchar');
    say('');
    expect(spells()).toEqual(['test light']);
    expect(getAbilities('dsl-mud::otherchar')).toBeNull();

    say('Level  1: test fire 10 mana, 50%');
    DispatchEvent('game:remote-server:close', {});
    login('Testchar');
    say('');
    expect(spells()).toEqual(['test light']);
  });
});
