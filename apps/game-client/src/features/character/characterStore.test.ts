import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import {
  __resetForTests,
  connectionOfCharacter,
  currentCharacterKey,
  getCharacterState,
  QUIT_LINE,
  startCharacterStore,
  subscribeCharacter,
} from './characterStore';

const open = (host?: string, port?: number) => DispatchEvent('game:remote-server:open', { host, port });
const close = () => DispatchEvent('game:remote-server:close', {});
const login = (name: unknown) => DispatchEvent('game:character-login', { name });
const output = (text: string) => DispatchEvent('shatteredarchive:raw-data', { text });

beforeEach(() => {
  __resetForTests();
});

afterEach(() => {
  __resetForTests();
});

describe('characterStore', () => {
  it('knows nobody until the game says who is playing', () => {
    startCharacterStore();

    expect(getCharacterState()).toEqual({ key: null, name: null, inGame: false });
    expect(currentCharacterKey()).toBeNull();
  });

  it('keys a character by connection and lowercased name', () => {
    startCharacterStore();
    open('dsl-mud.org', 4000);
    login('Testchar');

    expect(getCharacterState()).toEqual({ key: 'dsl-mud::testchar', name: 'Testchar', inGame: true });
    expect(currentCharacterKey()).toBe('dsl-mud::testchar');
  });

  it('keys a custom server by host and port', () => {
    startCharacterStore();
    open('mud.example', 1234);
    login('Testchar');

    expect(currentCharacterKey()).toBe('mud.example:1234::testchar');
    expect(connectionOfCharacter('mud.example:1234::testchar')).toBe('mud.example:1234');
  });

  it('learns the character from a score reply when login data was missed', () => {
    startCharacterStore();
    DispatchEvent('shatteredarchive:score-sheet-exp', { characterName: 'Otherchar', level: 10 });

    expect(currentCharacterKey()).toBe('dsl-mud::otherchar');
  });

  it.each([[''], ['   '], [undefined], [42]])('ignores a login without a usable name (%p)', (name) => {
    startCharacterStore();
    login(name);

    expect(getCharacterState().key).toBeNull();
  });

  it('keeps the last character but not as playing when the connection closes', () => {
    startCharacterStore();
    login('Testchar');
    close();

    expect(getCharacterState()).toEqual({ key: 'dsl-mud::testchar', name: 'Testchar', inGame: false });
    expect(currentCharacterKey()).toBeNull();

    open('dsl-mud.org', 4000);
    expect(currentCharacterKey()).toBeNull();
  });

  it('leaves the game on the quit line, also when it arrives in pieces', () => {
    startCharacterStore();
    login('Testchar');
    output('\u001b[0m' + QUIT_LINE.slice(0, 12));
    expect(currentCharacterKey()).toBe('dsl-mud::testchar');

    output(QUIT_LINE.slice(12) + '\n\r');
    expect(currentCharacterKey()).toBeNull();
    expect(getCharacterState().name).toBe('Testchar');
  });

  it('is not fooled by a chat line quoting the quit sentence', () => {
    startCharacterStore();
    login('Testchar');
    output(`Otherchar says '${QUIT_LINE}'\n\r`);

    expect(currentCharacterKey()).toBe('dsl-mud::testchar');
  });

  it('tells subscribers once per change and stops after unsubscribing', () => {
    const listener = jest.fn();
    const stop = subscribeCharacter(listener);

    login('Testchar');
    login('Testchar');
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    close();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('starting twice does not listen twice', () => {
    const listener = jest.fn();
    subscribeCharacter(listener);
    startCharacterStore();
    login('Testchar');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it.each([
    'game:remote-server:open',
    'game:remote-server:close',
    'game:character-login',
    'shatteredarchive:score-sheet-exp',
    'shatteredarchive:raw-data',
  ])('does not replace the app listener of %s', (name) => {
    const before = jest.fn();
    const stopBefore = ListenEvent(name, before);
    startCharacterStore();

    DispatchEvent(name, {});
    expect(before).toHaveBeenCalledTimes(1);
    stopBefore();

    const after = jest.fn();
    const stopAfter = ListenEvent(name, after);
    DispatchEvent(name, name === 'game:character-login' ? { name: 'Testchar' } : {});
    expect(after).toHaveBeenCalledTimes(1);
    if (name === 'game:character-login') expect(currentCharacterKey()).toBe('dsl-mud::testchar');
    stopAfter();
  });
});
