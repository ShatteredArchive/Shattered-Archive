import { DispatchEvent } from '../event-emitter/event-dispatcher';
import {
  bindCharacterProfile,
  catalogClass,
  DEFAULT_CLASS,
  describeClassSource,
  getCharacterProfile,
  isRaceName,
  PROFILE_STORAGE_KEY,
  resetCharacterProfileForTests,
  resolveClass,
  type CharacterProfile,
} from './characterProfile';

// the character store is controlled here: who is in the game, and the listeners that hear it change
let mockKey: string | null = null;
const characterListeners = new Set<() => void>();
const setPlaying = (key: string | null): void => {
  mockKey = key;
  characterListeners.forEach((listener) => listener());
};
jest.mock('./characterStore', () => ({
  startCharacterStore: jest.fn(),
  currentCharacterKey: () => mockKey,
  subscribeCharacter: (listener: () => void) => {
    characterListeners.add(listener);
    return () => characterListeners.delete(listener);
  },
}));

const CATALOG = ['Warrior', 'Cleric', 'Paladin', 'Anti-Paladin'];
const ANN = 'conn::ann';
const BEA = 'conn::bea';

let release: () => void = () => undefined;
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const bind = (classNames: () => Promise<readonly string[]> = async () => CATALOG): void => {
  release = bindCharacterProfile({ classNames });
};
const login = (name: string, level?: unknown): void => DispatchEvent('game:character-login', { name, level });
const identity = (snap: Record<string, unknown>): void => DispatchEvent('shatteredarchive:identity-updated', snap);
const score = (characterName: string, level: unknown): void =>
  DispatchEvent('shatteredarchive:score-sheet-exp', { characterName, level });

beforeEach(() => {
  window.localStorage.clear();
  resetCharacterProfileForTests();
  characterListeners.clear();
  mockKey = null;
});
afterEach(() => release());

describe('the level', () => {
  it('is kept from the login data for the character in the game', () => {
    bind();
    setPlaying(ANN);
    login('Ann', 42);
    expect(getCharacterProfile(ANN)).toMatchObject({ level: 42, className: null, raceName: null });
  });

  it('is kept from a login that arrived before the store knew who is in the game', () => {
    bind();
    login('Ann', 33);
    expect(getCharacterProfile(ANN)).toBeNull();
    setPlaying(ANN);
    expect(getCharacterProfile(ANN)?.level).toBe(33);
  });

  it('is not kept for a different character than the one in the game', () => {
    bind();
    setPlaying(BEA);
    login('Ann', 33);
    expect(getCharacterProfile(ANN)).toBeNull();
    expect(getCharacterProfile(BEA)).toBeNull();
  });

  it('follows the score sheet when the level changes', () => {
    bind();
    setPlaying(ANN);
    login('Ann', 42);
    score('Ann', 43);
    expect(getCharacterProfile(ANN)?.level).toBe(43);
  });

  it.each([[0], [-4], [1.5], ['40'], [null], [1000], [NaN]])('does not keep the level %p', (level) => {
    bind();
    setPlaying(ANN);
    login('Ann', level);
    score('Ann', level);
    expect(getCharacterProfile(ANN)).toBeNull();
  });
});

describe('a repeated reading', () => {
  it('does not rewrite the record when nothing changed', () => {
    bind();
    setPlaying(ANN);
    login('Ann', 42);
    const first = getCharacterProfile(ANN);
    score('Ann', 42);
    expect(getCharacterProfile(ANN)).toBe(first);
  });

  it('marks when the class was shown, and again when an older record says the same class once more', async () => {
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        characters: { [ANN]: { level: 5, className: 'Cleric', raceName: null, seenAt: 1, classSeenAt: 1 } },
      }),
    );
    bind();
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Cleric' });
    await flush();
    expect(getCharacterProfile(ANN)?.classSeenAt).toBeGreaterThan(1);
  });

  it('takes a login that names nobody as the character in the game', () => {
    bind();
    setPlaying(ANN);
    DispatchEvent('game:character-login', { level: 17 });
    expect(getCharacterProfile(ANN)?.level).toBe(17);
  });
});

