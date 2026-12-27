import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { CombatStep } from './CombatStep';
import { getClassCatalog } from '../../features/autoleveling/autoleveling-classes';
import { setPrefs } from '../../features/autoleveling/autoleveling-user-data';
import { PROFILE_STORAGE_KEY, resetCharacterProfileForTests } from '../../features/character/characterProfile';

jest.mock('../../features/autoleveling/autoleveling-user-data', () => ({
  getBuffOverlayOrNull: jest.fn().mockResolvedValue(null),
  getFightOverlayOrNull: jest.fn().mockResolvedValue(null),
  getLearnedCooldown: jest.fn().mockResolvedValue(null),
  setBuffOverlay: jest.fn().mockResolvedValue(undefined),
  setFightOverlay: jest.fn().mockResolvedValue(undefined),
  setPrefs: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../features/autoleveling/autoleveling-classes', () => ({
  getClassCatalog: jest.fn().mockResolvedValue([]),
  abilitiesForClass: jest.fn(() => []),
  classOffensiveAbilities: jest.fn(() => []),
  classByName: jest.fn((cs: { name: string }[], n: string) =>
    cs.find((c) => c.name.toLowerCase() === n.trim().toLowerCase()),
  ),
  COMBAT_SKILL_NAMES: [],
}));

// Where the class in the Combat step comes from, and who a choice is saved for: the character in the game (their own value over the user's
// default) or, with nobody in the game, the user's default. "Use for all my characters" moves it to the default.

type StepProps = React.ComponentProps<typeof CombatStep>;
const ANN = 'conn-a::ann';
const CATALOG = [
  { name: 'Cleric', isReclass: false, abilities: [] },
  { name: 'Mage', isReclass: false, abilities: [] },
];

const settle = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });

async function mount(over: Partial<StepProps> = {}) {
  const props = {
    areaSlug: 'area-a',
    charName: null,
    charLevel: null,
    playerClass: 'Cleric',
    initiationCommand: '',
    buffs: [],
    fightCommands: [],
    playerAlignment: 'neutral',
    characterKey: ANN,
    classSource: 'last-known',
    seenDiffers: null,
    onClassChosen: jest.fn(),
    onPatch: jest.fn(),
    ...over,
  } as StepProps;
  render(<CombatStep {...props} />);
  await settle();
  return props;
}

beforeEach(() => {
  window.localStorage.clear();
  resetCharacterProfileForTests();
  jest.mocked(getClassCatalog).mockResolvedValue(CATALOG as never);
  jest.mocked(setPrefs).mockClear();
});

describe('CombatStep: where the class comes from', () => {
  it.each([
    ['chosen', 'Class from: your choice.'],
    ['seen', 'Class from: seen at login.'],
    ['last-known', 'Class from: last known.'],
    ['default', 'Class from: default, none known yet.'],
  ] as const)('names the %s source next to the class', async (source, text) => {
    await mount({ classSource: source });
    expect(screen.getByTestId('class-source')).toHaveTextContent(text);
  });

  it('says what the game shows when it is not the class chosen, and changes nothing (E60)', async () => {
    const props = await mount({ classSource: 'chosen', seenDiffers: 'Mage' });
    expect(screen.getByTestId('class-source')).toHaveTextContent(
      'The game shows you as a Mage; your choice of Cleric is kept.',
    );
    expect(props.onPatch).not.toHaveBeenCalledWith(expect.objectContaining({ playerClass: expect.anything() }));
    expect(setPrefs).not.toHaveBeenCalled();
  });

  it('shows no source line before a class is in use', async () => {
    await mount({ playerClass: null });
    expect(screen.queryByTestId('class-source')).not.toBeInTheDocument();
  });
});

describe('CombatStep: who a choice is saved for', () => {
  it("saves a picked class as the character's own and asks the wizard to read its source again", async () => {
    const props = await mount();
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'Mage' } });
    await settle();
    expect(setPrefs).toHaveBeenCalledWith({ playerClass: 'Mage' }, { kind: 'character', characterKey: ANN });
    expect(props.onClassChosen).toHaveBeenCalledTimes(1);
  });

  it("saves it as the user's default with nobody in the game", async () => {
    await mount({ characterKey: null });
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'Mage' } });
    await settle();
    expect(setPrefs).toHaveBeenCalledWith({ playerClass: 'Mage' }, { kind: 'user' });
    expect(screen.queryByRole('button', { name: 'Use for all my characters' })).not.toBeInTheDocument();
  });

  it('"Use for all my characters" writes the default, then drops this character\'s own value', async () => {
    const props = await mount({ classSource: 'chosen' });
    fireEvent.click(screen.getByRole('button', { name: 'Use for all my characters' }));
    await settle();
    expect(jest.mocked(setPrefs).mock.calls).toEqual([
      [{ playerClass: 'Cleric' }, { kind: 'user' }],
      [{ playerClass: 'Cleric' }, { kind: 'character', characterKey: ANN }],
    ]);
    expect(props.onClassChosen).toHaveBeenCalledTimes(1);
  });

  it('saves an alignment for the character too', async () => {
    const props = await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Evil' }));
    await settle();
    expect(setPrefs).toHaveBeenCalledWith({ playerAlignment: 'evil' }, { kind: 'character', characterKey: ANN });
    expect(props.onClassChosen).toHaveBeenCalled();
  });
});

describe('CombatStep: the race reaches the defaults seam', () => {
  it('seeds the same rows with a known race as without one (the race table is a later change)', async () => {
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ characters: { [ANN]: { level: 5, className: 'Cleric', raceName: 'Dwarf', seenAt: 1 } } }),
    );
    resetCharacterProfileForTests();
    const props = await mount({ charLevel: 10 });
    expect(props.onPatch).toHaveBeenCalledWith({ buffs: [], fightCommands: [] });
  });
});
