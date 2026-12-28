// The map window's list of areas, its legend and its tip card.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MARK_IDS, type MarkId } from '@shatteredarchive/shattered-maps-core';
import type { ApiResult, LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import { groupAreas } from '../features/worldmap/areaGroups';
import MapAreaPicker from './MapAreaPicker';
import MapLegend from './MapLegend';
import MapTutorialCard from './MapTutorialCard';

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [
    { id: 'z', name: 'Zandar', areas: 1, rooms: 1 },
    { id: 'a', name: 'algoron', areas: 3, rooms: 3 },
    { id: 'e', name: 'Empty Land', areas: 0, rooms: 0 },
  ],
  areas: [
    { id: 'z1', name: 'Sand Flats', continentId: 'z', rooms: 1 },
    { id: 'a2', name: 'Old Town', continentId: 'a', rooms: 1 },
    { id: 'a1', name: 'Dark Forest', continentId: 'a', rooms: 1 },
    { id: 'a3', name: 'ancient Ruin', continentId: 'a', rooms: 1 },
  ],
};

const ok = <T,>(value: T): ApiResult<T> => ({ ok: true, value });
const failed: ApiResult<never> = { ok: false, error: { kind: 'offline' } };

function api(parts: Partial<WorldMapApi> = {}): WorldMapApi {
  return {
    checkFresh: jest.fn(async () => undefined),
    getIndex: jest.fn(async () => ok(index)),
    getArea: jest.fn(async (id: string) => ok({ id } as unknown as LoadedArea)),
    search: jest.fn(),
    getRoomArea: jest.fn(),
    ...parts,
  } as unknown as WorldMapApi;
}

const settle = () => act(async () => undefined);
const names = (group: HTMLElement) => within(group).getAllByRole('button').map((b) => b.textContent);

describe('groupAreas', () => {
  it('gives each area its parts by name, and keeps an area whose part matches the filter', () => {
    const parted = {
      ...index,
      areas: index.areas.map((area) =>
        area.id === 'a1'
          ? {
              ...area,
              subzones: [
                { id: 's2', name: 'Old Mill', rooms: 1 },
                { id: 's1', name: 'Gnome Factory', rooms: 2 },
              ],
            }
          : area,
      ),
    };
    const [group, ...rest] = groupAreas(parted, 'factory');
    expect(rest).toEqual([]);
    expect(group.areas.map((a) => [a.id, a.subzones])).toEqual([
      ['a1', [{ id: 's1', name: 'Gnome Factory' }, { id: 's2', name: 'Old Mill' }]],
    ]);
  });

  it('orders continents and their areas by name, ignoring case, and leaves out a continent with none', () => {
    expect(groupAreas(index, '').map((g) => [g.name, g.areas.map((a) => a.name)])).toEqual([
      ['algoron', ['ancient Ruin', 'Dark Forest', 'Old Town']],
      ['Zandar', ['Sand Flats']],
    ]);
  });

  it('keeps the areas whose name holds the filter, or all of a continent whose name does', () => {
    expect(groupAreas(index, '  FOREST ').map((g) => g.areas.map((a) => a.id))).toEqual([['a1']]);
    expect(groupAreas(index, 'zand').map((g) => g.areas.map((a) => a.id))).toEqual([['z1']]);
    expect(groupAreas(index, 'nothing like it')).toEqual([]);
  });
});

