import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StatsTab } from './StatsTab';
import * as stats from '../../features/plugins/core-plugins/questbot-stats-idb';

jest.mock('../../features/plugins/core-plugins/questbot-stats-idb');

const mocked = stats as jest.Mocked<typeof stats>;

const allTime = (patch: Partial<stats.AllTimeRecord> = {}): stats.AllTimeRecord => ({
  questCount: 0,
  totalQp: 0,
  totalGold: 0,
  totalQuestMs: 0,
  sessionCount: 0,
  firstQuestAt: 0,
  totalCycleMs: 0,
  cycleQp: 0,
  ...patch,
});
const area = (name: string, patch: Partial<stats.AreaRecord> = {}): stats.AreaRecord => ({
  name,
  questCount: 1,
  totalQp: 10,
  totalGold: 100,
  totalQuestMs: 60_000,
  lastSeenAt: 1,
  ...patch,
});

beforeEach(() => {
  jest.resetAllMocks();
  mocked.loadAllTime.mockResolvedValue(allTime());
  mocked.loadAllAreaStats.mockResolvedValue([]);
  mocked.resetStats.mockResolvedValue(undefined);
});

describe('the Stats tab', () => {
  it('says it is loading, then that no quests are saved yet', async () => {
    render(<StatsTab />);
    expect(screen.getByText('Loading…')).toBeTruthy();
    expect(await screen.findByText('No quests are saved yet.')).toBeTruthy();
    expect(screen.queryByLabelText('By area')).toBeNull();
  });

  it('shows the all time figures and the quest points an hour', async () => {
    mocked.loadAllTime.mockResolvedValue(
      allTime({
        questCount: 2500,
        totalQp: 7200,
        totalGold: 1_234_567,
        totalQuestMs: 7_200_000,
        sessionCount: 4,
        totalCycleMs: 14_400_000,
        cycleQp: 7200,
      }),
    );
    render(<StatsTab />);
    const box = await screen.findByLabelText('All time');
    expect(box.textContent).toContain('Quests2,500');
    expect(box.textContent).toContain('Gold earned1,234,567');
    expect(box.textContent).toContain('Time on quests2h 0m');
    expect(box.textContent).toContain('Quest points an hour1,800');
    expect(box.textContent).toContain('Sessions4');
  });

  it('shows no rate until run time has been saved (a record from before it was kept)', async () => {
    mocked.loadAllTime.mockResolvedValue(allTime({ questCount: 10, totalQp: 900, totalQuestMs: 600_000 }));
    render(<StatsTab />);
    const box = await screen.findByLabelText('All time');
    expect(box.textContent).toContain('Quest points an hour—');
  });

  it('lists at most twelve areas', async () => {
    mocked.loadAllTime.mockResolvedValue(allTime({ questCount: 20 }));
    mocked.loadAllAreaStats.mockResolvedValue(Array.from({ length: 14 }, (_, i) => area(`Area ${i + 1}`)));
    render(<StatsTab />);
    const list = await screen.findByLabelText('By area');
    expect(list.querySelectorAll('dt')).toHaveLength(12);
    expect(screen.getByText('Area 12')).toBeTruthy();
    expect(screen.queryByText('Area 13')).toBeNull();
  });

  it('says the records could not be read when loading fails', async () => {
    mocked.loadAllTime.mockRejectedValue(new Error('no storage'));
    render(<StatsTab />);
    expect(await screen.findByText('The saved statistics could not be read in this browser.')).toBeTruthy();
  });

  it('asks before clearing, and keeping them clears nothing', async () => {
    mocked.loadAllTime.mockResolvedValue(allTime({ questCount: 3 }));
    render(<StatsTab />);
    fireEvent.click(await screen.findByText('Reset statistics…'));
    expect(screen.getByText('Clear every saved figure?')).toBeTruthy();
    fireEvent.click(screen.getByText('Keep them'));
    expect(screen.getByText('Reset statistics…')).toBeTruthy();
    expect(mocked.resetStats).not.toHaveBeenCalled();
  });

  it('clears the records on confirmation and reads them again', async () => {
    mocked.loadAllTime.mockResolvedValueOnce(allTime({ questCount: 3 })).mockResolvedValue(allTime());
    render(<StatsTab />);
    fireEvent.click(await screen.findByText('Reset statistics…'));
    fireEvent.click(screen.getByText('Yes, clear them'));
    await waitFor(() => expect(screen.getByText('No quests are saved yet.')).toBeTruthy());
    expect(mocked.resetStats).toHaveBeenCalledTimes(1);
    expect(mocked.loadAllTime).toHaveBeenCalledTimes(2);
  });

  it('reports a failed clear and does not read again', async () => {
    mocked.loadAllTime.mockResolvedValue(allTime({ questCount: 3 }));
    mocked.resetStats.mockRejectedValue(new Error('blocked'));
    render(<StatsTab />);
    fireEvent.click(await screen.findByText('Reset statistics…'));
    fireEvent.click(screen.getByText('Yes, clear them'));
    expect(await screen.findByText('The saved statistics could not be read in this browser.')).toBeTruthy();
    expect(mocked.loadAllTime).toHaveBeenCalledTimes(1);
  });
});
