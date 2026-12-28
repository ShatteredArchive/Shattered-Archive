// The map window with the room search: opening an area from it, the rings, the status line, Escape and Reset view, and fog of war.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LoadedArea, SearchHit, WorldMapApi } from '../features/worldmap/api';
import type { Location, WorldMapSession } from '../features/worldmap/session';
import { createSettingsStore, type SettingsStore } from '../features/worldmap/settings';
import { __resetForTests as resetRoomData, setRoomData } from '../features/room/roomDataStore';
import { movementTracker } from '../features/movement/movementTracker';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { createVisitStore, type VisitStore } from '../features/worldmap/fog/visits';
import { SEARCH_WAIT_MS } from './MapRoomSearch';
import WorldMapWindow from './WorldMapWindow';

jest.mock('../features/auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const area = (id: string, name: string, specs: { id: string; title: string; x: number; z: number }[]): LoadedArea => ({
  id,
  name,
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
            id,
            name,
            placement: null,
            subzones: [
              {
                id: `${id}-main`,
                name: 'Main',
                kind: 'consistent',
                rooms: specs.map((r) => ({ id: r.id, title: r.title, exits: {}, sources: [], coords: { x: r.x, y: 0, z: r.z } })),
              },
            ],
          },
        ],
      },
    ],
    links: [],
  } as unknown as LoadedArea['map'],
});

const town = () => area('town', 'Old Town', [{ id: 'r1', title: 'Market Square', x: 0, z: 0 }]);
const wood = () =>
  area('wood', 'Dark Wood', [
    { id: 'w1', title: 'Wood Road', x: 0, z: 0 },
    { id: 'w2', title: 'Wood Road', x: 2, z: 1 },
    { id: 'w3', title: 'Wood Road', x: 4, z: 1 },
    { id: 'w4', title: 'Glade', x: 6, z: 1 },
  ]);
const HITS: SearchHit[] = ['w1', 'w2', 'w3'].map((roomId) => ({
  roomId,
  title: 'Wood Road',
  areaId: 'wood',
  areaName: 'Dark Wood',
  subzoneId: 'wood-main',
}));

const makeApi = () =>
  ({
    checkFresh: jest.fn(async () => undefined),
    getIndex: jest.fn(async () => ({
      ok: true,
      value: {
        available: true,
        versionId: 'v1',
        credits: [],
        continents: [{ id: 'c1', name: 'Algoron', areas: 2, rooms: 5 }],
        areas: [
          { id: 'town', name: 'Old Town', continentId: 'c1', rooms: 1 },
          { id: 'wood', name: 'Dark Wood', continentId: 'c1', rooms: 4 },
        ],
      },
    })),
    search: jest.fn(async (q: string) => ({ ok: true, value: { versionId: 'v1', q, total: 3, results: HITS, nextOffset: null } })),
    getArea: jest.fn(async (id: string) => ({ ok: true, value: id === 'wood' ? wood() : town() })),
    getRoomArea: jest.fn(),
    getLook: jest.fn(),
  }) as unknown as WorldMapApi;

const inTown: Location = {
  status: 'located',
  area: town(),
  roomIds: ['r1'],
  rooms: [{ id: 'r1', confidence: 1 }],
  z: 0,
  exact: true,
  sure: true,
};

let store: SettingsStore;
let unbind: () => void;
const onClose = jest.fn();

beforeEach(() => {
  unbind = movementTracker.bind();
  jest.clearAllMocks();
  resetRoomData();
  window.localStorage.clear();
  store = createSettingsStore(null);
  Element.prototype.setPointerCapture = jest.fn();
  Element.prototype.releasePointerCapture = jest.fn();
});
afterEach(() => {
  unbind();
  jest.useRealTimers();
});

async function open(visits?: VisitStore) {
  setRoomData({ room: 'Market Square', exits: [] });
  const session = { observe: jest.fn(async () => inTown), setHere: jest.fn(), reset: jest.fn() } as unknown as WorldMapSession;
  render(<WorldMapWindow isOpen onClose={onClose} session={session} api={makeApi()} settings={store} visits={visits} />);
  await waitFor(() => expect(session.observe).toHaveBeenCalled());
  await act(async () => undefined);
}

