// The route window: the compact route in a window of its own, one Route button for what the map has selected, the options, and a place that is the player's.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { RouteStep } from '@shatteredarchive/shattered-maps-core';
import type { AgentArea, AreaMapLink, WorldMapApi } from '../features/worldmap/api';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { createVisitStore } from '../features/worldmap/fog/visits';
import { createCandidateStore, type Candidate, type CandidateStore } from '../features/worldmap/route/candidate';
import {
  createRouteWindowStore,
  sharedRouteWindow,
  type RouteWindowStore,
} from '../features/worldmap/route/routeWindow';
import { sharedCandidate } from '../features/worldmap/route/candidate';
import type { RouteState, RouteSummary } from '../features/worldmap/route/routeService';
import type { RouteWalker, WalkState } from '../features/worldmap/route/routeWalker';
import { DEFAULT_ROUTE_SETTINGS } from '../features/worldmap/route/routeSettings';
import { createSettingsStore, type SettingsStore } from '../features/worldmap/settings';
import type { WorldMapRoute } from '../features/worldmap/useWorldMap';
import RouteWindow from './RouteWindow';
import { currentScope } from '../features/worldmap/fog/identity';
import { createGateStore } from '../features/worldmap/route/gateRecords';
import type { TaleGuide, TaleState } from '../features/worldmap/route/taleGuide';

jest.mock('../features/auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const destination = { roomIds: ['r3'], label: 'The Old Inn', source: 'map' as const };
const step = (from: string, to: string, dir: RouteStep['dir']): RouteStep => ({
  from,
  to,
  dir,
  command: String(dir).toLowerCase(),
  door: null,
  floorChange: null,
  shortcut: null,
});
const summary = (): RouteSummary => ({
  start: 'r0',
  goal: 'r3',
  rooms: ['r0', 'r1', 'r2', 'r3'],
  titles: { r1: 'Market Square', r2: 'Back Alley' },
  areaNames: {},
  steps: [step('r0', 'r1', 'N'), step('r1', 'r2', 'E'), step('r2', 'r3', 'E')],
  cost: 3,
  expanded: 9,
  areaIds: ['a'],
  skips: { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 },
});
const onRoute: RouteState = { phase: 'route', destination, route: summary(), at: 0, ignored: [] };

const fakeRoute = (state: RouteState = { phase: 'idle' }): WorldMapRoute => ({
  state,
  settings: { ...DEFAULT_ROUTE_SETTINGS, avoidKingdoms: [] },
  setDestination: jest.fn(() => true),
  clearDestination: jest.fn(),
  setSettings: jest.fn(),
  resetSettings: jest.fn(),
});

const kingdoms: AgentArea[] = [{ id: 'k1', name: 'Kingdom of Karth', flags: ['IsKingdom'], gateposts: [] }];
const links: AreaMapLink[] = [{ areaId: 'k1', mapAreaId: 'm-karth', mapAreaName: 'Karth' }];
const api = {
  getIndex: jest.fn(async () => ({ ok: true, value: { areas: [{ id: 'm-karth', name: 'Karth' }] } })),
  getAreaMeta: jest.fn(async () => ({ ok: true, value: { total: 1, areas: kingdoms } })),
  getAreaLinks: jest.fn(async () => ({ ok: true, value: links })),
} as unknown as WorldMapApi;

const dest = (label: string) => ({ roomIds: ['x'], label, source: 'map' as const });
const offer = (label: string, build: Candidate['build'] = () => dest(label)): Candidate => ({
  key: `room:${label}`,
  label,
  kind: 'room',
  build,
});

let candidates: CandidateStore;
let windowStore: RouteWindowStore;
let settings: SettingsStore;
beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  candidates = createCandidateStore();
  windowStore = createRouteWindowStore();
  settings = createSettingsStore(null);
});

const show = (route: WorldMapRoute, visits = createVisitStore(memoryKvStore())) =>
  render(
    <RouteWindow
      route={route}
      candidate={candidates}
      store={windowStore}
      api={api}
      settings={settings}
      visits={visits}
    />,
  );
const opened = (route: WorldMapRoute = fakeRoute()) => {
  windowStore.open();
  return show(route);
};
const win = () => screen.getByRole('dialog', { name: 'Route' });
const press = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};

