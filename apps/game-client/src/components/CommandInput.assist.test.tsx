// The autopilot panel on the command bar for an Auto assist run: it says what the run is doing in plain words, and the sightsee-only controls stay away.
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { CommandInput } from './CommandInput';

jest.mock('../features/userScripts/runtimeSingleton', () => ({
  RuntimeSingleton: { Runtime: { executeAlias: () => {}, cancelDoAfterTimers: () => {} } },
}));

const open = (runState: object) => {
  render(<CommandInput sendRaw={() => {}} isConnected autoLevelMode="auto_assist" autoLevelRunState={runState as never} onOpenAutoLeveling={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Auto leveling controls' }));
};

it('says Assisting while it waits for the group, and Fighting once the fight rows run', () => {
  open({ status: 'running', round: 1, step: 'assist:idle' });
  expect(screen.getByText('Assisting — ready')).toBeInTheDocument();
  expect(screen.queryByText(/Next ▶|◀ Prev/)).toBeNull();
});

it('a fight in Auto assist reads like any fight', () => {
  open({ status: 'running', round: 1, step: 'fight.exec' });
  expect(screen.getByText('Fighting (round 1)')).toBeInTheDocument();
});
