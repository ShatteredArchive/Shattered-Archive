// The map window with a route: the line and the rings drawn over the picture, the button that opens the route window, and every way of choosing a destination
// (a selected room is only offered to the route window; Go on a search match or an area row sets the destination at once).
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RouteStep } from '@shatteredarchive/shattered-maps-core';
import type { LoadedArea, SearchHit, WorldMapApi } from '../features/worldmap/api';
import type { Location, WorldMapSession } from '../features/worldmap/session';
import { createSettingsStore, type SettingsStore } from '../features/worldmap/settings';
import { __resetForTests as resetRoomData, setRoomData } from '../features/room/roomDataStore';
import { movementTracker } from '../features/movement/movementTracker';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { createVisitStore } from '../features/worldmap/fog/visits';
import { DEFAULT_ROUTE_SETTINGS } from '../features/worldmap/route/routeSettings';
import type { RouteState, RouteSummary } from '../features/worldmap/route/routeService';
import type { WorldMapRoute } from '../features/worldmap/useWorldMap';
import { createCandidateStore, type CandidateStore } from '../features/worldmap/route/candidate';
import { createRouteWindowStore, type RouteWindowStore } from '../features/worldmap/route/routeWindow';
import type { Destination } from '../features/worldmap/route/destination';
import { SEARCH_WAIT_MS } from './MapRoomSearch';
import WorldMapWindow from './WorldMapWindow';

jest.mock('../features/auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

type Spec = { id: string; title: string; x: number; z: number };
const area = (id: string, name: string, specs: Spec[], part = 'Main'): LoadedArea => ({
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
                name: part,
                kind: 'consistent',
                rooms: specs.map((r) => ({
                  id: r.id,
                  title: r.title,
                  exits: {},
                  sources: [],
                  coords: { x: r.x, y: 0, z: r.z },
                })),
              },
            ],
          },
        ],
      },
    ],
    links: [],
  } as unknown as LoadedArea['map'],
});

const town = () =>
  area('town', 'Old Town', [
    { id: 'r1', title: 'Market Square', x: 0, z: 0 },
    { id: 'r2', title: 'Back Alley', x: 2, z: 0 },
    { id: 'r3', title: 'The Old Inn', x: 4, z: 0 },
    { id: 'r4', title: 'Attic', x: 4, z: 1 },
  ]);
const wood = () =>
  area(
    'wood',
    'Dark Wood',
    [
      { id: 'w1', title: 'Wood Road', x: 0, z: 0 },
      { id: 'w2', title: 'Glade', x: 2, z: 0 },
    ],
    'Deep Grove',
  );
const hall = () => area('hall', 'Empty Hall', []);
// an area whose east exit leaves it, into a room the site lists past the edge with a chain of its own
const edge = (): LoadedArea => {
  const base = area('edge', 'Edge Town', [
    { id: 'e1', title: 'West Gate', x: 0, z: 0 },
    { id: 'e2', title: 'East Gate', x: 2, z: 0 },
  ]);
  return {
    ...base,
    map: {
      ...base.map,
      links: [{ id: 'l1', from: 'e2', dir: 'E', to: 'p1', state: 'candidate', offPage: true }],
    } as unknown as LoadedArea['map'],
    beyond: [
      {
        id: 'p1',
        title: 'Gate Road',
        areaName: 'Next Zone',
        next: [{ dir: 'E' as const, title: 'Site Chain' }],
      },
    ],
  };
};
const HITS: SearchHit[] = ['w1', 'w2'].map((roomId) => ({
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
        continents: [{ id: 'c1', name: 'Algoron', areas: 3, rooms: 6 }],
        areas: [
          { id: 'town', name: 'Old Town', continentId: 'c1', rooms: 4 },
          { id: 'wood', name: 'Dark Wood', continentId: 'c1', rooms: 2, subzones: [{ id: 'wood-main', name: 'Deep Grove', rooms: 2 }] },
          { id: 'hall', name: 'Empty Hall', continentId: 'c1', rooms: 0 },
        ],
      },
    })),
    search: jest.fn(async (q: string) => ({
      ok: true,
      value: { versionId: 'v1', q, total: 2, results: HITS, nextOffset: null },
    })),
    getArea: jest.fn(async (id: string) => ({
      ok: true,
      value: id === 'wood' ? wood() : id === 'hall' ? hall() : town(),
    })),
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

