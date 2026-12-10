import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { WorldMapSession } from '../features/worldmap/session';
import MapForgetSection from './MapForgetSection';

jest.mock('../features/worldmap/useWorldMap', () => ({ sharedWorldMapSession: jest.fn() }));
const shared = jest.requireMock('../features/worldmap/useWorldMap') as { sharedWorldMapSession: jest.Mock };

const sessionOf = (forget: () => Promise<void>): WorldMapSession => ({ forget }) as unknown as WorldMapSession;

describe('MapForgetSection', () => {
  it('asks first, names what it clears and what it keeps, and does nothing on Keep them', () => {
    const forget = jest.fn(async () => undefined);
    render(<MapForgetSection session={sessionOf(forget)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Forget what the map learned…' }));
    expect(screen.getByText(/links and the exit lists and descriptions this world learned/)).toBeInTheDocument();
    expect(screen.getByText(/visited rooms and the rooms you added stay/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep them' }));
    expect(forget).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Forget what the map learned…' })).toBeInTheDocument();
  });

  it('forgets once after Yes, holds the buttons while it runs, and says so', async () => {
    let release: () => void = () => undefined;
    const forget = jest.fn(() => new Promise<void>((resolve) => (release = resolve)));
    render(<MapForgetSection session={sessionOf(forget)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Forget what the map learned…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, forget them' }));
    expect(forget).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Forget what the map learned…' })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByTestId('map-forget-result')).toHaveTextContent('Forgotten.'));
    expect(screen.getByRole('button', { name: 'Forget what the map learned…' })).toBeEnabled();
  });

  it('says when it could not, and asking again clears the old message', async () => {
    render(<MapForgetSection session={sessionOf(async () => Promise.reject(new Error('no')))} />);
    fireEvent.click(screen.getByRole('button', { name: 'Forget what the map learned…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, forget them' }));
    await waitFor(() => expect(screen.getByTestId('map-forget-result')).toHaveTextContent('Could not forget'));
    fireEvent.click(screen.getByRole('button', { name: 'Forget what the map learned…' }));
    expect(screen.queryByTestId('map-forget-result')).toBeNull();
  });

  it('uses the shared session of the shown world when none is given', async () => {
    const forget = jest.fn(async () => undefined);
    shared.sharedWorldMapSession.mockReturnValue(sessionOf(forget));
    render(<MapForgetSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Forget what the map learned…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, forget them' }));
    await waitFor(() => expect(forget).toHaveBeenCalledTimes(1));
  });
});
