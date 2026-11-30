// A lazy part that fails to load shows a notice and leaves the rest of the page up.
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { LazyLoadBoundary } from './LazyLoadBoundary';

const GONE = 'Failed to fetch dynamically imported module';

function renderFailing(onDismiss?: () => void) {
  const Gone = React.lazy(() => Promise.reject(new TypeError(GONE)));
  return render(
    <div>
      <span>rest of the client</span>
      <LazyLoadBoundary what="The map" onDismiss={onDismiss}>
        <React.Suspense fallback={null}>
          <Gone />
        </React.Suspense>
      </LazyLoadBoundary>
    </div>,
  );
}

describe('LazyLoadBoundary', () => {
  let errorSpy: jest.SpyInstance;
  beforeEach(() => {
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  it('renders its children when nothing fails', () => {
    render(
      <LazyLoadBoundary what="The map">
        <span>the map itself</span>
      </LazyLoadBoundary>,
    );
    expect(screen.getByText('the map itself')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a notice naming the part, keeps the rest of the page, and logs the error', async () => {
    renderFailing();
    expect(await screen.findByRole('alert')).toHaveTextContent('The map could not be opened');
    expect(screen.getByText('rest of the client')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith('[LazyLoad] The map failed to open', expect.objectContaining({ message: GONE }));
  });

  it('offers Close only when it was given a way to dismiss, and calls it', async () => {
    const onDismiss = jest.fn();
    renderFailing(onDismiss);
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('reloads the page only when the player asks', async () => {
    // jsdom's location.reload cannot be replaced; it reports each navigation it was asked for instead.
    const navigations = () =>
      errorSpy.mock.calls.filter((c) => String(c[0]).includes('Not implemented: navigation')).length;
    renderFailing();
    const button = await screen.findByRole('button', { name: 'Reload page' });
    expect(navigations()).toBe(0);
    fireEvent.click(button);
    expect(navigations()).toBe(1);
  });
});
