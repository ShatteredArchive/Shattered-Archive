// A map chunk that no longer exists on the server must not blank the client (seen in production after a deploy).
import '../testing/mainContainerHarness';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MainContainer } from './MainContainer';

// doMock, not mock: the harness registers its own map stub on import, and this one has to replace it.
jest.doMock('../components/WorldMapWindow', () => ({
  __esModule: true,
  default: () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  },
}));

describe('MainContainer — the map cannot be loaded', () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  it('says so, leaves the client on screen, and closes the notice', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    fireEvent.click(screen.getByText('Map…'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The map could not be opened');
    expect(screen.getByText('classic-shell')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('classic-shell')).toBeInTheDocument();
  });
});