describe('RouteWindow: opening and closing', () => {
  it('draws nothing while it is shut, and appears when the store opens it, whether or not a map exists', () => {
    show(fakeRoute());
    expect(screen.queryByRole('dialog', { name: 'Route' })).not.toBeInTheDocument();
    act(() => windowStore.open());
    expect(win()).toBeInTheDocument();
  });

  it('shuts from its close button, and from Escape when no options are open', async () => {
    opened();
    await press('Close the route window');
    expect(windowStore.get()).toBe(false);
    expect(screen.queryByRole('dialog', { name: 'Route' })).not.toBeInTheDocument();
    act(() => windowStore.open());
    fireEvent.keyDown(win(), { key: 'Escape' });
    expect(windowStore.get()).toBe(false);
  });

  it('ignores every other key', () => {
    opened();
    fireEvent.keyDown(win(), { key: 'a' });
    fireEvent.keyDown(win(), { key: 'Enter' });
    expect(windowStore.get()).toBe(true);
    expect(win()).toBeInTheDocument();
  });

  it('uses the shared stores when none are handed in: the map and the window meet through them', () => {
    const shared = sharedRouteWindow();
    const offered = sharedCandidate();
    render(<RouteWindow />);
    expect(screen.queryByRole('dialog', { name: 'Route' })).not.toBeInTheDocument();
    act(() => {
      shared.open();
      offered.set(offer('The Old Inn'));
    });
    expect(win()).toBeInTheDocument();
    expect(screen.getByText('The Old Inn')).toBeInTheDocument();
    act(() => {
      offered.set(null);
      shared.close();
    });
    expect(screen.queryByRole('dialog', { name: 'Route' })).not.toBeInTheDocument();
  });
});

describe('RouteWindow: the one Route button', () => {
  it('says to select a room, and cannot be pressed, while the map has offered nothing', () => {
    opened();
    expect(within(win()).getByText('Select a room on the map.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Route' })).toBeDisabled();
    expect(screen.getByTestId('route-headline')).toHaveTextContent('Select a room on the map, then press Route.');
  });

  it('names what the map selected, and sets it as the destination when pressed, and only then', async () => {
    const route = fakeRoute();
    opened(route);
    act(() => candidates.set(offer('The Old Inn')));
    expect(within(win()).getByText('The Old Inn')).toBeInTheDocument();
    expect(route.setDestination).not.toHaveBeenCalled();
    await press('Route');
    expect(route.setDestination).toHaveBeenCalledWith(dest('The Old Inn'));
  });

  it('says when the selected area has no room to go to, sets nothing, and forgets the notice with the next try', async () => {
    const route = fakeRoute();
    opened(route);
    act(() => candidates.set(offer('Empty Hall', () => null)));
    await press('Route');
    expect(route.setDestination).not.toHaveBeenCalled();
    expect(within(win()).getByText('That area has no room to go to.')).toBeInTheDocument();
    act(() => candidates.set(offer('The Old Inn')));
    await press('Route');
    expect(route.setDestination).toHaveBeenCalledTimes(1);
    expect(within(win()).queryByText('That area has no room to go to.')).not.toBeInTheDocument();
  });

  it('offers Clear only while a destination is set', async () => {
    const route = fakeRoute();
    const { unmount } = opened(route);
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
    unmount();
    const withRoute = fakeRoute(onRoute);
    show(withRoute);
    await press('Clear');
    expect(withRoute.clearDestination).toHaveBeenCalledTimes(1);
  });
});

