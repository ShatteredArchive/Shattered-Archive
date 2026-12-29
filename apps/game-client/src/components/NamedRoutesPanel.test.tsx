// "My routes": saving the route shown, recording, following, and editing what is saved. Nothing is sent to the game.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { ListenEvent } from '../features/event-emitter/event-dispatcher';
import type { ApiResult, LoadedArea, WorldMapApi } from '../features/worldmap/api';
import { createNamedRouteRecorder } from '../features/worldmap/route/namedRouteRecorder';
import { createNamedRouteStore, type NamedRouteStore } from '../features/worldmap/route/namedRoutes';
import type { Location } from '../features/worldmap/session';
import NamedRoutesPanel, { type NamedRoutesPanelProps } from './NamedRoutesPanel';

const area = (ids: string[]): LoadedArea => ({
  id: 'town',
  name: 'Town',
  continentId: 'c1',
  versionId: 'v1',
  credits: [],
  map: {
    version: 1,
    continents: [{ id: 'c1', name: 'M', areas: [{ id: 'town', name: 'Town', placement: null, subzones: [{ id: 's', name: 'S', kind: 'consistent', rooms: ids.map((id) => ({ id, title: `Room ${id}`, exits: {}, sources: [{ kind: 'walked' as const }] })) }] }] }],
    links: [],
  },
});
const api = (result: () => ApiResult<LoadedArea> = () => ({ ok: true, value: area(['r1', 'r2', 'r3']) })): WorldMapApi =>
  ({ getArea: async () => result() }) as unknown as WorldMapApi;

