import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { RunTab } from './RunTab';
import { IDLE_STATUS, type QuestStatus } from '../../features/questing/questStatus';

const NOW = 10_000_000;
const status = (patch: Partial<QuestStatus>): QuestStatus => ({ ...IDLE_STATUS, ...patch });

const valueOf = (group: HTMLElement, label: string): string => {
  const term = within(group).getByText(label, { selector: 'dt' });
  return term.nextElementSibling?.textContent ?? '';
};

describe('the Run tab', () => {
  it('shows a stopped bot with no quest and no session', () => {
    render(<RunTab status={status({})} now={NOW} />);
    const now = screen.getByLabelText('Quest status');
    expect(valueOf(now, 'State')).toBe('Stopped');
    expect(valueOf(now, 'Quest')).toBe('none');
    expect(valueOf(now, 'Attempt')).toBe('—');
    expect(valueOf(now, 'Next quest')).toBe('unknown');
    const session = screen.getByLabelText('Session');
    expect(valueOf(session, 'Running for')).toBe('—');
    expect(valueOf(session, 'Quest points an hour')).toBe('—');
    expect(valueOf(session, 'Gold on hand')).toBe('0 (not read yet)');
  });

  it('shows the quest in hand with its area and room, and the attempt', () => {
    render(
      <RunTab
        status={status({
          running: true,
          state: 'walking',
          item: 'a golden flatware',
          area: 'Jovar',
          room: 'Kitchen',
          attempt: 2,
        })}
        now={NOW}
      />,
    );
    const box = screen.getByLabelText('Quest status');
    expect(valueOf(box, 'State')).toBe('Running: walking');
    expect(valueOf(box, 'Quest')).toBe('a golden flatware in Jovar, Kitchen');
    expect(valueOf(box, 'Attempt')).toBe('2');
  });

  it('names only the item when the area is not known yet', () => {
    render(<RunTab status={status({ running: true, item: 'a lamp' })} now={NOW} />);
    expect(valueOf(screen.getByLabelText('Quest status'), 'Quest')).toBe('a lamp');
  });

  it('counts down to the next quest and says it is waiting on the cooldown', () => {
    render(<RunTab status={status({ running: true, nextQuestAt: NOW + 125_000 })} now={NOW} />);
    expect(valueOf(screen.getByLabelText('Quest status'), 'Next quest')).toBe('2 min 5 s (waiting on the cooldown)');
  });

  it('says now, without the waiting note, once the time has passed', () => {
    render(<RunTab status={status({ running: true, nextQuestAt: NOW - 1000 })} now={NOW} />);
    expect(valueOf(screen.getByLabelText('Quest status'), 'Next quest')).toBe('now');
  });

  it('does not say waiting when the bot is stopped', () => {
    render(<RunTab status={status({ running: false, nextQuestAt: NOW + 30_000 })} now={NOW} />);
    expect(valueOf(screen.getByLabelText('Quest status'), 'Next quest')).toBe('30 s');
  });

  it('shows the session counters and how fresh the gold and quest points are', () => {
    render(
      <RunTab
        status={status({
          running: true,
          sessionQuests: 12,
          sessionQp: 1500,
          sessionGold: 34567,
          sessionStartedAt: NOW - 3_700_000,
          sessionQpPerHour: 1459,
          gold: 2000,
          goldAt: NOW - 40_000,
          qp: 90,
          qpAt: NOW - 1000,
        })}
        now={NOW}
      />,
    );
    const session = screen.getByLabelText('Session');
    expect(valueOf(session, 'Quests')).toBe('12');
    expect(valueOf(session, 'Quest points')).toBe('1,500');
    expect(valueOf(session, 'Gold earned')).toBe('34,567');
    expect(valueOf(session, 'Running for')).toBe('1h 1m');
    expect(valueOf(session, 'Quest points an hour')).toBe('1,459');
    expect(valueOf(session, 'Gold on hand')).toBe('2,000 (as of 40 s ago)');
    expect(valueOf(session, 'Quest points on hand')).toBe('90 (just now)');
  });
});
