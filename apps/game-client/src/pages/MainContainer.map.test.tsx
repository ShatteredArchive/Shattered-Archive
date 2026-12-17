// MainContainer wires the Map menu item to a lazily rendered window (a production feature: no build flag), and follows the player on the map
// from the start, window or not.
import '../testing/mainContainerHarness';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DispatchEvent } from '../features/event-emitter/event-dispatcher';
import { __resetWorldMapSessionForTests, sharedWorldMapSession } from '../features/worldmap/useWorldMap';
import { sharedRouteWindow } from '../features/worldmap/route/routeWindow';
import { MainContainer } from './MainContainer';

describe('MainContainer — following the player with the map closed', () => {
  afterEach(() => __resetWorldMapSessionForTests());

  const enter = (room: string) =>
    act(() => void DispatchEvent('game:room-data', { room, sector: 'inside', exits: ['north'] }));

  it('gives each room to the map session once, with the move that led there, and stops when the client is left', async () => {
    __resetWorldMapSessionForTests();
    const observe = jest.spyOn(sharedWorldMapSession(), 'observe').mockResolvedValue({ status: 'unmapped' });
    const view = render(<MainContainer />);
    await screen.findByText('classic-shell');

    enter('Old Well');
    await act(async () => undefined);
    act(() => void DispatchEvent('shatteredarchive:command-sent', { text: 'n' }));
    enter('Mill Road');
    await act(async () => undefined);

    expect(screen.queryByRole('dialog', { name: 'map-window-stub' })).toBeNull();
    expect(observe.mock.calls.map(([seen]) => [seen.title, seen.move])).toEqual([
      ['Old Well', null],
      ['Mill Road', 'N'],
    ]);

    view.unmount();
    enter('After leaving');
    expect(observe).toHaveBeenCalledTimes(2);
  });
});

describe('MainContainer — the world map window', () => {
  it('keeps the window closed, and not even mounted, until the menu item is used', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    expect(screen.getByText('Map…')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'map-window-stub' })).toBeNull();
  });

  it('opens the window from the menu item, closes it from the window, and opens it again', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    fireEvent.click(screen.getByText('Map…'));
    expect(await screen.findByRole('dialog', { name: 'map-window-stub' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('close-map-stub'));
    expect(screen.queryByRole('dialog', { name: 'map-window-stub' })).toBeNull();
    fireEvent.click(screen.getByText('Map…'));
    expect(await screen.findByRole('dialog', { name: 'map-window-stub' })).toBeInTheDocument();
  });
});

describe('MainContainer — the route window', () => {
  afterEach(() => act(() => sharedRouteWindow().close()));

  it('keeps the window closed, and not mounted, until the menu item or the map button opens it', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    expect(screen.getByText('Route…')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'route-window-stub' })).toBeNull();
  });

  it('opens from the menu item, closes itself, and opens again', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    fireEvent.click(screen.getByText('Route…'));
    expect(await screen.findByRole('dialog', { name: 'route-window-stub' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('close-route-stub'));
    expect(screen.queryByRole('dialog', { name: 'route-window-stub' })).toBeNull();
    fireEvent.click(screen.getByText('Route…'));
    expect(await screen.findByRole('dialog', { name: 'route-window-stub' })).toBeInTheDocument();
  });

  it('stays open when the map window is closed, and opens from the shared store without the menu', async () => {
    render(<MainContainer />);
    await screen.findByText('classic-shell');
    fireEvent.click(screen.getByText('Map…'));
    await screen.findByRole('dialog', { name: 'map-window-stub' });
    act(() => sharedRouteWindow().open());
    expect(await screen.findByRole('dialog', { name: 'route-window-stub' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('close-map-stub'));
    expect(screen.queryByRole('dialog', { name: 'map-window-stub' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'route-window-stub' })).toBeInTheDocument();
  });
});