describe('MapAreaPicker', () => {
  it('lists the areas, marks the one shown, narrows as you type and hands over the chosen one', async () => {
    const onPick = jest.fn();
    const client = api();
    render(<MapAreaPicker api={client} currentId="a2" view="list" onView={() => undefined} onPick={onPick} onClose={() => undefined} />);
    expect(screen.getByText('Loading the areas…')).toBeInTheDocument();
    await settle();
    expect(names(screen.getByRole('region', { name: 'algoron' }))).toEqual(['ancient Ruin', 'Dark Forest', 'Old Town']);
    expect(screen.getByRole('button', { name: 'Old Town' })).toHaveAttribute('aria-current', 'true');
    fireEvent.change(screen.getByLabelText('Find an area'), { target: { value: 'sand' } });
    expect(screen.queryByRole('button', { name: 'Old Town' })).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Sand Flats' })));
    expect(client.getArea).toHaveBeenCalledWith('z1', expect.anything());
    expect(onPick).toHaveBeenCalledWith({ id: 'z1' });
    fireEvent.change(screen.getByLabelText('Find an area'), { target: { value: 'qqq' } });
    expect(screen.getByText('No area matches.')).toBeInTheDocument();
  });

  it('says so when the list or an area cannot be loaded', async () => {
    const first = render(<MapAreaPicker api={api({ getIndex: jest.fn(async () => failed) })} currentId={null} view="list" onView={() => undefined} onPick={jest.fn()} onClose={() => undefined} />);
    await settle();
    expect(screen.getByText('The list of areas could not be loaded.')).toBeInTheDocument();
    first.unmount();
    const onPick = jest.fn();
    render(<MapAreaPicker api={api({ getArea: jest.fn(async () => failed) })} currentId={null} view="list" onView={() => undefined} onPick={onPick} onClose={() => undefined} />);
    await settle();
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Old Town' })));
    expect(screen.getByText('That area could not be loaded.')).toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('hands over only the last of two quick choices, and nothing once it is closed', async () => {
    const answers: ((r: ApiResult<LoadedArea>) => void)[] = [];
    const getArea = jest.fn(() => new Promise<ApiResult<LoadedArea>>((resolve) => answers.push(resolve)));
    const onPick = jest.fn();
    const view = render(<MapAreaPicker api={api({ getArea })} currentId={null} view="list" onView={() => undefined} onPick={onPick} onClose={() => undefined} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Old Town' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dark Forest' }));
    await act(async () => answers[0](ok({ id: 'a2' } as unknown as LoadedArea)));
    expect(onPick).not.toHaveBeenCalled();
    view.unmount();
    await act(async () => answers[1](ok({ id: 'a1' } as unknown as LoadedArea)));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('ignores a list that arrives after it was closed, and closes from its button', async () => {
    let answer: (r: ApiResult<WorldMapIndex>) => void = () => undefined;
    const getIndex = jest.fn(() => new Promise<ApiResult<WorldMapIndex>>((resolve) => (answer = resolve)));
    const onClose = jest.fn();
    const view = render(<MapAreaPicker api={api({ getIndex })} currentId={null} view="list" onView={() => undefined} onPick={jest.fn()} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close the area list' }));
    expect(onClose).toHaveBeenCalled();
    view.unmount();
    await act(async () => answer(ok(index)));
  });
});

describe('MapLegend', () => {
  it('names the lines, the exit marks, the doors, the player’s marks and the terrains, and closes', () => {
    const onClose = jest.fn();
    const marks = new Set<MarkId>(MARK_IDS);
    render(<MapLegend onClose={onClose} marks={marks} sectors={['forest']} overlays={['route', 'goal', 'dim', 'you', 'selected']} />);
    for (const text of ['Walked both ways', 'Door', 'Locked door', 'Stairs up and down', 'Where you are (smaller is surer)', 'Forest']) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Close the legend' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('MapLegend: only what is on the screen', () => {
  const rowTexts = (): string[] => screen.queryAllByRole('definition').map((el) => el.textContent ?? '');
  const groupNames = (): string[] => screen.queryAllByRole('region').map((el) => el.getAttribute('aria-label') ?? '');

  it('lists a row for each mark the picture has and no other (E1, E17)', () => {
    render(<MapLegend onClose={jest.fn()} marks={new Set<MarkId>(['walked', 'door'])} sectors={[]} overlays={[]} />);
    expect(rowTexts()).toEqual(['Walked both ways', 'Door']);
    expect(groupNames()).toEqual(['Lines', 'Exits']);
  });

  it('has a key for ten of the renderer’s marks and none for the rest, whatever the picture has (E17)', () => {
    // beyond, one-way, pill, maze and arealink are in MARK_IDS but this legend has never explained them
    const all = new Set<MarkId>(MARK_IDS);
    render(<MapLegend onClose={jest.fn()} marks={all} sectors={[]} overlays={[]} />);
    expect(rowTexts()).toEqual([
      'Walked both ways',
      'On the map, not confirmed',
      'Seen to lead two places',
      'Does not lead straight on',
      'Lands far away',
      'Nobody has followed it',
      'Leaves the area (the arrow points the way)',
      'Stairs up and down',
      'Door',
      'Locked door',
    ]);
  });

  it('lists the window’s own marks only while they are drawn, in their own groups (E11)', () => {
    const view = render(<MapLegend onClose={jest.fn()} marks={new Set()} sectors={[]} overlays={['route', 'dim']} />);
    expect(rowTexts()).toEqual(['The way to your destination', 'A room off the route is dimmed while a route is shown']);
    expect(groupNames()).toEqual(['Route']);
    view.rerender(<MapLegend onClose={jest.fn()} marks={new Set()} sectors={[]} overlays={['you', 'selected']} />);
    expect(rowTexts()).toEqual(['Where you are (smaller is surer)', 'Your room, outlined']);
    expect(groupNames()).toEqual(['You']);
  });

  it('lists only the terrains the picture uses (E1)', () => {
    render(<MapLegend onClose={jest.fn()} marks={new Set()} sectors={['forest', 'unknown-word']} overlays={[]} />);
    expect(rowTexts()).toEqual(['Forest']);
    expect(groupNames()).toEqual(['Terrain']);
  });

  it('keeps its title and close button with nothing to explain, and follows a change (E2, E13)', () => {
    const onClose = jest.fn();
    const view = render(<MapLegend onClose={onClose} marks={new Set()} sectors={[]} overlays={[]} />);
    expect(screen.getByText('Legend')).toBeInTheDocument();
    expect(rowTexts()).toEqual([]);
    expect(groupNames()).toEqual([]);
    view.rerender(<MapLegend onClose={onClose} marks={new Set<MarkId>(['stairs'])} sectors={[]} overlays={[]} />);
    expect(rowTexts()).toEqual(['Stairs up and down']);
    fireEvent.click(screen.getByRole('button', { name: 'Close the legend' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('MapTutorialCard', () => {
  it('says what to do and is put away with its button', () => {
    const onDone = jest.fn();
    render(<MapTutorialCard onDone={onDone} />);
    expect(screen.getByRole('note')).toHaveTextContent('Click a room to see where each of its exits leads.');
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(onDone).toHaveBeenCalled();
  });
});
