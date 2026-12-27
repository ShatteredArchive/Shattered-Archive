import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import AutoLevelingWizard from './AutoLevelingWizard';
import { createDefaultAutoLevelConfig } from '../features/autoleveling/autoleveling-defaults';
import { __setAreaStoreForTests } from '../features/autoleveling/autoleveling-content';
import { __setClassStoreForTests } from '../features/autoleveling/autoleveling-classes';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import {
  __setUserDataStoreForTests,
  getCharacterPrefs,
  getPrefs,
  setPrefs,
} from '../features/autoleveling/autoleveling-user-data';
import { PROFILE_STORAGE_KEY, resetCharacterProfileForTests } from '../features/character/characterProfile';

let mockKey: string | null = null;
const characterListeners = new Set<() => void>();
jest.mock('../features/character/characterStore', () => ({
  startCharacterStore: jest.fn(),
  getCharacterState: () => ({ key: mockKey, name: null, inGame: mockKey !== null }),
  currentCharacterKey: () => mockKey,
  connectionOfCharacter: (key: string) => key.slice(0, key.lastIndexOf('::')),
  subscribeCharacter: (listener: () => void) => {
    characterListeners.add(listener);
    return () => characterListeners.delete(listener);
  },
}));

// The class the wizard preselects for the character in the game, where it came from, and who a choice is saved for. Through the real wizard on
// in-memory storage; the served content is a mocked fetch.

const RANGER = { lookName: 'A centaur ranger eyes you warily.', engageName: 'ranger', level: 15 };
const SCOUT = { lookName: 'A lone centaur scout watches the road.', engageName: 'scout', level: 12 };
const RANGER_ID = 'a:a centaur ranger eyes you warily.';
const SCOUT_ID = 'a:a lone centaur scout watches the road.';

function mockFetch() {
  (global as any).fetch = jest.fn(async (url: string) => ({
    ok: true,
    json: async () => {
      if (url.includes('/classes')) return { classes: [] };
      if (url.includes('/areas/')) {
        return {
          slug: 'centaur-village',
          areaName: 'Centaur Village',
          continent: 'Arkania',
          areaId: 'CentaurVillage',
          levelRange: [10, 20],
          startRoom: 'The Highroad',
          speedwalkToStart: '',
          requiredActions: [],
          dirs: ['n'],
          notes: '',
          isExcellentLevelingArea: true,
          recommendedTargets: [RANGER, SCOUT],
        };
      }
      return {
        areas: [
          {
            slug: 'centaur-village',
            areaName: 'Centaur Village',
            continent: 'Arkania',
            levelRange: [10, 20],
            isExcellentLevelingArea: true,
            stepCount: 1,
            targetCount: 2,
          },
        ],
      };
    },
  }));
}

const noop = () => undefined;

function renderWizard() {
  return render(
    <AutoLevelingWizard
      isOpen
      onClose={noop}
      connectionId="conn"
      isConnected
      config={createDefaultAutoLevelConfig()}
      setConfig={noop}
      runState={{ status: 'idle' } as any}
      xpProgress={null}
      socketReady
      start={noop}
      stop={noop}
      pause={noop}
      resume={noop}
      resetToDefaults={noop}
      moveNext={noop}
      movePrev={noop}
      rescanRoom={noop}
    />,
  );
}

const click = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};

/** To the Combat step of the one area. */
async function openCombat() {
  await screen.findByRole('button', { name: /Centaur Village/ });
  await click(/Centaur Village/);
  await waitFor(() => expect(screen.getByRole('button', { name: /Next ▶/ })).toBeEnabled());
  await click(/Next ▶/);
  await waitFor(() => expect(screen.queryByText('Loading targets…')).toBeNull());
  await click(/Next ▶/);
  await screen.findByLabelText('Class');
}

const ANN = 'conn::ann';
const know = (profile: Record<string, unknown>) => {
  window.localStorage.setItem(
    PROFILE_STORAGE_KEY,
    JSON.stringify({ characters: { [ANN]: { level: 20, raceName: null, seenAt: 1, ...profile } } }),
  );
  resetCharacterProfileForTests();
};

beforeEach(() => {
  window.localStorage.clear();
  resetCharacterProfileForTests();
  mockKey = null;
  __setAreaStoreForTests(memoryKvStore());
  __setClassStoreForTests(memoryKvStore());
  __setUserDataStoreForTests(memoryKvStore());
  mockFetch();
});

describe('the class the wizard preselects (E58, E59, E60)', () => {
  it('is the warrior, named as the default, when nothing is known', async () => {
    renderWizard();
    await openCombat();
    expect(screen.getByLabelText('Class')).toHaveValue('Warrior');
    expect(screen.getByTestId('class-source')).toHaveTextContent('Class from: default, none known yet.');
  });

  it('is the last known class of the character in the game', async () => {
    mockKey = ANN;
    know({ className: 'Cleric', classSeenAt: 1 });
    renderWizard();
    await openCombat();
    expect(screen.getByLabelText('Class')).toHaveValue('Cleric');
    expect(screen.getByTestId('class-source')).toHaveTextContent('Class from: last known.');
  });

  it('is the class saved before preferences were per character, for a character that never chose', async () => {
    mockKey = ANN;
    await setPrefs({ playerClass: 'Cleric' });
    renderWizard();
    await openCombat();
    expect(screen.getByLabelText('Class')).toHaveValue('Cleric');
  });

  it("is a character's own choice over what the game showed, and the wizard says so and keeps the choice", async () => {
    mockKey = ANN;
    await setPrefs({ playerClass: 'Warrior' });
    await setPrefs({ playerClass: 'Cleric' }, { kind: 'character', characterKey: ANN });
    know({ className: 'Mage', classSeenAt: 1 });
    renderWizard();
    await openCombat();
    expect(screen.getByLabelText('Class')).toHaveValue('Cleric');
    expect(screen.getByTestId('class-source')).toHaveTextContent(
      'The game shows you as a Mage; your choice of Cleric is kept.',
    );
  });

  it('never takes the class of a character on another connection', async () => {
    mockKey = 'other::bea';
    window.localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({ characters: { 'other::bea': { level: 9, className: 'Cleric', raceName: null, seenAt: 1 } } }),
    );
    resetCharacterProfileForTests();
    renderWizard();
    await openCombat();
    expect(screen.getByLabelText('Class')).toHaveValue('Warrior');
  });

  it("saves a pick for the character, updates the source to their choice, and leaves the user's default alone", async () => {
    mockKey = ANN;
    await setPrefs({ playerClass: 'Warrior' });
    renderWizard();
    await openCombat();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'Cleric' } });
    });
    await waitFor(() => expect(screen.getByTestId('class-source')).toHaveTextContent('Class from: your choice.'));
    expect(await getCharacterPrefs(ANN)).toEqual({ playerClass: 'Cleric' });
    expect((await getPrefs()).playerClass).toBe('Warrior');
  });
});
