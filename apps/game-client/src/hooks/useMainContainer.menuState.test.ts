import type React from 'react';
import { act, renderHook } from '@testing-library/react';

// useMainContainer.ts imports the Lua and audio runtimes at the top of the module; only the menu state hook is under test here.
jest.mock('../features/userScripts/luaRuntime', () => ({ initBrowserLuaRunner: jest.fn() }));
jest.mock('../features/audio/audio-runtime', () => ({ ensureAudioRuntimeAttached: jest.fn() }));

import { useMenuState } from './useMainContainer';

// useMenuState is exported but nothing in the repo uses it (MainMenuBar uses useMainMenuBar, which has the same shape). It is kept and tested on the
// owner's decision in the work item 2026-11-07_mainmenubar-maincontainer-untested-handlers; the consumer search is in that item's test-results.md.

const click = () => {
  const stopPropagation = jest.fn();
  return { event: { stopPropagation } as unknown as React.MouseEvent, stopPropagation };
};

describe('useMenuState', () => {
  it('starts with everything closed', () => {
    const { result } = renderHook(() => useMenuState());
    expect(result.current.openRootMenu).toBeNull();
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();
  });

  it('toggleRootMenu opens a root, closes it on the same id and switches on another', () => {
    const { result } = renderHook(() => useMenuState());

    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.openRootMenu).toBe('File');
    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.openRootMenu).toBeNull();

    act(() => result.current.toggleRootMenu('File'));
    act(() => result.current.toggleRootMenu('Game'));
    expect(result.current.openRootMenu).toBe('Game');
  });

  it('toggleGameSettings stops the click, flips the sub menu and clears the section', () => {
    const { result } = renderHook(() => useMenuState());
    act(() => result.current.toggleGameSettingsSection(click().event, 'Graphics'));
    expect(result.current.openGameSettingsSection).toBe('Graphics');

    const evt = click();
    act(() => result.current.toggleGameSettings(evt.event));
    expect(evt.stopPropagation).toHaveBeenCalledTimes(1);
    expect(result.current.isGameSettingsOpen).toBe(true);
    expect(result.current.openGameSettingsSection).toBeNull();

    act(() => result.current.toggleGameSettings(click().event));
    expect(result.current.isGameSettingsOpen).toBe(false);
  });

  it('toggleGameSettingsSection opens Graphics or Audio, switches between them and closes on a repeat', () => {
    const { result } = renderHook(() => useMenuState());
    const evt = click();

    act(() => result.current.toggleGameSettingsSection(evt.event, 'Graphics'));
    expect(evt.stopPropagation).toHaveBeenCalledTimes(1);
    expect(result.current.openGameSettingsSection).toBe('Graphics');

    act(() => result.current.toggleGameSettingsSection(click().event, 'Audio'));
    expect(result.current.openGameSettingsSection).toBe('Audio');

    act(() => result.current.toggleGameSettingsSection(click().event, 'Audio'));
    expect(result.current.openGameSettingsSection).toBeNull();
  });

  it('toggling a root and closeAllMenus both reset the sub menu and its section', () => {
    const { result } = renderHook(() => useMenuState());
    const arm = () => {
      act(() => result.current.toggleRootMenu('Game'));
      act(() => result.current.toggleGameSettings(click().event));
      act(() => result.current.toggleGameSettingsSection(click().event, 'Audio'));
      expect(result.current.isGameSettingsOpen).toBe(true);
      expect(result.current.openGameSettingsSection).toBe('Audio');
    };

    arm();
    act(() => result.current.toggleRootMenu('File'));
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();

    arm();
    act(() => result.current.closeAllMenus());
    expect(result.current.openRootMenu).toBeNull();
    expect(result.current.isGameSettingsOpen).toBe(false);
    expect(result.current.openGameSettingsSection).toBeNull();
  });
});
