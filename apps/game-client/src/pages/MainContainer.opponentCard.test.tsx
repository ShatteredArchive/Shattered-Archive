// Flagged build (the dev stack): every use of the menu item opens another opponent card window.
import '../testing/opponentCardFlagOn'; // first: sets the build flag before MainContainer is loaded
import '../testing/mainContainerHarness';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MainContainer } from './MainContainer';

jest.mock('../components/OpponentCardWindow', () => ({
  __esModule: true,
  default: ({ slot, onClose }: { slot: number; onClose: () => void }) => (
    <div role="dialog" aria-label={`card-${slot}`}>
      <button onClick={onClose}>close-{slot}</button>
    </div>
  ),
}));

describe('MainContainer — opponent card windows', () => {
  afterAll(() => {
    (globalThis as { __OPPONENT_CARD_LOCAL__?: boolean }).__OPPONENT_CARD_LOCAL__ = false;
  });
  const openCard = () => fireEvent.click(screen.getByText('Opponent card…'));
  const windows = () => screen.queryAllByRole('dialog', { name: /^card-/ }).map((element) => element.getAttribute('aria-label'));

  it('opens one more each time, closes only the one asked, and fills the freed place', async () => {
    render(<MainContainer />);
    expect(windows()).toEqual([]);
    openCard();
    await screen.findByRole('dialog', { name: 'card-0' });
    openCard();
    openCard();
    expect(windows()).toEqual(['card-0', 'card-1', 'card-2']);

    fireEvent.click(screen.getByText('close-1'));
    expect(windows()).toEqual(['card-0', 'card-2']);
    openCard();
    expect(windows()).toEqual(['card-0', 'card-2', 'card-1']);
  });
});