const NO_SKIPS = { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };
const destination = { roomIds: ['r3'], areaId: 'town', label: 'The Old Inn', source: 'map' as const };
const east = (from: string, to: string): RouteStep => ({
  from,
  to,
  dir: 'E',
  command: 'e',
  door: null,
  floorChange: null,
  shortcut: null,
});
const summary = (rooms: string[]): RouteSummary => ({
  start: rooms[0],
  goal: rooms[rooms.length - 1],
  rooms,
  titles: { r1: 'Market Square', r2: 'Back Alley' },
  areaNames: { town: 'Old Town' },
  steps: rooms.slice(1).map((to, i) => east(rooms[i], to)),
  cost: rooms.length - 1,
  expanded: 4,
  areaIds: ['town'],
  skips: NO_SKIPS,
});
const onRoute = (rooms: string[], at = 0): RouteState => ({
  phase: 'route',
  destination,
  route: summary(rooms),
  at,
  ignored: [],
});

const fakeRoute = (state: RouteState): WorldMapRoute => ({
  state,
  settings: { ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: [] },
  setDestination: jest.fn(() => true),
  clearDestination: jest.fn(),
  setSettings: jest.fn(),
  resetSettings: jest.fn(),
});

let store: SettingsStore;
let candidates: CandidateStore;
let routeWin: RouteWindowStore;
let unbind: () => void;
const onClose = jest.fn();

beforeEach(() => {
  unbind = movementTracker.bind();
  jest.clearAllMocks();
  resetRoomData();
  window.localStorage.clear();
  store = createSettingsStore(null);
  candidates = createCandidateStore();
  routeWin = createRouteWindowStore();
  Element.prototype.setPointerCapture = jest.fn();
  Element.prototype.releasePointerCapture = jest.fn();
});
afterEach(() => {
  unbind();
  jest.useRealTimers();
});

const visits = createVisitStore(memoryKvStore());
async function open(route: WorldMapRoute = fakeRoute({ phase: 'idle' }), where: Location = inTown) {
  setRoomData({ room: 'Market Square', exits: [] });
  const session = {
    observe: jest.fn(async () => where),
    setHere: jest.fn(),
    reset: jest.fn(),
  } as unknown as WorldMapSession;
  const props = {
    isOpen: true,
    onClose,
    session,
    api: makeApi(),
    settings: store,
    visits,
    candidate: candidates,
    routeWindow: routeWin,
  };
  const view = render(<WorldMapWindow {...props} route={route} />);
  await waitFor(() => expect(session.observe).toHaveBeenCalled());
  await act(async () => undefined);
  const show = (next: WorldMapRoute) => view.rerender(<WorldMapWindow {...props} route={next} />);
  return { ...view, show, route };
}
const click = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};
const picture = () => screen.getByTestId('world-map-picture');
const tiles = (attr: string) =>
  Array.from(picture().querySelectorAll(`[data-room][${attr}]`), (e) => e.getAttribute('data-room'));
const lines = () => Array.from(picture().querySelectorAll('polyline[data-route-line]'));
const stage = () => picture().parentElement as HTMLElement;
const statusLine = () => screen.getAllByRole('status').at(-1)?.textContent ?? '';
const tile = (id: string) => picture().querySelector(`[data-room="${id}"]`) as Element;