const click = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};
async function search(text: string) {
  await click('Find a room');
  jest.useFakeTimers();
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a room, area or continent' }), { target: { value: text } });
  await act(async () => void jest.advanceTimersByTime(SEARCH_WAIT_MS));
  jest.useRealTimers();
}
const picture = () => screen.getByTestId('world-map-picture');
const marked = () => Array.from(picture().querySelectorAll('[data-match]'), (e) => e.getAttribute('data-room'));
const statusLine = () => screen.getAllByRole('status').at(-1)?.textContent ?? '';
const panel = () => screen.queryByRole('group', { name: 'Rooms' });
const dialog = () => screen.getByRole('dialog', { name: 'Map' });
const looking = () => screen.queryByTitle('Back to where you are');

describe('the map window: room search', () => {
  it('opens the found area on the floor with the most matches, ringing them and saying how many are where', async () => {
    await open();
    await search('road');
    await click('Dark Wood (3)');
    expect(panel()).not.toBeInTheDocument();
    expect(looking()).toHaveTextContent('Looking at Dark Wood · Reset view');
    expect(screen.getByRole('button', { name: 'Up 1' })).toHaveAttribute('aria-pressed', 'true');
    expect(marked()).toEqual(['w2', 'w3']);
    expect(statusLine()).toContain('Marked: 2 on this floor for “road” · 1 on other floors');
    await click('Ground floor');
    expect(marked()).toEqual(['w1']);
  });

  it('goes to the one room chosen: its floor, selected, with the others still ringed', async () => {
    await open();
    await search('road');
    await click('Wood Road (1 of 3)');
    expect(screen.getByRole('button', { name: 'Ground floor' })).toHaveAttribute('aria-pressed', 'true');
    expect(picture().querySelector('[data-room="w1"]')).toHaveAttribute('data-selected', 'true');
    expect(statusLine()).toContain('Wood Road');
    expect(screen.getByRole('button', { name: 'Description' })).toBeInTheDocument();
  });

  it('clears the rings with Escape before the window closes', async () => {
    await open();
    await search('road');
    await click('Dark Wood (3)');
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(marked()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(statusLine()).toContain('Looking at Dark Wood');
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Reset view returns to the player, with no rings and no open panel', async () => {
    await open();
    await search('road');
    await click('Dark Wood (3)');
    await click('Find a room');
    expect(panel()).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getByTitle('Back to where you are')));
    expect(looking()).not.toBeInTheDocument();
    expect(screen.getAllByText('Old Town')[0]).toBeInTheDocument();
    expect(screen.queryByText('Dark Wood')).not.toBeInTheDocument();
    expect(panel()).not.toBeInTheDocument();
    expect(marked()).toEqual([]);
    expect(statusLine()).toContain('You are here');
  });

  it('is one panel at a time with the area list, and picking an area from that list drops the rings', async () => {
    await open();
    await search('road');
    await click('Dark Wood (3)');
    await click('Find a room');
    await click('Browse areas');
    expect(panel()).not.toBeInTheDocument();
    await click('Dark Wood');
    expect(marked()).toEqual([]);
  });

  it('closes the search panel with its button, leaving the map window open', async () => {
    await open();
    await click('Find a room');
    await click('Close the room search');
    expect(panel()).not.toBeInTheDocument();
    expect(dialog()).toBeInTheDocument();
  });

  it('with fog of war lists and ringed only rooms that were visited', async () => {
    const visits = createVisitStore(memoryKvStore());
    await visits.record({ world: 'dsl', account: 'local', character: 'Aldric-M' }, 'w3');
    store.set({ fog: 'user' });
    await open(visits);
    await search('road');
    expect(screen.getByRole('group', { name: 'Rooms' })).toHaveTextContent('1 room in 1 area. Only rooms you have visited are listed.');
    await click('Dark Wood (1)');
    expect(marked()).toEqual(['w3']);
    expect(Array.from(picture().querySelectorAll('[data-room]'), (e) => e.getAttribute('data-room'))).toEqual(['w3']);
  });
});
