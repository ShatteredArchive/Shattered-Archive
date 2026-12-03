import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import AutoLevelingWizard from './AutoLevelingWizard';
import { createDefaultAutoLevelConfig } from '../features/autoleveling/autoleveling-defaults';
import { __setAreaStoreForTests } from '../features/autoleveling/autoleveling-content';
import { __setClassStoreForTests } from '../features/autoleveling/autoleveling-classes';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { __setUserDataStoreForTests } from '../features/autoleveling/autoleveling-user-data';
import type { AutoLevelXpProgress } from '../features/autoleveling/autoleveling-types';

// The monitor row on the Start step while a run is active: last kill's XP, kills to level, and the kill-time readout
// (average time per kill, projected time to level) through the real wizard on in-memory storage.

const noop = () => undefined;

const progress = (over: Partial<AutoLevelXpProgress> = {}): AutoLevelXpProgress => ({
  gainedXp: 1000,
  tnl: 7000,
  killsLeft: 7,
  estKillXp: 1000,
  sessionKills: 4,
  avgKillMs: 15_000,
  etaMs: 105_000,
  ts: 0,
  ...over,
});

function renderRunning(xpProgress: AutoLevelXpProgress | null) {
  return render(
    <AutoLevelingWizard
      isOpen
      onClose={noop}
      connectionId="conn"
      isConnected
      config={createDefaultAutoLevelConfig()}
      setConfig={noop as never}
      runState={{ status: 'running', step: 'fight', round: 1 } as any}
      xpProgress={xpProgress}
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

beforeEach(() => {
  __setAreaStoreForTests(memoryKvStore());
  __setClassStoreForTests(memoryKvStore());
  __setUserDataStoreForTests(memoryKvStore());
  (global as any).fetch = jest.fn(async () => ({ ok: true, json: async () => ({ classes: [], areas: [] }) }));
});

describe('XP-progress monitor row', () => {
  it('shows xp, kills to level, tnl, per-kill time and projected time to level', async () => {
    renderRunning(progress());
    expect(
      await screen.findByText('+1,000 xp · ~7 kills to level · 7,000 tnl · avg 1,000 xp/kill over 4 · 15s/kill · ~1.8 min to level'),
    ).toBeInTheDocument();
  });

  it('switches the projection to hours when leveling is far off', async () => {
    renderRunning(progress({ killsLeft: 400, tnl: 400_000, avgKillMs: 45_000, etaMs: 18_000_000 }));
    expect(await screen.findByText(/45s\/kill · ~5\.0 h to level$/)).toBeInTheDocument();
  });

  it('says "1 kill" in the singular when one kill is left', async () => {
    renderRunning(progress({ killsLeft: 1, tnl: 600, avgKillMs: 30_000, etaMs: 30_000 }));
    expect(await screen.findByText(/^\+1,000 xp · ~1 kill to level · 600 tnl/)).toBeInTheDocument();
  });

  it('leaves the time parts out until a kill interval has been measured', async () => {
    renderRunning(progress({ sessionKills: 1, avgKillMs: null, etaMs: null }));
    const row = await screen.findByText('+1,000 xp · ~7 kills to level · 7,000 tnl · avg 1,000 xp/kill over 1');
    expect(row.textContent).not.toMatch(/\/kill ·|to level$/);
  });

  it('shows the per-kill time but no projection when kills-to-level is unknown', async () => {
    renderRunning(progress({ killsLeft: null, etaMs: null }));
    const row = await screen.findByText(/15s\/kill$/);
    expect(row.textContent).not.toMatch(/kills? to level/);
  });
});