describe('RouteWindow: what it shows', () => {
  it('shows the destination and the next step, with the steps folded', () => {
    opened(fakeRoute(onRoute));
    expect(screen.getByTestId('route-headline')).toHaveTextContent('Next: north to Market Square · 3 steps left');
    expect(screen.getByText('The Old Inn')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Steps \(3\)/ }));
    expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(3);
  });

  it('offers Allow for the options a no-route answer names, and writes exactly the settings that lift them', async () => {
    const route = fakeRoute({
      phase: 'no-route',
      destination,
      blockedBy: null,
      blockedByMany: ['water', 'oceans'],
      nothingHelps: false,
      via: ['Old Town'],
      approaches: [],
      moreApproaches: 0,
      gateRules: {},
      skips: { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 },
      ignored: [],
    });
    opened(route);
    expect(screen.getByTestId('route-headline')).toHaveTextContent(
      'No way was found while avoiding water and oceans together. Allowing them together gives a way through Old Town.',
    );
    await press('Allow water and oceans');
    expect(route.setSettings).toHaveBeenCalledTimes(1);
    expect(route.setSettings).toHaveBeenCalledWith({ avoidWater: false, avoidOceans: false });
  });

  it('names a room ahead only when fog of war lets the player see it (C2)', async () => {
    settings.set({ fog: 'user' });
    const visits = createVisitStore(memoryKvStore());
    await visits.record({ world: 'dsl', account: 'local', character: 'Aldric-M' }, 'r2');
    windowStore.open();
    show(fakeRoute(onRoute), visits);
    await act(async () => undefined);
    // r1 was never visited: its step says the direction only
    await waitFor(() => expect(screen.getByTestId('route-headline')).toHaveTextContent('Next: north · 3 steps left'));
    fireEvent.click(screen.getByRole('button', { name: /Steps \(3\)/ }));
    expect(
      within(screen.getByRole('list', { name: 'Steps' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['north', 'east to Back Alley', 'east']);
    expect(document.body.textContent).not.toContain('Market Square');
  });
});

describe('RouteWindow: the options', () => {
  it('opens the options in the window, writes a choice, puts the defaults back, and returns to the route', async () => {
    const route = fakeRoute(onRoute);
    opened(route);
    await press('Route options');
    expect(screen.queryByTestId('route-headline')).not.toBeInTheDocument();
    expect(within(win()).getByText('Route options', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Route' })).not.toBeInTheDocument(); // the bottom row is for the route
    const options = screen.getByRole('group', { name: 'Route options' });
    fireEvent.click(within(options).getByRole('checkbox', { name: 'Go round water' }));
    expect(route.setSettings).toHaveBeenCalledWith({ avoidWater: true });
    fireEvent.click(within(options).getByRole('button', { name: 'Use the defaults' }));
    expect(route.resetSettings).toHaveBeenCalledTimes(1);
    await press('Back to the route');
    expect(screen.getByTestId('route-headline')).toBeInTheDocument();
  });

  it('reads the site’s facts for the kingdoms with the map’s own client', async () => {
    opened();
    await press('Route options');
    expect(await screen.findByRole('checkbox', { name: 'Karth' })).toBeInTheDocument();
    expect(api.getAreaMeta).toHaveBeenCalled();
  });

  it('closes the options before the window on Escape', async () => {
    opened();
    await press('Route options');
    fireEvent.keyDown(win(), { key: 'Escape' });
    expect(windowStore.get()).toBe(true);
    expect(screen.getByTestId('route-headline')).toBeInTheDocument();
    fireEvent.keyDown(win(), { key: 'Escape' });
    expect(windowStore.get()).toBe(false);
  });
});

describe('RouteWindow: placed by the player', () => {
  /** jsdom has no PointerEvent: a MouseEvent with the pointer event's name carries the same coordinates. */
  const drag = (from: HTMLElement, x0: number, y0: number, x1: number, y1: number) => {
    const down = new MouseEvent('pointerdown', {
      clientX: x0,
      clientY: y0,
      button: 0,
      bubbles: true,
      cancelable: true,
    });
    act(() => void from.dispatchEvent(down));
    act(
      () =>
        void document.dispatchEvent(
          new MouseEvent('pointermove', { clientX: x1, clientY: y1, button: 0, bubbles: true }),
        ),
    );
    act(
      () =>
        void document.dispatchEvent(
          new MouseEvent('pointerup', { clientX: x1, clientY: y1, button: 0, bubbles: true }),
        ),
    );
  };
  const box = () => {
    const el = win();
    return {
      left: parseInt(el.style.left, 10),
      top: parseInt(el.style.top, 10),
      width: parseInt(el.style.width, 10),
      height: parseInt(el.style.height, 10),
    };
  };

  it('starts where it was left, kept inside the page', () => {
    window.localStorage.setItem(
      'shatteredarchive:routewindow:v1',
      JSON.stringify({ x: 40, y: 50, width: 260, height: 150 }),
    );
    opened();
    expect(box()).toEqual({ left: 40, top: 50, width: 260, height: 150 });
  });

  it('moves by its header and remembers the place', () => {
    window.localStorage.setItem(
      'shatteredarchive:routewindow:v1',
      JSON.stringify({ x: 40, y: 50, width: 260, height: 150 }),
    );
    opened();
    drag(win().firstElementChild as HTMLElement, 100, 100, 160, 130);
    expect(box()).toMatchObject({ left: 100, top: 80, width: 260, height: 150 });
    expect(JSON.parse(window.localStorage.getItem('shatteredarchive:routewindow:v1') ?? '{}')).toMatchObject({
      x: 100,
      y: 80,
    });
  });

  it('resizes from its corner, never below its smallest size, and remembers the size', () => {
    window.localStorage.setItem(
      'shatteredarchive:routewindow:v1',
      JSON.stringify({ x: 40, y: 50, width: 260, height: 150 }),
    );
    opened();
    const grip = win().querySelector('[title="Drag to resize"]') as HTMLElement;
    drag(grip, 300, 200, 360, 260);
    expect(box()).toMatchObject({ width: 320, height: 210 });
    drag(grip, 360, 260, -2000, -2000);
    expect(box()).toMatchObject({ width: 220, height: 100 });
    expect(JSON.parse(window.localStorage.getItem('shatteredarchive:routewindow:v1') ?? '{}')).toMatchObject({
      width: 220,
      height: 100,
    });
  });

  it('comes to the front when pressed', () => {
    opened();
    const before = Number(win().style.zIndex);
    expect(before).toBeGreaterThanOrEqual(5000);
    act(() => void win().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })));
    expect(Number(win().style.zIndex)).toBeGreaterThanOrEqual(before);
  });
});

