import { memoryKvStore } from './autoleveling-idb';
import { __setUserDataStoreForTests, setPrefs } from './autoleveling-user-data';
import { readWizardClass } from './autolevelingClass';
import { defaultsFor } from './autoleveling-class-defaults';
import { PROFILE_STORAGE_KEY, resetCharacterProfileForTests } from '../character/characterProfile';

const ANN = 'conn-a::ann';
const STARTED = 1_000;

const knowProfile = (profile: Record<string, unknown>): void => {
  window.localStorage.setItem(
    PROFILE_STORAGE_KEY,
    JSON.stringify({ characters: { [ANN]: { level: 10, raceName: null, seenAt: 1, ...profile } } }),
  );
  resetCharacterProfileForTests();
};

beforeEach(() => {
  window.localStorage.clear();
  resetCharacterProfileForTests();
  __setUserDataStoreForTests(memoryKvStore());
});

describe('the class the wizard preselects', () => {
  it('is the warrior, named as the default, when nothing is known', async () => {
    expect(await readWizardClass(ANN, STARTED)).toEqual({
      className: 'Warrior',
      source: 'default',
      seenDiffers: null,
      raceName: null,
    });
    expect((await readWizardClass(null, STARTED)).source).toBe('default');
  });

  it('is the class the game showed this session, as seen', async () => {
    knowProfile({ className: 'Cleric', classSeenAt: STARTED + 5, raceName: 'Dwarf' });
    expect(await readWizardClass(ANN, STARTED)).toEqual({
      className: 'Cleric',
      source: 'seen',
      seenDiffers: null,
      raceName: 'Dwarf',
    });
  });

  it('is the last known class when the game showed it in an earlier session', async () => {
    knowProfile({ className: 'Cleric', classSeenAt: STARTED - 5 });
    expect((await readWizardClass(ANN, STARTED)).source).toBe('last-known');
  });

  it('is last known for a class kept before the time it was shown was recorded', async () => {
    knowProfile({ className: 'Cleric' });
    expect((await readWizardClass(ANN, STARTED)).source).toBe('last-known');
  });

  it('is the class the preferences held before they were per character, when the game showed none', async () => {
    await setPrefs({ playerClass: 'Paladin' });
    expect(await readWizardClass(ANN, STARTED)).toMatchObject({ className: 'Paladin', source: 'last-known' });
  });

  it("is the character's own choice first, and says when the game showed another class, changing nothing (E60)", async () => {
    await setPrefs({ playerClass: 'Warrior' });
    await setPrefs({ playerClass: 'Paladin' }, { kind: 'character', characterKey: ANN });
    knowProfile({ className: 'Cleric', classSeenAt: STARTED + 5 });
    expect(await readWizardClass(ANN, STARTED)).toMatchObject({
      className: 'Paladin',
      source: 'chosen',
      seenDiffers: 'Cleric',
    });
  });

  it('does not report a difference when the choice is the class the game showed, however it is spelled', async () => {
    await setPrefs({ playerClass: 'Warrior' });
    await setPrefs({ playerClass: 'cleric' }, { kind: 'character', characterKey: ANN });
    knowProfile({ className: 'Cleric', classSeenAt: STARTED + 5 });
    expect((await readWizardClass(ANN, STARTED)).seenDiffers).toBeNull();
  });
});

describe('defaultsFor: the one place the wizard asks for class defaults', () => {
  const abilities = [{ name: 'bash', level: 1, type: 'skill', lagMs: 0 }] as never;
  const input = { abilities, offense: abilities, charLevel: 10 };

  it('gives the same rows for any race as for none today', () => {
    expect(defaultsFor('Dwarf', input)).toEqual(defaultsFor(null, input));
    expect(defaultsFor(null, input).fight.map((r) => r.cmd)).toEqual(['bash']);
  });
});