describe('the map window: the route over the picture', () => {
  it('marks the rooms still ahead, rings the goal and draws one line through their centres', async () => {
    await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    expect(tiles('data-route')).toEqual(['r1', 'r2', 'r3']);
    expect(tiles('data-destination')).toEqual(['r3']);
    const [line, ...rest] = lines();
    expect(rest).toEqual([]);
    expect(line.getAttribute('points')?.split(' ')).toHaveLength(3);
    expect(line.parentElement?.tagName.toLowerCase()).toBe('svg');
    expect(line).toHaveAttribute('stroke', '#ff9f1c');
    expect(line).not.toHaveAttribute('stroke-dasharray');
  });

  it('draws the line over the tiles but takes no pointer events, so a click still reaches the tile (C20)', async () => {
    await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    expect(lines()[0]).toHaveAttribute('pointer-events', 'none');
    fireEvent.click(tile('r2'));
    expect(statusLine()).toContain('Back Alley');
    expect(tile('r2')).toHaveAttribute('data-selected', 'true');
  });

  it('draws only what is still ahead as the marker moves along the route', async () => {
    const { show } = await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    show(fakeRoute(onRoute(['r1', 'r2', 'r3'], 1)));
    expect(tiles('data-route')).toEqual(['r2', 'r3']);
    expect(lines()[0].getAttribute('points')?.split(' ')).toHaveLength(2);
    show(fakeRoute(onRoute(['r1', 'r2', 'r3'], 2)));
    expect(tiles('data-route')).toEqual(['r3']);
    expect(lines()).toHaveLength(0); // one room has no line to draw
    expect(tiles('data-destination')).toEqual(['r3']);
  });

  it('draws a guess as a dotted line, from the likeliest room', async () => {
    await open(
      fakeRoute({ phase: 'tentative', destination, route: summary(['r1', 'r2', 'r3']), candidates: 2, ignored: [] }),
    );
    expect(lines()[0]).toHaveAttribute('stroke-dasharray');
    expect(tiles('data-route')).toEqual(['r1', 'r2', 'r3']);
  });

  it('draws the part on the shown floor, in pieces, when the route leaves it', async () => {
    await open(fakeRoute(onRoute(['r1', 'r4', 'r2', 'r3'])));
    expect(tiles('data-route')).toEqual(['r1', 'r2', 'r3']); // the attic is on another floor
    expect(lines()).toHaveLength(1); // r1 alone has no line; r2 to r3 has
    expect(lines()[0].getAttribute('points')?.split(' ')).toHaveLength(2);
  });

  it('rings a destination that has no route yet, and not a whole area', async () => {
    const { show } = await open(fakeRoute({ phase: 'searching', destination }));
    expect(tiles('data-destination')).toEqual(['r3']);
    expect(lines()).toHaveLength(0);
    const many = {
      ...destination,
      roomIds: Array.from({ length: 21 }, (_, i) => `x${i}`),
      label: 'Old Town',
      source: 'area' as const,
    };
    show(fakeRoute({ phase: 'searching', destination: many }));
    expect(tiles('data-destination')).toEqual([]);
  });

  it('takes the route off the picture when it goes, and leaves the view where it was', async () => {
    const { show } = await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    const before = stage().getAttribute('style');
    show(fakeRoute(onRoute(['r2', 'r3'], 0)));
    expect(stage().getAttribute('style')).toBe(before); // showing a route does not move the picture (POINTER-04)
    show(fakeRoute({ phase: 'idle' }));
    expect(tiles('data-route')).toEqual([]);
    expect(tiles('data-destination')).toEqual([]);
    expect(lines()).toHaveLength(0);
    expect(stage().getAttribute('style')).toBe(before);
  });
});

describe('the map window: the route stands out', () => {
  const svg = () => picture().querySelector('svg') as SVGElement;
  const name = (id: string) => picture().querySelector(`[data-name-of="${id}"]`) as Element;

  it('colours the route, and dims the rest, while a room of the route is on the picture', async () => {
    await open(fakeRoute(onRoute(['r1', 'r2'])));
    expect(svg()).toHaveAttribute('data-route-active');
    expect(tiles('data-route')).toEqual(['r1', 'r2']);
    // the names of the route's rooms stay bright: only the others are marked for the stylesheet to dim
    expect(name('r2')).toHaveAttribute('data-route-name', 'true');
    expect(name('r3')).not.toHaveAttribute('data-route-name');
  });

  it('dims nothing when no room of the route is on the picture, since nothing would stand out', async () => {
    await open(fakeRoute(onRoute(['r4', 'r5']))); // on another floor
    expect(svg()).not.toHaveAttribute('data-route-active');
  });

  it('puts the colours and the dimming away with the route, as it does when the player wanders off and the route changes', async () => {
    const { show } = await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    expect(svg()).toHaveAttribute('data-route-active');
    show(fakeRoute(onRoute(['r2', 'r3'], 0))); // the route found again from where the player went
    expect(svg()).toHaveAttribute('data-route-active');
    expect(name('r1')).not.toHaveAttribute('data-route-name');
    expect(name('r2')).toHaveAttribute('data-route-name', 'true');
    show(fakeRoute({ phase: 'idle' }));
    expect(svg()).not.toHaveAttribute('data-route-active');
    expect(picture().querySelectorAll('[data-route-name]')).toHaveLength(0);
  });

  const atEdge: Location = {
    status: 'located',
    area: edge(),
    roomIds: ['e1'],
    rooms: [{ id: 'e1', confidence: 1 }],
    z: 0,
    exact: true,
    sure: true,
  };
  const outEast = (rooms: string[], titles: Record<string, string>): RouteState => ({
    phase: 'route',
    destination: { roomIds: [rooms[rooms.length - 1]], label: 'Mill Lane', source: 'map' },
    route: { ...summary(rooms), titles, areaIds: ['edge'] },
    at: 0,
    ignored: [],
  });

  it('keeps the route’s path through the next zone: its rooms past the edge drawn in the route colour, named, instead of the site’s chain', async () => {
    await open(fakeRoute(outEast(['e1', 'e2', 'p1', 'p2'], { p1: 'Gate Road', p2: 'Mill Lane' })), atEdge);
    const beyond = picture().querySelector('[data-layer="beyond"]') as Element;
    expect(beyond.querySelectorAll('[data-beyond-route]')).toHaveLength(2); // the room past the gate and the one beyond it
    expect(beyond.textContent).toContain('Mill Lane');
    expect(beyond.textContent).not.toContain('Site Chain');
  });

  it('keeps the site’s own chain, deeper than before, when there is no route', async () => {
    await open(fakeRoute({ phase: 'idle' }), atEdge);
    const beyond = picture().querySelector('[data-layer="beyond"]') as Element;
    expect(beyond.textContent).toContain('Gate Road');
    expect(beyond.textContent).toContain('Site Chain');
    expect(beyond.querySelectorAll('[data-beyond-route]')).toHaveLength(0);
  });

  it('does not name a room past the edge that fog of war hides (C2)', async () => {
    store.set({ fog: 'user' });
    await open(fakeRoute(outEast(['e1', 'e2', 'p1', 'p2'], { p1: 'Gate Road', p2: 'Mill Lane' })), atEdge);
    expect(picture().textContent).not.toContain('Mill Lane');
    expect(picture().textContent).not.toContain('Gate Road');
  });
});