describe('the class and the race', () => {
  it('keeps a catalog class as the catalog spells it, and a race', async () => {
    bind();
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'cleric', raceName: 'Dwarf' });
    await flush();
    expect(getCharacterProfile(ANN)).toMatchObject({ className: 'Cleric', raceName: 'Dwarf' });
  });

  it('keeps nothing of a class the catalog does not hold (a title is not a class)', async () => {
    bind();
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Sir Ann the Brave', raceName: 'Elf' });
    await flush();
    expect(getCharacterProfile(ANN)).toMatchObject({ className: null, raceName: 'Elf' });
  });

  it.each([['\u001b[1;31mElf'], ['Elf 3'], [''], ['x'], ['A very long sentence about being an elf indeed']])(
    'does not keep the race %p',
    async (raceName) => {
      bind();
      setPlaying(ANN);
      identity({ characterName: 'Ann', raceName });
      await flush();
      expect(getCharacterProfile(ANN)).toBeNull();
    },
  );

  it('stores no class while the catalog is not loaded, and the race all the same', async () => {
    bind(async () => []);
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Cleric', raceName: 'Dwarf' });
    await flush();
    expect(getCharacterProfile(ANN)).toMatchObject({ className: null, raceName: 'Dwarf' });
  });

  it('keeps the last known class when the identity is cleared at a new name, and replaces it at a reclass', async () => {
    bind();
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Cleric', raceName: 'Dwarf' });
    await flush();
    identity({ characterName: 'Ann', className: undefined, raceName: undefined });
    await flush();
    expect(getCharacterProfile(ANN)).toMatchObject({ className: 'Cleric', raceName: 'Dwarf' });
    identity({ characterName: 'Ann', className: 'Paladin' });
    await flush();
    expect(getCharacterProfile(ANN)).toMatchObject({ className: 'Paladin', raceName: 'Dwarf' });
  });

  it('keeps one record per character: A, then B, then A again', async () => {
    bind();
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Cleric' });
    await flush();
    setPlaying(BEA);
    identity({ characterName: 'Bea', className: 'Warrior' });
    await flush();
    identity({ characterName: 'Ann', className: 'Paladin' }); // names the character that is not in the game: ignored
    await flush();
    setPlaying(ANN);
    expect(getCharacterProfile(ANN)?.className).toBe('Cleric');
    expect(getCharacterProfile(BEA)?.className).toBe('Warrior');
  });

  it('takes a reading with no name as the character in the game, and ignores one with nobody in the game', async () => {
    bind();
    identity({ className: 'Cleric' });
    await flush();
    expect(getCharacterProfile(ANN)).toBeNull();
    setPlaying(ANN);
    identity({ className: 'Cleric' });
    await flush();
    expect(getCharacterProfile(ANN)?.className).toBe('Cleric');
  });

  it('stores nothing after the binding is released', async () => {
    bind();
    setPlaying(ANN);
    release();
    identity({ characterName: 'Ann', className: 'Cleric' });
    await flush();
    expect(getCharacterProfile(ANN)).toBeNull();
  });

  it('drops a reading whose catalog answer arrives after the binding was released', async () => {
    let answer: (names: string[]) => void = () => undefined;
    bind(() => new Promise((resolve) => (answer = resolve)));
    setPlaying(ANN);
    identity({ characterName: 'Ann', className: 'Cleric' });
    release();
    answer(CATALOG);
    await flush();
    expect(getCharacterProfile(ANN)).toBeNull();
  });
});

describe('storage', () => {
  it('keeps the profile between page loads', async () => {
    bind();
    setPlaying(ANN);
    login('Ann', 50);
    identity({ characterName: 'Ann', className: 'Cleric', raceName: 'Dwarf' });
    await flush();
    resetCharacterProfileForTests(); // a new page: nothing is held in memory
    const stored = JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY) ?? '{}');
    expect(stored.characters[ANN]).toMatchObject({ level: 50, className: 'Cleric', raceName: 'Dwarf' });
    expect(getCharacterProfile(ANN)).toMatchObject({ level: 50, className: 'Cleric' });
  });

  it('holds the value in memory when storage refuses it, and says so once', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    try {
      bind();
      setPlaying(ANN);
      login('Ann', 12);
      score('Ann', 13);
      expect(getCharacterProfile(ANN)?.level).toBe(13);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      set.mockRestore();
      warn.mockRestore();
    }
  });

  it('ignores a stored record that is not a profile', () => {
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        characters: { [ANN]: { level: 'high' }, [BEA]: { level: 5, className: null, raceName: null, seenAt: 1 } },
      }),
    );
    expect(getCharacterProfile(ANN)).toBeNull();
    expect(getCharacterProfile(BEA)).toEqual<CharacterProfile>({
      level: 5,
      className: null,
      raceName: null,
      seenAt: 1,
    });
  });

  it('has no profile for nobody', () => {
    expect(getCharacterProfile(null)).toBeNull();
  });
});

describe('resolveClass: the order of the class to use', () => {
  it.each([
    [{ chosen: 'Cleric', seen: 'Paladin', lastKnown: 'Warrior' }, 'Cleric', 'chosen'],
    [{ chosen: null, seen: 'Paladin', lastKnown: 'Warrior' }, 'Paladin', 'seen'],
    [{ seen: '', lastKnown: 'Warrior' }, 'Warrior', 'last-known'],
    [{ chosen: '  ', seen: undefined, lastKnown: ' Cleric ' }, 'Cleric', 'last-known'],
    [{}, DEFAULT_CLASS, 'default'],
    [{ chosen: null, seen: null, lastKnown: null }, DEFAULT_CLASS, 'default'],
  ])('%j gives %s from %s', (input, className, source) => {
    expect(resolveClass(input)).toEqual({ className, source });
  });

  it('never reports the default as seen, even when the default class was also the last known', () => {
    expect(resolveClass({}).source).toBe('default');
    expect(resolveClass({ lastKnown: DEFAULT_CLASS }).source).toBe('last-known');
  });

  it('names each source in words', () => {
    expect(describeClassSource('chosen')).toBe('your choice');
    expect(describeClassSource('seen')).toBe('seen at login');
    expect(describeClassSource('last-known')).toBe('last known');
    expect(describeClassSource('default')).toMatch(/default/);
  });
});

describe('the small checks', () => {
  it('matches a class to the catalog case-blind and trims it', () => {
    expect(catalogClass(' anti-paladin ', CATALOG)).toBe('Anti-Paladin');
    expect(catalogClass('Bard', CATALOG)).toBeNull();
    expect(catalogClass(7, CATALOG)).toBeNull();
  });
  it('accepts race names with hyphens and apostrophes and nothing else', () => {
    expect(isRaceName('Half-Elf')).toBe(true);
    expect(isRaceName("Drow's kin")).toBe(true);
    expect(isRaceName('Elf!')).toBe(false);
    expect(isRaceName(4)).toBe(false);
  });
});
