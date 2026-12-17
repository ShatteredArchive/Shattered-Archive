import type React from 'react';
import { act, renderHook } from '@testing-library/react';
import { useMainMenuBar } from './useMainMenuBar';

// MainMenuBar uses the menu and the three Settings modals from this hook. It never uses openGameSettingsSection, toggleGameSettingsSection or the
// Creature Lore trio (the Creature Lore window is opened from MainContainer's own state). They are kept and tested here (owner's decision in
// the work item 2026-11-07_mainmenubar-maincontainer-untested-handlers); the consumer search that goes with that decision is in its test-results.md.

const click = () => {
  const stopPropagation = jest.fn();
  return { event: { stopPropagation } as unknown as React.MouseEvent, stopPropagation };
};

describe('useMainMenuBar — Session Logs', () => {
  it('opens the window, stops the click and closes every menu; closing hides only that window', () => {
    const { result } = renderHook(() => useMainMenuBar());
    act(() => result.current.toggleRootMenu('Game'));
    act(() => result.current.toggleGameSettings(click().event));
    const open = click();

    act(() => result.current.openSessionLogs(open.event));

    expect(open.stopPropagation).toHaveBeenCalledTimes(1);
    expect(result.current.isSessionLogsOpen).toBe(true);
    expect(result.current.openRootMenu).toBeNull();
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.isAccessibilityModalOpen).toBe(false);

    act(() => result.current.closeSessionLogs());
    expect(result.current.isSessionLogsOpen).toBe(false);
  });

  it('opens from code with no click event', () => {
    const { result } = renderHook(() => useMainMenuBar());
    act(() => result.current.openSessionLogs());
    expect(result.current.isSessionLogsOpen).toBe(true);
  });
});

describe('useMainMenuBar — the menu', () => {
  it('starts with every menu and modal closed', () => {
    const { result } = renderHook(() => useMainMenuBar());
    expect(result.current.openRootMenu).toBeNull();
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();
    expect(result.current.isGraphicsModalOpen).toBe(false);
    expect(result.current.isAudioModalOpen).toBe(false);
    expect(result.current.isAccessibilityModalOpen).toBe(false);
    expect(result.current.isSessionLogsOpen).toBe(false);
    expect(result.current.isCreatureLoreModalOpen).toBe(false);
  });

  it('toggleRootMenu opens a root, closes it again on the same id and switches on another id', () => {
    const { result } = renderHook(() => useMainMenuBar());

    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.openRootMenu).toBe('File');
    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.openRootMenu).toBeNull();

    act(() => result.current.toggleRootMenu('File'));
    act(() => result.current.toggleRootMenu('Game'));
    expect(result.current.openRootMenu).toBe('Game');
  });

  it('toggleGameSettings flips the Settings sub menu, stops the click and clears the open section', () => {
    const { result } = renderHook(() => useMainMenuBar());
    const first = click();

    act(() => result.current.toggleGameSettingsSection(click().event, 'Controls'));
    expect(result.current.openGameSettingsSection).toBe('Controls');

    act(() => result.current.toggleGameSettings(first.event));
    expect(first.stopPropagation).toHaveBeenCalledTimes(1);
    expect(result.current.isGameSettingsOpen).toBe(true);
    expect(result.current.openGameSettingsSection).toBeNull();

    act(() => result.current.toggleGameSettings(click().event));
    expect(result.current.isGameSettingsOpen).toBe(false);
  });

  it('toggleGameSettingsSection opens a section, stops the click and closes the section on a second call', () => {
    const { result } = renderHook(() => useMainMenuBar());
    const first = click();

    act(() => result.current.toggleGameSettingsSection(first.event, 'Controls'));
    expect(first.stopPropagation).toHaveBeenCalledTimes(1);
    expect(result.current.openGameSettingsSection).toBe('Controls');

    act(() => result.current.toggleGameSettingsSection(click().event, 'Controls'));
    expect(result.current.openGameSettingsSection).toBeNull();
  });

  it('toggling a root menu, or closeAllMenus, also resets the Settings sub menu and its section', () => {
    const { result } = renderHook(() => useMainMenuBar());
    const openSettingsAndSection = () => {
      act(() => result.current.toggleRootMenu('Game'));
      act(() => result.current.toggleGameSettings(click().event));
      act(() => result.current.toggleGameSettingsSection(click().event, 'Controls'));
      expect(result.current.isGameSettingsOpen).toBe(true);
      expect(result.current.openGameSettingsSection).toBe('Controls');
    };

    openSettingsAndSection();
    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();

    openSettingsAndSection();
    act(() => result.current.closeAllMenus());
    expect(result.current.openRootMenu).toBeNull();
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();
  });
});

describe('useMainMenuBar — the modals', () => {
  type Hook = ReturnType<typeof useMainMenuBar>;
  const MODALS: Array<
    [
      name: string,
      open: (h: Hook) => (e?: React.MouseEvent) => void,
      close: (h: Hook) => () => void,
      flag: (h: Hook) => boolean,
    ]
  > = [
    ['Graphics', (h) => h.openGraphicsModal, (h) => h.closeGraphicsModal, (h) => h.isGraphicsModalOpen],
    ['Audio', (h) => h.openAudioModal, (h) => h.closeAudioModal, (h) => h.isAudioModalOpen],
    [
      'Accessibility',
      (h) => h.openAccessibilityModal,
      (h) => h.closeAccessibilityModal,
      (h) => h.isAccessibilityModalOpen,
    ],
    [
      'Theme Creator',
      (h) => h.openThemeCreator,
      (h) => h.closeThemeCreator,
      (h) => h.isThemeCreatorOpen,
    ],
    [
      'Creature Lore',
      (h) => h.openCreatureLoreModal,
      (h) => h.closeCreatureLoreModal,
      (h) => h.isCreatureLoreModalOpen,
    ],
  ];

  it.each(MODALS)(
    '%s: open closes every menu, stops the click and sets the flag; close clears it',
    (_name, open, close, flag) => {
      const { result } = renderHook(() => useMainMenuBar());
      act(() => result.current.toggleRootMenu('Game'));
      act(() => result.current.toggleGameSettings(click().event));
      const evt = click();

      act(() => open(result.current)(evt.event));

      expect(evt.stopPropagation).toHaveBeenCalledTimes(1);
      expect(flag(result.current)).toBe(true);
      expect(result.current.openRootMenu).toBeNull();
      expect(result.current.isGameSettingsOpen).toBe(false);

      act(() => close(result.current)());
      expect(flag(result.current)).toBe(false);
    },
  );

  it.each(MODALS)('%s: open works without an event argument', (_name, open, _close, flag) => {
    const { result } = renderHook(() => useMainMenuBar());
    expect(() => act(() => open(result.current)())).not.toThrow();
    expect(flag(result.current)).toBe(true);
  });

  it('keeps the four modal flags independent of each other', () => {
    const { result } = renderHook(() => useMainMenuBar());

    act(() => result.current.openGraphicsModal());
    act(() => result.current.openCreatureLoreModal());
    expect(result.current.isGraphicsModalOpen).toBe(true);
    expect(result.current.isCreatureLoreModalOpen).toBe(true);
    expect(result.current.isAudioModalOpen).toBe(false);

    act(() => result.current.closeGraphicsModal());
    expect(result.current.isGraphicsModalOpen).toBe(false);
    expect(result.current.isCreatureLoreModalOpen).toBe(true);
  });
});