describe('the map window: the legend follows the route', () => {
  const routeKeys = () =>
    within(screen.getByRole('group', { name: 'Map legend' }))
      .queryAllByRole('definition')
      .map((el) => el.textContent)
      .filter((text) => ['The way to your destination', 'Your destination, ringed', 'A room off the route is dimmed while a route is shown'].includes(text ?? ''));

  it('lists the route’s keys only while a route is on the picture, and takes them away with it (E11)', async () => {
    const { show } = await open();
    await click('Legend');
    expect(routeKeys()).toEqual([]);
    show(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    expect(routeKeys()).toEqual([
      'The way to your destination',
      'Your destination, ringed',
      'A room off the route is dimmed while a route is shown',
    ]);
    show(fakeRoute({ phase: 'idle' }));
    expect(routeKeys()).toEqual([]);
    expect(screen.getByRole('group', { name: 'Map legend' })).toBeInTheDocument();
  });

  it('lists no line key when the route has no line left to draw, only the ring and the dimming (E11)', async () => {
    await open(fakeRoute(onRoute(['r1', 'r2', 'r3'], 2)));
    await click('Legend');
    expect(routeKeys()).toEqual(['Your destination, ringed', 'A room off the route is dimmed while a route is shown']);
  });

  it('lists no route key for a route on another floor (E11)', async () => {
    await open(fakeRoute(onRoute(['r4', 'r5'])));
    await click('Legend');
    expect(routeKeys()).not.toContain('The way to your destination');
    expect(routeKeys()).not.toContain('A room off the route is dimmed while a route is shown');
  });
});

describe('the map window: the route window button', () => {
  it('opens and shuts the route window, and marks the button while a destination is set', async () => {
    const { show } = await open();
    const button = () => screen.getByRole('button', { name: 'Route' });
    expect(button()).toHaveAttribute('data-active', 'false');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    show(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    expect(button()).toHaveAttribute('data-active', 'true');
    await click('Route');
    expect(routeWin.get()).toBe(true);
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    await click('Route');
    expect(routeWin.get()).toBe(false);
    expect(button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('draws no route panel or options in the map any more: the steps are in the route window', async () => {
    await open(fakeRoute(onRoute(['r1', 'r2', 'r3'])));
    await click('Route');
    expect(screen.queryByRole('group', { name: 'Route' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('route-headline')).not.toBeInTheDocument();
  });
});

describe('the map window: choosing a destination', () => {
  it('offers a clicked room to the route window without setting it as the destination or recording a visit', async () => {
    const { route } = await open();
    expect(candidates.get()).toBeNull();
    fireEvent.click(tile('r3'));
    const offered = candidates.get();
    expect(offered).toMatchObject({ key: 'room:r3', label: 'The Old Inn', kind: 'room' });
    expect(offered?.build()).toEqual({ roomIds: ['r3'], areaId: 'town', label: 'The Old Inn', source: 'map' });
    expect(route.setDestination).not.toHaveBeenCalled();
    expect(routeWin.get()).toBe(false);
    expect(visits.byCharacter({ world: 'dsl', account: 'local', character: 'Aldric-M' })).toEqual({});
    fireEvent.click(tile('r3')); // a second click lets it go
    expect(candidates.get()).toBeNull();
  });

  it('keeps Description and I am here in the status line and no longer has Go here or Go to this area', async () => {
    await open();
    fireEvent.click(tile('r2'));
    expect(screen.getByRole('button', { name: 'I am here' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Go here' })).not.toBeInTheDocument();
    await click('Browse areas');
    await click('Dark Wood');
    expect(screen.queryByRole('button', { name: 'Go to this area' })).not.toBeInTheDocument();
  });

  it('offers the area being looked at when no room is selected, built whole only when asked', async () => {
    await open();
    await click('Browse areas');
    await click('Dark Wood');
    const offered = candidates.get();
    expect(offered).toMatchObject({ key: 'area:wood', label: 'Dark Wood', kind: 'area' });
    expect(offered?.build()).toEqual({ roomIds: ['w1', 'w2'], areaId: 'wood', label: 'Dark Wood', source: 'area' });
  });

  it('takes the offer back when the map closes', async () => {
    const { unmount } = await open();
    fireEvent.click(tile('r3'));
    expect(candidates.get()).not.toBeNull();
    unmount();
    expect(candidates.get()).toBeNull();
  });

  it('goes to a match of the room search, from the matches held, and opens the route window', async () => {
    const { route } = await open();
    await click('Find a room');
    jest.useFakeTimers();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a room, area or continent' }), { target: { value: 'road' } });
    await act(async () => void jest.advanceTimersByTime(SEARCH_WAIT_MS));
    jest.useRealTimers();
    await click('Go to the 2 matches in Dark Wood');
    expect(route.setDestination).toHaveBeenCalledWith({
      roomIds: ['w1', 'w2'],
      areaId: 'wood',
      label: 'Dark Wood',
      source: 'search',
    });
    expect(routeWin.get()).toBe(true);
    expect(screen.queryByRole('group', { name: 'Rooms' })).not.toBeInTheDocument();
  });

  it('goes to an area from the area list, every room of it a goal, and opens the route window', async () => {
    const { route } = await open();
    await click('Browse areas');
    await click('Go to Dark Wood');
    expect(route.setDestination).toHaveBeenCalledWith({
      roomIds: ['w1', 'w2'],
      areaId: 'wood',
      label: 'Dark Wood',
      source: 'area',
    });
    expect(routeWin.get()).toBe(true);
  });

  it('goes to a continent from the area list, naming no room, and records no visit', async () => {
    const { route } = await open();
    await click('Browse areas');
    await click('Go to Algoron');
    expect(route.setDestination).toHaveBeenCalledWith({ roomIds: [], continentId: 'c1', label: 'Algoron', source: 'area' });
    expect(routeWin.get()).toBe(true);
    expect(screen.queryByRole('group', { name: 'Areas' })).not.toBeInTheDocument();
    expect(visits.byCharacter({ world: 'dsl', account: 'local', character: 'Aldric-M' })).toEqual({});
  });

  it('goes to a part of an area from the area list, its rooms the goals, labelled with the area', async () => {
    const { route } = await open();
    await click('Browse areas');
    await click('Go to Deep Grove (Dark Wood)');
    expect(route.setDestination).toHaveBeenCalledWith({
      roomIds: ['w1', 'w2'],
      areaId: 'wood',
      label: 'Deep Grove (Dark Wood)',
      source: 'area',
    });
    expect(routeWin.get()).toBe(true);
    expect(visits.byCharacter({ world: 'dsl', account: 'local', character: 'Aldric-M' })).toEqual({});
  });

  it('goes to a continent found by name in the search', async () => {
    const { route } = await open();
    await click('Find a room');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a room, area or continent' }), { target: { value: 'algor' } });
    await click('Go to Algoron');
    expect(route.setDestination).toHaveBeenCalledWith({ roomIds: [], continentId: 'c1', label: 'Algoron', source: 'area' });
    expect(routeWin.get()).toBe(true);
    expect(screen.queryByRole('group', { name: 'Rooms' })).not.toBeInTheDocument();
  });

  it('rings nothing for a continent with no way yet, and the room the way ends in once there is one', async () => {
    const whole: Destination = { roomIds: [], continentId: 'c1', label: 'Algoron', source: 'area' };
    const { show } = await open(fakeRoute({ phase: 'searching', destination: whole }));
    expect(tiles('data-destination')).toEqual([]);
    show(fakeRoute({ phase: 'route', destination: whole, route: summary(['r1', 'r2', 'r3']), at: 0, ignored: [] }));
    expect(tiles('data-destination')).toEqual(['r3']);
  });

  it('says so, and sets nothing or opens nothing, for an area with no room to go to', async () => {
    const { route } = await open();
    await click('Browse areas');
    await click('Go to Empty Hall');
    expect(route.setDestination).not.toHaveBeenCalled();
    expect(routeWin.get()).toBe(false);
    expect(statusLine()).toContain('That area has no room to go to.');
  });
});
