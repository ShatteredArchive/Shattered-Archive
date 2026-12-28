import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { MainMenuBar } from './MainMenuBar';

jest.mock('./GraphicsSettingsModal', () => ({ __esModule: true, default: () => null }));
jest.mock('./AudioSettingsModal', () => ({ __esModule: true, default: () => null }));
jest.mock('./AccessibilitySettingsModal', () => ({ __esModule: true, default: () => null }));

const noop = () => undefined;
const props = {
  onOpenCustomStyles: noop,
  onOpenScriptSandbox: noop,
  onOpenConnect: noop,
  onOpenAccount: noop,
  onOpenPlugins: noop,
  onOpenLibrary: noop,
  onOpenEquipment: noop,
  onOpenAutoLeveling: noop,
  onOpenIdentifyObject: noop,
  onOpenCreatureLore: noop,
  onOpenScriptingHelp: noop,
};

const flag = (value: boolean) => ((globalThis as { __OPPONENT_CARD_LOCAL__?: boolean }).__OPPONENT_CARD_LOCAL__ = value);
afterEach(() => flag(false));

describe('MainMenuBar: the opponent card item (local-only)', () => {
  it('is absent when the build flag is false, even if a handler is passed', () => {
    flag(false);
    render(<MainMenuBar {...props} onOpenOpponentCard={jest.fn()} />);
    expect(screen.queryByText('Opponent card…')).toBeNull();
  });

  it('is absent when the flag is true but no handler is passed', () => {
    flag(true);
    render(<MainMenuBar {...props} />);
    expect(screen.queryByText('Opponent card…')).toBeNull();
  });

  it('is present when the flag is true and a handler is passed, and opens the card', () => {
    flag(true);
    const onOpenOpponentCard = jest.fn();
    render(<MainMenuBar {...props} onOpenOpponentCard={onOpenOpponentCard} />);
    fireEvent.click(screen.getByText('Opponent card…'));
    expect(onOpenOpponentCard).toHaveBeenCalledTimes(1);
  });

});