function position() {
  const listeners = new Set<(location: Location, scope: undefined) => void>();
  const at = (room: string): Location => ({ status: 'located', area: { id: 'town' }, roomIds: [room], sure: true }) as unknown as Location;
  return {
    get: () => ({ phase: 'done', title: 't', location: at('r1') }) as const,
    onPlaced: (listener: (location: Location, scope: undefined) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    walk: (room: string) => act(() => listeners.forEach((l) => l(at(room), undefined))),
  };
}

let store: NamedRouteStore;
beforeEach(() => {
  let n = 0;
  store = createNamedRouteStore(memoryKvStore(), () => ((n += 1) * 0.0371) % 1);
});

async function open(props: Partial<NamedRoutesPanelProps> = {}, here = position()) {
  const handlers = { onFollow: jest.fn(), onMode: jest.fn(), onClose: jest.fn() };
  const all: NamedRoutesPanelProps = { api: api(), store, recorder: createNamedRouteRecorder(here), world: { id: 'dsl', label: '' }, shown: null, mode: 'exact', ...handlers, ...props };
  const view = render(<NamedRoutesPanel {...all} />);
  await act(async () => undefined);
  return { ...view, ...handlers, here };
}
const press = async (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saved = () => within(screen.getByRole('list', { name: 'Saved routes' }));
const shown = { rooms: ['r1', 'r2', 'r3'], areaIds: ['town'] };

describe('NamedRoutesPanel', () => {
  it('saves the route shown under the name typed, follows it as the mode says, and sends nothing', async () => {
    const sent: unknown[] = [];
    const off = ListenEvent('shatteredarchive:send-command', (p) => sent.push(p), { key: 'routes-test' });
    const view = await open({ shown });
    await press('Save the route shown');
    expect(screen.getByRole('alert')).toHaveTextContent('needs a name');
    type('Name', 'Home run');
    await press('Save the route shown');
    expect(saved().getByRole('listitem')).toHaveTextContent('Home run: 3 rooms');
    await press('Follow Home run');
    expect(view.onFollow).toHaveBeenCalledWith(expect.objectContaining({ via: ['r1', 'r2', 'r3'], exact: true, source: 'named' }));
    fireEvent.click(screen.getByLabelText('Any way through its marked rooms'));
    expect(view.onMode).toHaveBeenCalledWith('waypoints');
    view.rerender(<NamedRoutesPanel api={api()} store={store} recorder={createNamedRouteRecorder(view.here)} world={{ id: 'dsl', label: 'x' }} shown={null} mode="waypoints" onMode={view.onMode} onFollow={view.onFollow} onClose={view.onClose} />);
    await act(async () => void fireEvent.click(screen.getByLabelText('Exactly the saved steps')));
    expect(view.onMode).toHaveBeenCalledWith('exact');
    expect(sent).toEqual([]);
    off();
  });

  it('marks a waypoint, renames and deletes', async () => {
    await store.add('dsl', { name: 'Home run', rooms: ['r1', 'r2', 'r3'], waypoints: [], areaIds: ['town'] });
    const view = await open({ mode: 'waypoints' });
    await press('Edit Home run');
    await act(async () => void fireEvent.click(screen.getByLabelText('Room r2')));
    expect((await store.list('dsl'))[0].waypoints).toEqual(['r2']);
    await press('Follow Home run');
    expect(view.onFollow).toHaveBeenCalledWith(expect.objectContaining({ via: ['r1', 'r2', 'r3'], exact: false }));
    await act(async () => void fireEvent.click(screen.getByLabelText('Room r2')));
    expect((await store.list('dsl'))[0].waypoints).toEqual([]);
    type('New name', 'Away');
    await press('Rename');
    expect((await store.list('dsl'))[0].name).toBe('Away');
    await press('Edit Away');
    expect(screen.queryByLabelText('New name')).toBeNull();
    await press('Delete Away');
    expect(screen.getByText('No routes yet.')).toBeInTheDocument();
  });

  it('records a walk and saves it, or discards it', async () => {
    const view = await open();
    await press('Record a walk');
    view.here.walk('r2');
    expect(screen.getByRole('status')).toHaveTextContent('Recording: 2 rooms.');
    await press('Stop recording');
    type('Name', 'Walked');
    await press('Save the walk of 2 rooms');
    expect((await store.list('dsl'))[0]).toMatchObject({ name: 'Walked', rooms: ['r1', 'r2'] });
    await press('Record a walk');
    view.here.walk('r3');
    await press('Stop recording');
    await press('Discard it');
    expect(screen.queryByRole('button', { name: /Save the walk/ })).toBeNull();
  });

  it('records a saved route again, keeping its name, its published id and the marks still on it', async () => {
    await store.add('dsl', { name: 'Home run', rooms: ['r1', 'r2', 'r3'], waypoints: ['r2', 'r3'], areaIds: ['town'], publishedId: 'p1' });
    const view = await open();
    await press('Edit Home run');
    await press('Record again from here');
    view.here.walk('r3');
    expect(screen.getByRole('status')).toHaveTextContent('Recording “Home run” again: 2 rooms.');
    await press('Stop recording');
    await press('Replace “Home run” with the walk');
    expect((await store.list('dsl'))[0]).toMatchObject({ name: 'Home run', rooms: ['r1', 'r3'], waypoints: ['r3'], publishedId: 'p1' });
  });

  it('marks a route whose rooms are gone, but not when its area only cannot be read', async () => {
    await store.add('dsl', { name: 'Old', rooms: ['r1', 'gone'], waypoints: [], areaIds: ['town'] });
    const first = await open();
    expect(saved().getByRole('listitem')).toHaveTextContent('some of its rooms are not on the map');
    await press('Edit Old');
    expect(screen.getByLabelText('a room not on the map')).toBeInTheDocument();
    first.unmount();
    await open({ api: api(() => ({ ok: false, error: { kind: 'offline' } })) });
    expect(saved().getByRole('listitem')).not.toHaveTextContent('not on the map');
  });

  it('closes and gives the keyboard back, dropping late answers', async () => {
    const input = document.createElement('input');
    input.id = 'game-command-input';
    document.body.append(input);
    let answer: (v: ApiResult<LoadedArea>) => void = () => undefined;
    await store.add('dsl', { name: 'Slow', rooms: ['r1', 'r2'], waypoints: [], areaIds: ['town'] });
    const view = await open({ api: { getArea: () => new Promise<ApiResult<LoadedArea>>((r) => (answer = r)) } as unknown as WorldMapApi });
    await press('Close');
    expect(view.onClose).toHaveBeenCalled();
    view.unmount();
    await act(async () => answer({ ok: true, value: area([]) }));
    expect(input).toHaveFocus();
    input.remove();
  });
});

describe('NamedRoutesPanel: shared routes', () => {
  const published = { id: 'rt-9', name: 'Across town', rooms: ['r1', 'r3'], waypoints: [], areaIds: ['town'] };
  const withShared = (): WorldMapApi => ({ ...api(), getRoutes: async () => ({ ok: true, value: [published] }) }) as unknown as WorldMapApi;

  it('follows a published route, and copies it as one’s own marked as a correction of it', async () => {
    const view = await open({ api: withShared() });
    await press('Follow Across town');
    expect(view.onFollow).toHaveBeenCalledWith(expect.objectContaining({ via: ['r1', 'r3'], source: 'named' }));
    await press('Copy Across town to my routes');
    expect(await store.list('dsl')).toEqual([expect.objectContaining({ name: 'Across town', publishedId: 'rt-9' })]);
    await press('Copy Across town to my routes');
    expect(screen.getByRole('alert')).toHaveTextContent('already have a route');
  });
});
