import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { __resetForTests as resetCharacter } from '../character/characterStore';
import { __resetForTests as resetCapture, startInventoryCapture } from './inventoryCapture';
import { __resetForTests as resetStore, getInventory } from './inventoryStore';

const KEY = 'dsl-mud::testchar';
const raw = (text: string) => DispatchEvent('shatteredarchive:raw-data', { text });
const say = (...lines: string[]) => raw(lines.map((line) => `${line}\r\n`).join(''));
const login = (name = 'Testchar') => DispatchEvent('game:character-login', { name });
const carried = (key = KEY) => getInventory(key)?.items.map((item) => `${item.quantity} ${item.name}`);
const listing = () => say('You are carrying:', '     a test apple', '');

beforeEach(() => {
  window.localStorage.clear();
  resetCharacter();
  resetStore();
  resetCapture();
  startInventoryCapture();
  startInventoryCapture(); // a second start adds nothing
  login();
});

afterAll(() => {
  resetCapture();
  resetCharacter();
});

describe('inventory capture', () => {
  it('leaves a listener without a key of its own on the same event working', () => {
    const other = jest.fn();
    const off = ListenEvent('shatteredarchive:raw-data', other);

    listing();

    expect(other).toHaveBeenCalledTimes(1);
    expect(carried()).toEqual(['1 a test apple']);
    off();
  });

  it('records a listing and follows the messages after it', () => {
    listing();
    say('You get a test pear.', 'You eat a test apple.');

    expect(carried()).toEqual(['1 a test pear']);
  });

  it('joins text split anywhere, colour codes and bells included', () => {
    const text = '\u001b[0;32mYou are carrying:\u001b[0m\r\n     (\u001b[1;33mGlowing\u001b[0m) a test ring\u0007\r\n\r\n';
    for (const character of text) raw(character);

    expect(getInventory(KEY)?.items).toEqual([{ name: 'a test ring', quantity: 1, flags: ['Glowing'] }]);
  });

  it('takes a list closed only by the prompt, and applies a message on the line that ends one', () => {
    say('You are carrying:', '     a test apple');
    raw('<100hp> ');
    expect(carried()).toEqual(['1 a test apple']);

    say('', 'You are carrying:', '     a test apple', 'Testfriend gives you a test pear.');
    expect(carried()).toEqual(['1 a test apple', '1 a test pear']);
  });

  it('drops a list quit at the pager', () => {
    say('You are carrying:', '     a test apple');
    raw('[Hit Return to continue]');
    DispatchEvent('shatteredarchive:command-sent', { text: 'look' });
    say('', 'A test room.', '');

    expect(getInventory(KEY)).toBeNull();
  });

  it.each(['game:remote-server:close', 'game:remote-server:open'])('drops a half read list on %s', (event) => {
    say('You are carrying:', '     a test apple');

    DispatchEvent(event, {});
    login();
    say('');

    expect(getInventory(KEY)).toBeNull();
  });

  it('records nothing before login or after the character quits', () => {
    DispatchEvent('game:remote-server:close', {});
    listing();
    expect(getInventory(KEY)).toBeNull();

    login();
    listing();
    say('Alas, all good things must come to an end.');
    say('You get a test pear.');
    say('You are carrying:', '     Nothing.', '');

    expect(carried()).toEqual(['1 a test apple']);
  });

  it('writes a list to the character it started under', () => {
    say('You are carrying:', '     a test apple');
    login('Otherchar');
    say('');

    expect(carried()).toEqual(['1 a test apple']);
    expect(getInventory('dsl-mud::otherchar')).toBeNull();
  });

  it('ignores an event with no text, and leaves the list alone for a peek', () => {
    listing();
    DispatchEvent('shatteredarchive:raw-data', {});
    DispatchEvent('shatteredarchive:command-sent', {});
    say('You peek at the inventory:', '     a test plum', '');

    expect(carried()).toEqual(['1 a test apple']);
  });
});
