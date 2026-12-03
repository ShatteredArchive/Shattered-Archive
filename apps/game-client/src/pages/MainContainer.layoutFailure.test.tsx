// A screen layout chunk that no longer exists on the server must not blank the client.
import '../testing/mainContainerHarness';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MainContainer } from './MainContainer';
import { setHudThemeId } from '../features/hudLayout/hudThemeStore';

// doMock, not mock: the harness registers its own shell stub on import, and this one has to replace it.
jest.doMock('../components/hud/DefaultThemeShell', () => ({
  __esModule: true,
  default: () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  },
}));

describe('MainContainer — the screen layout cannot be loaded', () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
    window.localStorage.clear();
  });

  it('keeps the menu, offers no Close, and recovers when another layout is chosen', async () => {
    render(<MainContainer />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The screen layout could not be opened');
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByText('Map…'));
    expect(await screen.findByRole('dialog', { name: 'map-window-stub' })).toBeInTheDocument();

    act(() => setHudThemeId('slate-amber'));
    expect(await screen.findByText(/^compact-shell/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
