import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MainMenuBar } from './MainMenuBar';

// the menu's stylesheet under an identity mock, so a class that is set can be read (RTEST-01)
jest.mock('../styles/MainMenuBar.module.scss', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : undefined) }),
}));
jest.mock('./GraphicsSettingsModal', () => ({
  __esModule: true,
  default: () => null,
  GraphicsSettingsModal: () => null,
}));
jest.mock('./AudioSettingsModal', () => ({ __esModule: true, default: () => null, AudioSettingsModal: () => null }));
jest.mock('./AccessibilitySettingsModal', () => ({
  __esModule: true,
  default: () => null,
  AccessibilitySettingsModal: () => null,
}));

const base = {
  onOpenCustomStyles: jest.fn(),
  onOpenScriptSandbox: jest.fn(),
  onOpenConnect: jest.fn(),
  onOpenAccount: jest.fn(),
  onOpenPlugins: jest.fn(),
  onOpenLibrary: jest.fn(),
  onOpenEquipment: jest.fn(),
  onOpenAutoLeveling: jest.fn(),
  onOpenIdentifyObject: jest.fn(),
  onOpenCreatureLore: jest.fn(),
  onOpenScriptingHelp: jest.fn(),
};

const gameMenu = () => screen.getByText('Game');
const itemsOf = (root: HTMLElement): string[] =>
  Array.from(root.querySelectorAll('.subMenuItem')).map((el) => el.textContent ?? '');

describe('MainMenuBar: the Quest item', () => {
  it('sits right after Autopilot and calls onOpenQuest once, closing the menu', () => {
    const onOpenQuest = jest.fn();
    render(<MainMenuBar {...base} onOpenQuest={onOpenQuest} />);
    fireEvent.click(gameMenu());
    const items = itemsOf(gameMenu());
    expect(items.indexOf('Quest…')).toBe(items.indexOf('Autopilot…') + 1);

    fireEvent.click(within(gameMenu()).getByText('Quest…'));
    expect(onOpenQuest).toHaveBeenCalledTimes(1);
    expect(base.onOpenAutoLeveling).not.toHaveBeenCalled();
    const sub = Array.from(gameMenu().children).find((c) => c.classList.contains('subMenu'));
    expect(sub).not.toHaveClass('subMenuOpen');
  });

  it('has no Quest item when the page gives no opener', () => {
    render(<MainMenuBar {...base} />);
    expect(screen.queryByText('Quest…')).toBeNull();
  });
});
