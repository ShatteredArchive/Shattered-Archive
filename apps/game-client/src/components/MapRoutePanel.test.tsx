// The compact route: the words for every state of the route service, the next step big, the rest folded (the steps, a room fog hides is not named, the options in force).
import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { RouteStep } from '@shatteredarchive/shattered-maps-core';
import { DEFAULT_ROUTE_SETTINGS, type RouteSettings } from '../features/worldmap/route/routeSettings';
import type { RouteState, RouteSummary, UnavailableReason } from '../features/worldmap/route/routeService';
import MapRoutePanel from './MapRoutePanel';
import type { TaleState } from '../features/worldmap/route/taleGuide';

const destination = { roomIds: ['r3'], label: 'The Old Inn', source: 'map' as const };
const NO_SKIPS = { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };
const step = (from: string, to: string, dir: RouteStep['dir'], extra: Partial<RouteStep> = {}): RouteStep => ({
  from,
  to,
  dir,
  command: String(dir).toLowerCase(),
  door: null,
  floorChange: null,
  shortcut: null,
  ...extra,
});
const summary = (over: Partial<RouteSummary> = {}): RouteSummary => ({
  start: 'r0',
  goal: 'r3',
  rooms: ['r0', 'r1', 'r2', 'r3'],
  titles: { r0: 'The Gate', r1: 'Market Square', r2: 'Back Alley' },
  areaNames: { a: 'Old Town', b: 'Dark Wood' },
  steps: [
    step('r0', 'r1', 'N'),
    step('r1', 'r2', 'E', { door: 'door' }),
    step('r2', 'r3', 'U', { door: 'locked', floorChange: 'up' }),
  ],
  cost: 3,
  expanded: 9,
  areaIds: ['a', 'b'],
  skips: NO_SKIPS,
  ...over,
});
const settings = (over: Partial<RouteSettings> = {}): RouteSettings => ({
  ...DEFAULT_ROUTE_SETTINGS,
  avoidKingdoms: [],
  ...over,
});

const show = (state: RouteState, opts: { settings?: RouteSettings; visible?: ReadonlySet<string> | null } = {}) =>
  render(<MapRoutePanel state={state} settings={opts.settings ?? settings()} visible={opts.visible ?? null} />);
/** Opens the fold-out that holds the steps, the areas crossed and the options in force. */
const unfold = () => fireEvent.click(screen.getByRole('button', { name: /Steps|Route options/ }));
const headline = () => screen.getByTestId('route-headline').textContent;
const panel = () => screen.getByRole('group', { name: 'Route' });

beforeEach(() => jest.clearAllMocks());

