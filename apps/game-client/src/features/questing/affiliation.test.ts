import { __resetForTests, QUIT_LINE, startCharacterStore } from '../character/characterStore';
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { affiliationOf, startAffiliation, stopAffiliation } from './affiliation';

const KEY_A = 'conn::tester one';
const KEY_B = 'conn::tester two';
const login = (payload: Record<string, unknown>) => DispatchEvent('game:character-login', payload);
const output = (text: string) => DispatchEvent('shatteredarchive:raw-data', { text });

beforeEach(() => {
  stopAffiliation();
  __resetForTests();
  startCharacterStore();
  startAffiliation();
});
afterEach(() => {
  stopAffiliation();
  __resetForTests();
});

describe('affiliation', () => {
  it('knows nothing before a login, and for no character key', () => {
    expect(affiliationOf(KEY_A)).toBeNull();
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    expect(affiliationOf(null)).toBeNull();
  });

  it('reads a clan and a kingdom from the login, for that character only', () => {
    login({ name: 'Tester One', is_clan: true, clan: ' Wargar ', is_kingdom: true, kingdom: 'Thaxanos' });
    expect(affiliationOf(KEY_A)).toEqual({ clan: 'Wargar', kingdom: 'Thaxanos' });
    expect(affiliationOf(KEY_B)).toBeNull();
  });

  it('a false flag means "has none", and a missing field means "not said" (E47)', () => {
    login({ name: 'Tester One', is_clan: false, clan: 'Left Over', is_kingdom: false });
    expect(affiliationOf(KEY_A)).toEqual({ clan: null, kingdom: null });

    login({ name: 'Tester One', is_kingdom: true, kingdom: 'Darkonin' });
    expect(affiliationOf(KEY_A)).toEqual({ clan: undefined, kingdom: 'Darkonin' });

    login({ name: 'Tester One', is_clan: true, clan: '   ', is_kingdom: true });
    expect(affiliationOf(KEY_A)).toEqual({ clan: undefined, kingdom: undefined });
  });

  it("a second login replaces the first: the old character's answer is never read for the new one (E46)", () => {
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    login({ name: 'Tester Two', is_clan: false, is_kingdom: true, kingdom: 'Verminasia' });
    expect(affiliationOf(KEY_A)).toBeNull();
    expect(affiliationOf(KEY_B)).toEqual({ clan: null, kingdom: 'Verminasia' });
  });

  it('a login with no payload at all leaves nothing behind', () => {
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    DispatchEvent('game:character-login', undefined as unknown as object);
    expect(affiliationOf(KEY_A)).toBeNull();
  });

  it('a login with no name leaves nothing behind', () => {
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    login({ is_clan: true, clan: 'Shadow' });
    expect(affiliationOf(KEY_A)).toBeNull();
  });

  it('is forgotten on the quit line (E47)', () => {
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    output(`${QUIT_LINE}\n`);
    expect(affiliationOf(KEY_A)).toBeNull();
  });

  it('is forgotten when the connection drops (E47)', () => {
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    DispatchEvent('game:remote-server:close', {});
    expect(affiliationOf(KEY_A)).toBeNull();
  });

  it('starting twice binds the listeners once, and stopping lets go of them', () => {
    startAffiliation();
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    expect(affiliationOf(KEY_A)).not.toBeNull();
    stopAffiliation();
    expect(affiliationOf(KEY_A)).toBeNull();
    login({ name: 'Tester One', is_clan: true, clan: 'Wargar', is_kingdom: false });
    expect(affiliationOf(KEY_A)).toBeNull();
  });
});
