// apps/game-client/src/components/hud/CompactLayoutShell.test.tsx
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { CompactLayoutShell } from './CompactLayoutShell';

let mockIdentity: { characterName: string; className?: string } = { characterName: 'Aria' };
jest.mock('../../hooks/useCharacterIdentity', () => ({
  useCharacterIdentity: () => mockIdentity,
}));
jest.mock('./CompactVitalsRow', () => ({ CompactVitalsRow: () => <div>vitals-row</div> }));
jest.mock('./CompactRoomRow', () => ({ CompactRoomRow: () => <div>room-row</div> }));
jest.mock('./CompactWidgetSlot', () => ({
  CompactWidgetSlot: ({ slotId }: { slotId: string }) => <div>widget-slot:{slotId}</div>,
}));
jest.mock('../ChatPane', () => ({ ChatPane: () => <div>chat-pane</div> }));
jest.mock('../AffectsBlock', () => ({ __esModule: true, default: () => <div>affects-block</div> }));
jest.mock('../CommandInput', () => ({
  __esModule: true,
  default: () => <div>command-input</div>,
}));

describe('CompactLayoutShell', () => {
  const baseProps = { isConnected: true, sendRaw: jest.fn(), terminalSlotRef: jest.fn() };

  it('renders a terminal slot, vitals row, room row, both widget slots, chat, and affects', () => {
    render(<CompactLayoutShell {...baseProps} />);

    expect(screen.getByText('vitals-row')).toBeInTheDocument();
    expect(screen.getByText('room-row')).toBeInTheDocument();
    expect(screen.getByText('widget-slot:hud.bottomStrip')).toBeInTheDocument();
    expect(screen.getByText('widget-slot:hud.rightColumn')).toBeInTheDocument();
    expect(screen.getByText('command-input')).toBeInTheDocument();
    expect(screen.getByText('chat-pane')).toBeInTheDocument();
    expect(screen.getByText('affects-block')).toBeInTheDocument();
  });

  it('shows the character name as the terminal panel title', () => {
    render(<CompactLayoutShell {...baseProps} />);
    expect(screen.getByText('Aria')).toBeInTheDocument();
  });

  it('shows the Slate & Amber footer label when no theme label is passed', () => {
    render(<CompactLayoutShell {...baseProps} />);
    expect(screen.getByText('Slate & Amber')).toBeInTheDocument();
  });

  it('shows the label of the theme in use, not Slate & Amber, when one is passed', () => {
    render(<CompactLayoutShell {...baseProps} themeLabel="Level 9" />);
    expect(screen.getByText('Level 9')).toBeInTheDocument();
    expect(screen.queryByText('Slate & Amber')).not.toBeInTheDocument();
  });

  describe('terminal panel title', () => {
    afterEach(() => {
      mockIdentity = { characterName: 'Aria' };
    });

    it('puts the class icon before the character name when the class has one', () => {
      mockIdentity = { characterName: 'Aria', className: 'Warrior' };
      render(<CompactLayoutShell {...baseProps} />);
      expect(screen.getByText('⚔️ Aria')).toBeInTheDocument();
    });

    it('shows the plain character name when neither class nor race has an icon', () => {
      mockIdentity = { characterName: 'Aria', className: 'Unlisted class' };
      render(<CompactLayoutShell {...baseProps} />);
      expect(screen.getByText('Aria')).toBeInTheDocument();
    });
  });
});