describe('MapRoutePanel: what the route says', () => {
  it('says what to do next, how many steps are left, and lists every step with its door and floor flags', () => {
    show({ phase: 'route', destination, route: summary(), at: 0, ignored: [] });
    expect(headline()).toBe('Next: north to Market Square · 3 steps left');
    unfold();
    const steps = within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem');
    expect(steps.map((li) => li.textContent)).toEqual([
      'north to Market Square',
      'east to Back Alley (door)',
      'up (locked door, goes up)',
    ]);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(steps[1]).not.toHaveAttribute('aria-current');
    expect(screen.getByText(/Through Old Town › Dark Wood/)).toBeInTheDocument();
    expect(panel()).toHaveAttribute('data-state', 'route');
  });

  it('drops the steps already walked and counts the rest, one step in the singular', () => {
    show({ phase: 'route', destination, route: summary(), at: 2, ignored: [] });
    expect(headline()).toBe('Next: up (locked door, goes up) · 1 step left');
    unfold();
    expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('says the route has ended, with no steps listed, when the marker is past the last step', () => {
    show({ phase: 'route', destination, route: summary(), at: 3, ignored: [] });
    expect(headline()).toBe('You are at the end of the route.');
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
  });

  it('names a shortcut by what to type, not by a direction, and says it has been used before', () => {
    const shortcut = { spell: 'gate', label: 'Gate to the Inn', command: 'cast gate inn' } as RouteStep['shortcut'];
    show({
      phase: 'route',
      destination,
      route: summary({ steps: [step('r0', 'r3', null, { command: 'cast gate inn', shortcut })] }),
      at: 0,
      ignored: [],
    });
    expect(headline()).toBe('Next: Gate to the Inn (you have used this) · 1 step left');
  });

  it('keeps a room fog hides to itself: its step says the direction only, and the rooms seen are still named', () => {
    show({ phase: 'route', destination, route: summary(), at: 0, ignored: [] }, { visible: new Set(['r1']) });
    unfold();
    const text = within(screen.getByRole('list', { name: 'Steps' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(text).toEqual(['north to Market Square', 'east (door)', 'up (locked door, goes up)']);
    expect(document.body.textContent).not.toContain('Back Alley');
  });

  it('never gives the goal a title of its own: the destination’s own label is the name', () => {
    show({
      phase: 'route',
      destination,
      route: summary({ titles: { r3: 'A Secret Room' }, steps: [step('r2', 'r3', 'E')] }),
      at: 0,
      ignored: [],
    });
    expect(headline()).toBe('Next: east · 1 step left');
    expect(screen.getByText('The Old Inn')).toBeInTheDocument();
  });

  it('says when it is unsure which room the player is in, and still lists the way from the likeliest', () => {
    show({ phase: 'tentative', destination, route: summary(), candidates: 3, ignored: [] });
    expect(headline()).toBe('You may be in one of 3 rooms. This is the way from the likeliest.');
    unfold();
    expect(within(screen.getByRole('list', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(3);
    expect(panel()).toHaveAttribute('data-state', 'tentative');
  });

  it('says it is finding the way, and what to do with no destination yet', () => {
    const { rerender } = show({ phase: 'searching', destination });
    expect(headline()).toBe('Finding the way…');
    rerender(<MapRoutePanel state={{ phase: 'idle' }} settings={settings()} visible={null} />);
    expect(headline()).toMatch(/Select a room on the map, then press Route/);
    expect(screen.queryByRole('button', { name: /Steps|Route options/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Route options in force' })).not.toBeInTheDocument();
    rerender(
      <MapRoutePanel
        state={{ phase: 'idle', notice: 'The destination is no longer on the map, so it was cleared.' }}
        settings={settings()}
        visible={null}
      />,
    );
    expect(headline()).toBe('The destination is no longer on the map, so it was cleared.');
  });

  it('says arrived, and only probably arrived when the position is a guess', () => {
    const { rerender } = show({ phase: 'arrived', destination, sure: true });
    expect(headline()).toBe('You have arrived.');
    rerender(
      <MapRoutePanel state={{ phase: 'arrived', destination, sure: false }} settings={settings()} visible={null} />,
    );
    expect(headline()).toBe('You are probably at the destination.');
  });

  it('names the option that blocks the way, and says so plainly when none does', () => {
    const { rerender } = show({ phase: 'no-route', destination, blockedBy: 'water', skips: NO_SKIPS, ignored: [] });
    expect(headline()).toBe('No way was found while avoiding water. Allow it in the route options to get one.');
    rerender(
      <MapRoutePanel
        state={{ phase: 'no-route', destination, blockedBy: null, skips: NO_SKIPS, ignored: [] }}
        settings={settings()}
        visible={null}
      />,
    );
    expect(headline()).toBe('No way was found on the map from here.');
  });

  it('says the search was too large, and that the map could not be read', () => {
    const { rerender } = show({ phase: 'limit', destination, expanded: 9000 });
    expect(headline()).toBe('The way is too long to search. Choose a nearer destination.');
    rerender(
      <MapRoutePanel state={{ phase: 'error', destination, error: null }} settings={settings()} visible={null} />,
    );
    expect(headline()).toMatch(/could not be read just now/);
  });

  it.each<[UnavailableReason, RegExp]>([
    ['no-position', /has not placed you yet/],
    ['offline', /map is offline/],
    ['error', /could not tell where you are/],
    ['not-published', /No map has been published/],
    ['unmapped', /somewhere the map does not show/],
    ['ambiguous-area', /Several areas have a room like this one/],
    ['start-unmapped', /not on the published map/],
  ])('says why there is no route when it is %s, and keeps the destination', (reason, words) => {
    show({ phase: 'unavailable', destination, reason, message: 'x' });
    expect(headline()).toMatch(words);
    expect(screen.getByText('The Old Inn')).toBeInTheDocument();
  });

  it('says out loud when an option cannot be applied, and strikes its chip', () => {
    show(
      { phase: 'route', destination, route: summary(), at: 0, ignored: ['dangerous', 'kingdoms'] },
      { settings: settings({ avoidDangerous: true, avoidKingdoms: ['k1', 'k2'] }) },
    );
    expect(screen.getByText(/does not say which areas are dangerous/)).toBeInTheDocument();
    expect(screen.getByText(/does not say which areas are kingdoms/)).toBeInTheDocument();
    unfold();
    const chips = within(screen.getByRole('list', { name: 'Route options in force' })).getAllByRole('listitem');
    expect(chips.map((c) => c.textContent)).toEqual([
      'Avoids mazes',
      'Avoids dangerous areas (not applied)',
      'Avoids 2 kingdoms (not applied)',
    ]);
    expect(chips[0]).toHaveAttribute('data-applied', 'true');
    expect(chips[1]).toHaveAttribute('data-applied', 'false');
  });

  it('lists every option in force as a chip, one kingdom in the singular', () => {
    show(
      { phase: 'searching', destination },
      {
        settings: settings({
          avoidWater: true,
          avoidOceans: true,
          avoidAir: true,
          avoidMazes: false,
          avoidKingdoms: ['k1'],
          allowLocked: true,
        }),
      },
    );
    unfold();
    const chips = within(screen.getByRole('list', { name: 'Route options in force' })).getAllByRole('listitem');
    expect(chips.map((c) => c.textContent)).toEqual([
      'Avoids water',
      'Avoids oceans',
      'Avoids air',
      'Avoids 1 kingdom',
      'Goes through locked doors',
    ]);
  });

  it('does not say the areas crossed when the route stays in one, or when their names are not known', () => {
    const { rerender } = show({
      phase: 'route',
      destination,
      route: summary({ areaIds: ['a'] }),
      at: 0,
      ignored: [],
    });
    unfold();
    expect(screen.queryByText(/Through/)).not.toBeInTheDocument();
    rerender(
      <MapRoutePanel
        state={{
          phase: 'route',
          destination,
          route: summary({ areaIds: ['a', 'x', 'y'], areaNames: { a: 'Old Town' } }),
          at: 0,
          ignored: [],
        }}
        settings={settings()}
        visible={null}
      />,
    );
    expect(screen.queryByText(/Through/)).not.toBeInTheDocument();
  });
});

describe('MapRoutePanel: the fold-out and the panel itself', () => {
  it('shows only the destination and the next step until the steps are asked for, and folds them away again', () => {
    show({ phase: 'route', destination, route: summary(), at: 0, ignored: [] });
    const fold = screen.getByRole('button', { name: /Steps \(3\)/ });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
    expect(headline()).toBe('Next: north to Market Square · 3 steps left');
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument();
    fireEvent.click(fold);
    expect(screen.queryByRole('list', { name: 'Steps' })).not.toBeInTheDocument();
  });

  it('counts only the steps still ahead on the fold button', () => {
    show({ phase: 'route', destination, route: summary(), at: 2, ignored: [] });
    expect(screen.getByRole('button', { name: /Steps \(1\)/ })).toBeInTheDocument();
  });

  it('offers no fold-out when there is nothing in it: no steps and no option in force', () => {
    show({ phase: 'searching', destination }, { settings: settings({ avoidMazes: false }) });
    expect(screen.queryByRole('button', { name: /Steps|Route options/ })).not.toBeInTheDocument();
  });

  it('names the options in the fold-out when there is no step to list', () => {
    show({ phase: 'searching', destination });
    expect(screen.getByRole('button', { name: /Route options/ })).toBeInTheDocument();
  });

  it('keeps the destination, the headline and the fold-out in one body, and tells assistive technology when the state changes', () => {
    show({ phase: 'route', destination, route: summary(), at: 0, ignored: [] });
    const headlineEl = screen.getByTestId('route-headline');
    expect(headlineEl.parentElement).toBe(panel());
    expect(headlineEl).toHaveAttribute('aria-live', 'polite');
    expect(headlineEl).toHaveAttribute('role', 'status');
    expect(panel()).toHaveAttribute('data-state', 'route');
  });
});

describe('MapRoutePanel: the tale being followed', () => {
  const following = {
    phase: 'following' as const,
    taleId: 'inn',
    title: 'The Innkeeper',
    step: 0,
    total: 2,
    label: 'Ask at the inn',
    reached: false,
  };
  const withTale = (state: TaleState) => {
    const next = jest.fn();
    const stop = jest.fn();
    render(
      <MapRoutePanel state={{ phase: 'idle' }} settings={settings()} visible={null} tale={{ state, next, stop }} />,
    );
    return { next, stop, line: () => screen.queryByTestId('route-tale') };
  };

  it('shows nothing for no tale', () => {
    expect(withTale({ phase: 'idle' }).line()).not.toBeInTheDocument();
  });

  it('says the step, and offers Next step and Stop following', () => {
    const { next, stop, line } = withTale(following);
    expect(line()).toHaveTextContent('The Innkeeper · step 1 of 2: Ask at the inn');
    expect(line()).not.toHaveTextContent('(reached)');
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop following' }));
    expect(next).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('marks a reached step, shows its notice, and calls the last button Finish the tale', () => {
    const { line } = withTale({ ...following, step: 1, reached: true, notice: 'Step 1 was skipped.' });
    expect(line()).toHaveTextContent('step 2 of 2: Ask at the inn (reached)');
    expect(line()).toHaveTextContent('Step 1 was skipped.');
    expect(screen.getByRole('button', { name: 'Finish the tale' })).toBeInTheDocument();
  });

  it('says how a tale ended, with no buttons', () => {
    const { line } = withTale({ phase: 'ended', title: 'The Innkeeper', notice: '"The Innkeeper" has no more steps.' });
    expect(line()).toHaveTextContent('"The Innkeeper" has no more steps.');
    expect(screen.queryByRole('button', { name: 'Next step' })).not.toBeInTheDocument();
  });
});
