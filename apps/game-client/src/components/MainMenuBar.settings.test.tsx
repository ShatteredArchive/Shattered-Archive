import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { getAccessibilitySettings } from '../features/accessibility/accessibility-settings-store';
import { MainMenuBar } from './MainMenuBar';

// Identity style mock, so the open and closed menus differ in the DOM (RTEST-01; see MainMenuBar.items.test.tsx).
// The Graphics, Audio and Accessibility modals are NOT mocked here: these tests drive the real windows through the menu.
jest.mock('../styles/MainMenuBar.module.scss', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : undefined) }),
}));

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

const gameMenuOpen = () => screen.getByText('Game').querySelector('.subMenu')!.classList.contains('subMenuOpen');
const settingsOpen = () =>
  screen.getByText('Settings').querySelector('.subMenuLevel2')!.classList.contains('subMenuOpen');

function renderBar() {
  render(<MainMenuBar {...props} />);
  fireEvent.click(screen.getByText('Game'));
}
function openSettings() {
  renderBar();
  fireEvent.click(screen.getByText('Settings'));
}

beforeEach(() => window.localStorage.clear());

describe('MainMenuBar — the Settings sub menu', () => {
  it('opens beside the Game menu without closing it, and a second click closes only the sub menu', () => {
    renderBar();
    expect(settingsOpen()).toBe(false);

    fireEvent.click(screen.getByText('Settings'));
    expect(settingsOpen()).toBe(true);
    expect(gameMenuOpen()).toBe(true);

    fireEvent.click(screen.getByText('Settings'));
    expect(settingsOpen()).toBe(false);
    expect(gameMenuOpen()).toBe(true);
  });
});

describe('MainMenuBar — the Settings items open the real windows', () => {
  it('Graphics… closes the menu and shows the Graphics window, which its close button hides again', () => {
    openSettings();
    expect(screen.queryByText('Graphics')).toBeNull();

    fireEvent.click(screen.getByText('Graphics…'));

    expect(gameMenuOpen()).toBe(false);
    expect(settingsOpen()).toBe(false);
    expect(screen.getByText('Graphics')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '✕' }));
    expect(screen.queryByText('Graphics')).toBeNull();
  });

  it('Audio… closes the menu and shows the Audio window, which its close button hides again', () => {
    openSettings();
    expect(screen.queryByText('Audio Settings')).toBeNull();

    fireEvent.click(screen.getByText('Audio…'));

    expect(gameMenuOpen()).toBe(false);
    expect(screen.getByText('Audio Settings')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '✕' }));
    expect(screen.queryByText('Audio Settings')).toBeNull();
  });

  it('Accessibility… closes the menu and shows the Accessibility dialog, which its close button hides again', () => {
    openSettings();
    expect(screen.queryByRole('dialog', { name: 'Accessibility Settings' })).toBeNull();

    fireEvent.click(screen.getByText('Accessibility…'));

    expect(gameMenuOpen()).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Accessibility Settings' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Accessibility Settings' })).toBeNull();
  });

  it('Session Logs… closes the menu and shows the Session Logs window, which its close button hides again', () => {
    openSettings();
    expect(screen.queryByRole('dialog', { name: 'Session Logs' })).toBeNull();

    fireEvent.click(screen.getByText('Session Logs…'));

    expect(gameMenuOpen()).toBe(false);
    expect(settingsOpen()).toBe(false);
    expect(screen.getByRole('dialog', { name: 'Session Logs' })).toBeInTheDocument();
    // no logger is started in this test, so the window says why it cannot list anything
    expect(screen.getByRole('radio', { name: /Always/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog', { name: 'Session Logs' })).toBeNull();
  });

  it('Escape closes the window that was opened from the menu', () => {
    openSettings();
    fireEvent.click(screen.getByText('Audio…'));
    expect(screen.getByText('Audio Settings')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByText('Audio Settings')).toBeNull();
  });

  it('opens each window again after it was closed, and only one of them at a time from the menu', () => {
    openSettings();
    fireEvent.click(screen.getByText('Graphics…'));
    fireEvent.click(screen.getByRole('button', { name: '✕' }));

    fireEvent.click(screen.getByText('Game'));
    fireEvent.click(screen.getByText('Settings'));
    fireEvent.click(screen.getByText('Audio…'));

    expect(screen.getByText('Audio Settings')).toBeInTheDocument();
    expect(screen.queryByText('Graphics')).toBeNull();
  });
});

describe('MainMenuBar — saving Accessibility tells the rest of the client (E6)', () => {
  const EVENT = 'shatteredarchive:accessibility-updated';

  // Observed with a plain window listener, outside the dispatcher's one-listener-per-key registry (EVENTBUS-01 / T3), and removed afterwards.
  function observe() {
    const seen: Array<Record<string, unknown>> = [];
    const listener = (ev: Event) => seen.push((ev as CustomEvent).detail);
    window.addEventListener(EVENT, listener);
    return { seen, stop: () => window.removeEventListener(EVENT, listener) };
  }

  it('emits one event per save, carrying the saved settings under `next`, and closes the dialog', () => {
    const observer = observe();
    try {
      openSettings();
      fireEvent.click(screen.getByText('Accessibility…'));
      fireEvent.click(screen.getByRole('button', { name: 'Command input' }));
      fireEvent.change(screen.getByLabelText(/Command split character/), { target: { value: '|' } });

      expect(observer.seen).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      expect(observer.seen).toHaveLength(1);
      // Pinned as built: the payload is `{ next }`, not the flat shape `docs/game-client.md` used to describe. The RuntimeSingleton listener
      // reads `commandSplitChar` from the top level (runtimeSingleton.ts), so it does not see this value: raised to the owner, not changed here.
      expect(Object.keys(observer.seen[0])).toEqual(['next']);
      expect((observer.seen[0].next as { commandSplitChar: string }).commandSplitChar).toBe('|');
      expect(getAccessibilitySettings().commandSplitChar).toBe('|');
      expect(screen.queryByRole('dialog', { name: 'Accessibility Settings' })).toBeNull();
    } finally {
      observer.stop();
    }
  });

  it('emits nothing when the dialog is closed without saving', () => {
    const observer = observe();
    try {
      openSettings();
      fireEvent.click(screen.getByText('Accessibility…'));
      fireEvent.click(screen.getByRole('button', { name: 'Command input' }));
      fireEvent.change(screen.getByLabelText(/Command split character/), { target: { value: '|' } });

      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      expect(observer.seen).toHaveLength(0);
      expect(getAccessibilitySettings().commandSplitChar).not.toBe('|');
    } finally {
      observer.stop();
    }
  });
});
