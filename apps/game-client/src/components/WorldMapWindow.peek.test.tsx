// Peek through the fog, Reset view, and the remembered browse view in the map window.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LoadedArea, WorldMapApi } from '../features/worldmap/api';
import type { Location, WorldMapSession } from '../features/worldmap/session';
import { SETTINGS_KEY, createSettingsStore, type SettingsStore } from '../features/worldmap/settings';
import { __resetForTests as resetRoomData, setRoomData } from '../features/room/roomDataStore';
import { movementTracker } from '../features/movement/movementTracker';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { createVisitStore, type VisitStore } from '../features/worldmap/fog/visits';
import WorldMapWindow from './WorldMapWindow';

jest.mock('../features/auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const room = (id: string, title: string, x: number) => ({ id, title, exits: {}, sources: [], coords: { x, y: 0, z: 0 } });
const town: LoadedArea = {
  id: 'town',
  name: 'Old Town',
  continentId: 'c1',
  versionId: 'v1',
  credits: [],
  map: {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'C',
        areas: [
          {
            id: 'town',
            name: 'Old Town',
            placement: null,
            subzones: [
              { id: 'm', name: 'Main', kind: 'consistent', rooms: [room('r1', 'Square', 0), room('r2', 'Mill', 2), room('r3', 'Vault', 4)] },
            ],
          },
        ],
      },
    ],
    links: [],
  } as unknown as LoadedArea['map'],
};
const located: Location = { status: 'located', area: town, roomIds: ['r1'], rooms: [{ id: 'r1', confidence: 1 }], z: 0, exact: true, sure: true };

const api = {
  checkFresh: jest.fn(async () => undefined),
  getIndex: jest.fn(async () => ({
    ok: true,
    value: {
      available: true,
      versionId: 'v1',
      credits: [],
      continents: [{ id: 'c1', name: 'Algoron', areas: 1, rooms: 3 }],
      areas: [{ id: 'town', name: 'Old Town', continentId: 'c1', rooms: 3, placement: { x: 0, y: 0, w: 2, h: 2 } }],
    },
  })),
  getArea: jest.fn(async () => ({ ok: true, value: town })),
  search: jest.fn(),
  getRoomArea: jest.fn(),
  getLook: jest.fn(async (id: string) => ({ ok: true, value: { roomId: id, title: 'Vault', source: 'map' } })),
} as unknown as WorldMapApi;

const scope = { world: 'dsl', account: 'local', character: 'Aldric-M' };
let store: SettingsStore;
let visits: VisitStore;
let unbind: () => void;
let setHere: jest.Mock;

beforeEach(async () => {
  unbind = movementTracker.bind();
  jest.clearAllMocks();
  resetRoomData();
  window.localStorage.clear();
  store = createSettingsStore(null);
  visits = createVisitStore(memoryKvStore());
  await visits.record(scope, 'r2');
  setHere = jest.fn(async () => ({ ok: true }));
  Element.prototype.setPointerCapture = jest.fn();
  Element.prototype.releasePointerCapture = jest.fn();
});
afterEach(() => unbind());

async function open(location: Location | null = located) {
  setRoomData({ room: 'Square', exits: [] });
  const session = { observe: jest.fn(async () => location), setHere, reset: jest.fn() } as unknown as WorldMapSession;
  const view = render(<WorldMapWindow isOpen onClose={jest.fn()} session={session} api={api} settings={store} visits={visits} />);
  if (location) await waitFor(() => expect(session.observe).toHaveBeenCalled());
  await act(async () => undefined);
  return view;
}
const click = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};
const picture = () => screen.getByTestId('world-map-picture');
const drawn = () => Array.from(picture().querySelectorAll('[data-room]'), (e) => e.getAttribute('data-room'));
const dimmed = () => Array.from(picture().querySelectorAll('[data-unvisited]'), (e) => e.getAttribute('data-room'));
const peekButton = () => screen.queryByRole('button', { name: 'Peek through the fog' });
const press = async (id: string) => {
  await act(async () => void fireEvent.click(picture().querySelector(`[data-room="${id}"]`) as Element));
};
const resetView = () => act(async () => void fireEvent.click(screen.getByTitle('Back to where you are')));