describe('RouteWindow: Walk and Stop', () => {
  const fakeWalker = (initial: Partial<WalkState> = {}) => {
    let state: WalkState = { walking: false, blocked: null, notice: null, ...initial };
    const listeners = new Set<() => void>();
    const released = jest.fn();
    const walker = {
      get: () => state,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      bind: jest.fn(() => released),
      start: jest.fn(() => true),
      stop: jest.fn(),
    } satisfies RouteWalker;
    const change = (patch: Partial<WalkState>) =>
      act(() => {
        state = { ...state, ...patch };
        listeners.forEach((listener) => listener());
      });
    return { walker, change, released };
  };
  const withWalker = (route: WorldMapRoute, walker: RouteWalker) => {
    windowStore.open();
    return render(
      <RouteWindow
        route={route}
        candidate={candidates}
        store={windowStore}
        api={api}
        settings={settings}
        walker={walker}
      />,
    );
  };
  const line = () => screen.queryByTestId('walk-line');

  it('offers no Walk with nowhere to go', () => {
    const { walker } = fakeWalker({ blocked: 'There is no route to walk.' });
    withWalker(fakeRoute(), walker);
    expect(screen.queryByRole('button', { name: 'Walk' })).not.toBeInTheDocument();
    expect(line()).not.toBeInTheDocument();
  });

  it('starts a walk from Walk, and ends it from Stop, saying what is happening', async () => {
    const { walker, change } = fakeWalker();
    withWalker(fakeRoute(onRoute), walker);
    expect(line()).not.toBeInTheDocument();
    await press('Walk');
    expect(walker.start).toHaveBeenCalledTimes(1);

    change({ walking: true });
    expect(screen.queryByRole('button', { name: 'Walk' })).not.toBeInTheDocument();
    expect(line()).toHaveTextContent('Walking… Stop or the emergency stop ends it.');
    await press('Stop');
    expect(walker.stop).toHaveBeenCalledTimes(1);

    change({ walking: false, notice: 'Walk stopped: door ahead (n). Open it, then press Walk.' });
    expect(line()).toHaveTextContent('door ahead (n)');
    expect(line()).toHaveAttribute('title', 'Walk stopped: door ahead (n). Open it, then press Walk.');
  });

  it('greys Walk out with the reason while it may not start', () => {
    const { walker, change } = fakeWalker({ blocked: 'Connect and enter the game to walk.' });
    withWalker(fakeRoute(onRoute), walker);
    const button = screen.getByRole('button', { name: 'Walk' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'Connect and enter the game to walk.');
    expect(line()).toHaveTextContent('Connect and enter the game to walk.');
    change({ blocked: null });
    expect(button).toBeEnabled();
    expect(line()).not.toBeInTheDocument();
  });

  it('leaves the reason to the route itself when there is no route to be blocked on', () => {
    const { walker } = fakeWalker({ blocked: 'Say which room you are in first (I am here).' });
    withWalker(fakeRoute({ phase: 'tentative', destination, route: summary(), candidates: 2, ignored: [] }), walker);
    expect(screen.getByRole('button', { name: 'Walk' })).toBeDisabled();
    expect(line()).not.toBeInTheDocument();
  });

  it('in a short window keeps the line for how a walk ended only, so the bottom row and Stop stay', () => {
    window.localStorage.setItem(
      'shatteredarchive:routewindow:v1',
      JSON.stringify({ x: 10, y: 10, width: 220, height: 100 }),
    );
    const { walker, change } = fakeWalker({ blocked: 'Connect and enter the game to walk.' });
    withWalker(fakeRoute(onRoute), walker);
    expect(line()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Walk' })).toHaveAttribute(
      'title',
      'Connect and enter the game to walk.',
    );
    change({ walking: true, blocked: null });
    expect(line()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    change({ walking: false, notice: 'Walk stopped: a fight started.' });
    expect(line()).toHaveTextContent('Walk stopped: a fight started.');
  });

  it('keeps the walk line off the options screen, and holds the walker only while open', async () => {
    const { walker, released } = fakeWalker({ walking: true });
    withWalker(fakeRoute(onRoute), walker);
    expect(walker.bind).toHaveBeenCalledTimes(1);
    await press('Route options');
    expect(line()).not.toBeInTheDocument();
    expect(released).not.toHaveBeenCalled();
    await press('Back to the route');
    await press('Close the route window');
    expect(released).toHaveBeenCalledTimes(1);
  });
});

describe('RouteWindow: tales', () => {
  const tale = {
    id: 'inn',
    title: 'The Innkeeper',
    status: 'mapped' as const,
    steps: [{ label: 'Go', areaName: 'Karth' }],
  };
  const fakeTales = (starts: boolean) => {
    let state: TaleState = { phase: 'idle' };
    const listeners = new Set<() => void>();
    const publish = (next: TaleState) => {
      state = next;
      listeners.forEach((listener) => listener());
    };
    const guide: TaleGuide = {
      tales: [tale],
      get: () => state,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      start: jest.fn(() => {
        if (starts) {
          publish({
            phase: 'following',
            taleId: tale.id,
            title: tale.title,
            step: 0,
            total: 1,
            label: 'Go',
            reached: false,
          });
        }
        return starts;
      }),
      next: jest.fn(),
      stop: jest.fn(() => publish({ phase: 'idle' })),
      bind: () => () => undefined,
      whenSettled: async () => undefined,
    };
    return guide;
  };
  const withTales = (guide: TaleGuide) => {
    windowStore.open();
    render(
      <RouteWindow
        route={fakeRoute()}
        candidate={candidates}
        store={windowStore}
        api={api}
        settings={settings}
        tales={guide}
      />,
    );
  };

  it('follows a tale from the options, goes back to the route, and shows its step with the buttons', async () => {
    const guide = fakeTales(true);
    withTales(guide);
    await press('Route options');
    await press('Follow The Innkeeper');
    expect(guide.start).toHaveBeenCalledWith('inn');
    expect(screen.getByTestId('route-tale')).toHaveTextContent('The Innkeeper · step 1 of 1: Go');
    await press('Finish the tale');
    expect(guide.next).toHaveBeenCalledTimes(1);
    await press('Stop following');
    expect(screen.queryByTestId('route-tale')).not.toBeInTheDocument();
  });

  it('stays on the options when the tale cannot be followed', async () => {
    const guide = fakeTales(false);
    withTales(guide);
    await press('Route options');
    await press('Follow The Innkeeper');
    expect(screen.getByRole('button', { name: 'Back to the route' })).toBeInTheDocument();
  });
});

describe('RouteWindow: gateposts used', () => {
  const record = {
    spell: 'gate' as const,
    command: 'cast gate keeper',
    gatepostName: 'tower keeper',
    areaId: 'm-karth',
    landingRoomIds: ['k'],
    at: 1,
  };

  it('reads them when the options are shown, drops one on Forget, and follows later changes only while shown', async () => {
    const gates = createGateStore(memoryKvStore());
    const list = jest.spyOn(gates, 'list');
    (window as unknown as { __SA_IDENTITY__?: unknown }).__SA_IDENTITY__ = { characterName: '<character>' };
    await gates.save(currentScope('dsl'), record);
    windowStore.open();
    render(
      <RouteWindow
        route={fakeRoute()}
        candidate={candidates}
        store={windowStore}
        api={api}
        settings={settings}
        gates={gates}
      />,
    );
    expect(list).not.toHaveBeenCalled();
    await press('Route options');
    await press('Forget gate tower keeper');
    await waitFor(() => expect(screen.queryByText(/gate tower keeper/)).not.toBeInTheDocument());
    await press('Back to the route');
    list.mockClear();
    await act(async () => gates.save(currentScope('dsl'), record));
    expect(list).not.toHaveBeenCalled(); // the window no longer reads once the options are gone
    delete (window as unknown as { __SA_IDENTITY__?: unknown }).__SA_IDENTITY__;
  });
});
