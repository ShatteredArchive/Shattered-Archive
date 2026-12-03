import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import AutoLevelingWizard from './AutoLevelingWizard';
import { createDefaultAutoLevelConfig } from '../features/autoleveling/autoleveling-defaults';
import { __setAreaStoreForTests } from '../features/autoleveling/autoleveling-content';
import { __setClassStoreForTests } from '../features/autoleveling/autoleveling-classes';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { __setUserDataStoreForTests } from '../features/autoleveling/autoleveling-user-data';

// Auto assist on the wizard's Start step (run as): the button, the one-paragraph explanation that shows only while it is chosen, the config the
// wizard hands the engine, and the buttons being locked while a run is active. Through the real wizard on in-memory storage; served content is a mocked fetch.

const RANGER = { lookName: 'A centaur ranger eyes you warily.', engageName: 'ranger', level: 15 };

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
          recommendedTargets: [RANGER],
        };
      }
      return {
        areas: [{ slug: 'centaur-village', areaName: 'Centaur Village', continent: 'Arkania', levelRange: [10, 20], isExcellentLevelingArea: true, stepCount: 1, targetCount: 1 }],
      };
    },
  }));
}

const noop = () => undefined;

function renderWizard(runState: Record<string, unknown> = { status: 'idle' }, setConfig: (c: unknown) => void = noop) {
  return render(
    <AutoLevelingWizard
      isOpen
      onClose={noop}
      connectionId="conn"
      isConnected
      config={createDefaultAutoLevelConfig()}
      setConfig={setConfig as never}
      runState={runState as any}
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

/** Area -> Targets -> Combat -> Rest -> Weight -> Review -> Start. */
async function openStart() {
  await screen.findByRole('button', { name: /Centaur Village/ });
  await click(/Centaur Village/);
  await waitFor(() => expect(screen.getByRole('button', { name: /Next ▶/ })).toBeEnabled());
  await click(/Next ▶/);
  await waitFor(() => expect(screen.queryByText('Loading targets…')).toBeNull());
  for (let i = 0; i < 5; i++) await click(/Next ▶/);
  await screen.findByRole('group', { name: 'Run mode' });
}

beforeEach(() => {
  __setAreaStoreForTests(memoryKvStore());
  __setClassStoreForTests(memoryKvStore());
  __setUserDataStoreForTests(memoryKvStore());
  mockFetch();
});

describe('Auto assist on the Start step', () => {
  it('is offered next to the other modes, not chosen at first, with no explanation until it is', async () => {
    renderWizard();
    await openStart();

    const button = screen.getByRole('button', { name: 'Auto assist' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Auto-level' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/Follow your group leader/)).toBeNull();
  });

  it('choosing it shows the explanation and hands the engine a configuration in Auto assist mode with the route kept', async () => {
    const setConfig = jest.fn();
    renderWizard({ status: 'idle' }, setConfig);
    await openStart();

    await click('Auto assist');

    expect(screen.getByRole('button', { name: 'Auto assist' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Follow your group leader: nothing walks/)).toBeInTheDocument();
    expect(screen.getByText(/Turn on the game's autoassist/)).toBeInTheDocument();
    await waitFor(() => expect(setConfig.mock.calls.at(-1)?.[0]).toMatchObject({ mode: 'auto_assist' }));
    expect(setConfig.mock.calls.at(-1)?.[0].init.trainingPath).toBe('n'); // D-A: the route stays in the configuration

    await click('Sightsee');
    expect(screen.queryByText(/Follow your group leader/)).toBeNull();
  });

  it('Start stays available with it chosen, as long as an area is chosen (D-A)', async () => {
    renderWizard();
    await openStart();
    await click('Auto assist');
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });
});

describe('a run is active', () => {
  it('locks the run-as buttons and says Assisting while idle in a group', async () => {
    renderWizard({ status: 'running', step: 'assist:idle', round: 1 });
    await screen.findByRole('group', { name: 'Run mode' });

    for (const name of ['Auto-level', 'Dry run', 'Sightsee', 'Auto assist']) expect(screen.getByRole('button', { name })).toBeDisabled();
    expect(screen.getAllByText('Assisting — ready')).toHaveLength(2); // the header badge and the Start step's status row
  });
});