describe('the map window: peek through the fog', () => {
  it('is offered only while fog is on', async () => {
    await open();
    expect(peekButton()).not.toBeInTheDocument();
    act(() => store.set({ fog: 'user' }));
    expect(peekButton()).toHaveAttribute('aria-pressed', 'false');
  });

  it('draws the unvisited rooms dimmed with a note, and records nothing', async () => {
    store.set({ fog: 'user' });
    const record = jest.spyOn(visits, 'record');
    await open();
    expect(drawn()).toEqual(['r1', 'r2']);
    record.mockClear();
    await click('Peek through the fog');
    expect(drawn()).toEqual(['r1', 'r2', 'r3']);
    expect(dimmed()).toEqual(['r3']); // the player's room and the visited one are not
    expect(screen.getByRole('note')).toHaveTextContent('Peeking: not recorded');
    expect(record).not.toHaveBeenCalled();
    expect(visits.visited(scope, 'user').has('r3')).toBe(false);
    await click('Peek through the fog');
    expect(drawn()).toEqual(['r1', 'r2']);
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('keeps the rooms where they were on the screen when peeking moves the picture’s origin', async () => {
    store.set({ fog: 'user' });
    // the player is at the far right, so peeking adds rooms to the left of everything drawn
    await open({ ...located, roomIds: ['r3'], rooms: [{ id: 'r3', confidence: 1 }] } as Location);
    // looking around: the view no longer follows the player
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Map' }), { key: 'ArrowLeft' });
    const onScreen = () => {
      const stage = picture().parentElement as HTMLElement;
      const [, x, y, scale] = /translate\((.+)px, (.+)px\) scale\((.+)\)/.exec(stage.style.transform)!.map(Number);
      const points = (picture().querySelector('[data-room="r2"]') as Element).getAttribute('points')!.split(' ');
      const [px, py] = points[0].split(',').map(Number);
      return { screen: [x + px * scale, y + py * scale], point: px };
    };
    const before = onScreen();
    await click('Peek through the fog');
    const peeked = onScreen();
    expect(peeked.point).not.toBe(before.point); // the origin did move
    expect(peeked.screen[0]).toBeCloseTo(before.screen[0]);
    expect(peeked.screen[1]).toBeCloseTo(before.screen[1]);
    await click('Peek through the fog');
    expect(onScreen().screen[0]).toBeCloseTo(before.screen[0]);
  });

  it('lets a peeked room be read but not claimed as where the player is', async () => {
    store.set({ fog: 'user' });
    await open();
    await click('Peek through the fog');
    await press('r3');
    expect(screen.getByRole('button', { name: 'Description' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'I am here' })).not.toBeInTheDocument();
    await press('r2');
    expect(screen.getByRole('button', { name: 'I am here' })).toBeInTheDocument();
  });

  it('is turned off by Reset view, by changing the fog, and by closing the map', async () => {
    store.set({ fog: 'user' });
    const first = await open();
    await click('Peek through the fog');
    await resetView();
    expect(drawn()).toEqual(['r1', 'r2']);
    await click('Peek through the fog');
    await click('Map settings');
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Rooms this character has visited' })));
    expect(peekButton()).toHaveAttribute('aria-pressed', 'false');
    await click('Peek through the fog');
    first.unmount();
    await open();
    expect(peekButton()).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('the map window: Reset view and browsing', () => {
  it('says it when no position is known, and leaves the area being looked at on screen', async () => {
    await open(null);
    await click('Browse areas');
    await click('Old Town');
    await click('Browse areas');
    await resetView();
    expect(screen.getAllByRole('status').at(-1)).toHaveTextContent('Your position is not known yet.');
    expect(drawn()).toEqual(['r1', 'r2', 'r3']);
    expect(screen.queryByRole('group', { name: 'Areas' })).not.toBeInTheDocument();
  });

  it('remembers that the areas were last browsed as a picture', async () => {
    store = createSettingsStore(window.localStorage);
    await open();
    await click('Browse areas');
    await click('Map');
    expect(JSON.parse(window.localStorage.getItem(SETTINGS_KEY) as string).browse).toBe('map');
    await click('Close the area list');
    await click('Browse areas');
    expect(screen.getByTestId('continent-picture')).toBeInTheDocument();
  });
});
