// The area list: choosing an area to look at, and Go to an area (the area is loaded, then handed over whole so every room can be a goal).
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ApiResult, LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import MapAreaPicker from './MapAreaPicker';

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'Algoron', areas: 2, rooms: 4 }],
  areas: [
    { id: 'town', name: 'Old Town', continentId: 'c1', rooms: 3, subzones: [{ id: 'mill', name: 'The Mill', rooms: 2 }] },
    { id: 'wood', name: 'Dark Wood', continentId: 'c1', rooms: 1 },
  ],
};
const loaded = (id: string) => ({ id, name: id }) as unknown as LoadedArea;

function fakeApi(area: (id: string) => ApiResult<LoadedArea> = (id) => ({ ok: true, value: loaded(id) })) {
  return {
    getIndex: jest.fn(async () => ({ ok: true, value: index })),
    getArea: jest.fn(async (id: string) => area(id)),
  } as unknown as WorldMapApi & { getArea: jest.Mock };
}

const onPick = jest.fn();
const onGo = jest.fn();
const onClose = jest.fn();
const onGoContinent = jest.fn();
const onGoSubArea = jest.fn();
async function open(api = fakeApi(), withGo = true) {
  render(
    <MapAreaPicker
      api={api}
      currentId={null}
      view="list"
      onView={() => undefined}
      onPick={onPick}
      onGo={withGo ? onGo : undefined}
      onGoContinent={withGo ? onGoContinent : undefined}
      onGoSubArea={withGo ? onGoSubArea : undefined}
      onClose={onClose}
    />,
  );
  await act(async () => undefined);
  return api;
}
const press = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};

beforeEach(() => jest.clearAllMocks());

describe('MapAreaPicker: going to an area', () => {
  it('loads the area and hands it over whole to go there, and does not open it for looking', async () => {
    const api = await open();
    await press('Go to Dark Wood');
    expect(api.getArea).toHaveBeenCalledWith('wood', expect.anything());
    expect(onGo).toHaveBeenCalledWith(loaded('wood'));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('still opens an area for looking when its name is pressed', async () => {
    await open();
    await press('Old Town');
    expect(onPick).toHaveBeenCalledWith(loaded('town'));
    expect(onGo).not.toHaveBeenCalled();
  });

  it('offers no Go when the window cannot take a destination', async () => {
    await open(fakeApi(), false);
    expect(screen.queryByRole('button', { name: /^Go to/ })).not.toBeInTheDocument();
  });

  it('says the area could not be loaded, and goes nowhere, when the site will not give it', async () => {
    await open(fakeApi(() => ({ ok: false, error: { kind: 'offline' } })));
    await press('Go to Old Town');
    expect(screen.getByText('That area could not be loaded.')).toBeInTheDocument();
    expect(onGo).not.toHaveBeenCalled();
  });
});

describe('MapAreaPicker: going to a continent or a part of an area', () => {
  it('goes to a continent from its heading without loading any area', async () => {
    const api = await open();
    await press('Go to Algoron');
    expect(onGoContinent).toHaveBeenCalledWith({ id: 'c1', name: 'Algoron' });
    expect(api.getArea).not.toHaveBeenCalled();
  });

  it('lists a part under its area and goes to it with the area loaded, named with its area', async () => {
    const api = await open();
    expect(within(screen.getByRole('list', { name: 'Parts of Old Town' })).getByRole('button', { name: 'The Mill' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Parts of Dark Wood' })).not.toBeInTheDocument();
    await press('Go to The Mill (Old Town)');
    expect(api.getArea).toHaveBeenCalledWith('town', expect.anything());
    expect(onGoSubArea).toHaveBeenCalledWith(loaded('town'), 'mill');
    expect(onPick).not.toHaveBeenCalled();
  });

  it('opens the area for looking when a part is pressed by name', async () => {
    await open();
    await press('The Mill');
    expect(onPick).toHaveBeenCalledWith(loaded('town'));
    expect(onGoSubArea).not.toHaveBeenCalled();
  });

  it('goes nowhere and says so when the area of a part cannot be loaded', async () => {
    await open(fakeApi(() => ({ ok: false, error: { kind: 'offline' } })));
    await press('Go to The Mill (Old Town)');
    expect(screen.getByText('That area could not be loaded.')).toBeInTheDocument();
    expect(onGoSubArea).not.toHaveBeenCalled();
  });

  it('drops an area still on its way when a continent is chosen after it', async () => {
    const api = fakeApi();
    let arrive: (result: ApiResult<LoadedArea>) => void = () => undefined;
    api.getArea.mockImplementation(() => new Promise((resolve) => (arrive = resolve)));
    await open(api);
    await press('Go to Dark Wood');
    await press('Go to Algoron');
    await act(async () => arrive({ ok: true, value: loaded('wood') }));
    expect(onGoContinent).toHaveBeenCalledTimes(1);
    expect(onGo).not.toHaveBeenCalled();
  });
});
