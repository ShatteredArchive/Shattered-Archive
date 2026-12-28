import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { ApiResult, LoadedArea, SearchHit, SearchResult, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import MapRoomSearch, { SEARCH_WAIT_MS } from './MapRoomSearch';

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'Algoron', areas: 2, rooms: 4 }],
  areas: [
    { id: 'town', name: 'Old Town', continentId: 'c1', rooms: 3 },
    { id: 'wood', name: 'Dark Wood', continentId: 'c1', rooms: 1 },
  ],
};
const hit = (roomId: string, areaId: string, title: string): SearchHit => ({ roomId, title, areaId, areaName: areaId, subzoneId: 'main' });
const HITS = [hit('r1', 'town', 'Mill Road'), hit('r2', 'town', 'Mill Road'), hit('w1', 'wood', 'Wood Road')];
const town = { id: 'town', name: 'Old Town' } as unknown as LoadedArea;

type SearchFn = (q: string, signal: AbortSignal, offset?: number) => Promise<ApiResult<SearchResult>>;
const answering = (results: SearchHit[]): SearchFn => async (q) => ({
  ok: true,
  value: { versionId: 'v1', q, total: results.length, results, nextOffset: null },
});

function fakeApi(parts: { search?: SearchFn; index?: ApiResult<WorldMapIndex>; area?: ApiResult<LoadedArea> } = {}) {
  return {
    getIndex: jest.fn(async () => parts.index ?? ({ ok: true, value: index } as const)),
    search: jest.fn(parts.search ?? answering(HITS)),
    getArea: jest.fn(async () => parts.area ?? ({ ok: true, value: town } as const)),
  } as unknown as WorldMapApi & { search: jest.Mock; getArea: jest.Mock };
}

const onPick = jest.fn();
const onClose = jest.fn();
const open = async (api = fakeApi(), visible: ReadonlySet<string> | null = null) => {
  const view = render(<MapRoomSearch api={api} visible={visible} onPick={onPick} onClose={onClose} />);
  await act(async () => undefined);
  return { ...view, api };
};
const status = () => screen.getByRole('status').textContent;
const type = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Find a room, area or continent' }), { target: { value } });
const wait = () => act(async () => void jest.advanceTimersByTime(SEARCH_WAIT_MS));
const press = async (name: string) => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name })));
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

describe('MapRoomSearch', () => {
  it('asks nothing for a query that is too short, and only once typing stops', async () => {
    const { api } = await open();
    expect(status()).toMatch(/at least 2/);
    type('r');
    await wait();
    expect(api.search).not.toHaveBeenCalled();
    type('ro');
    type('road');
    expect(status()).toBe('Searching…');
    await wait();
    expect(api.search.mock.calls.map((c) => c[0])).toEqual(['road']);
  });

  it('lists the matches by continent and area with counts', async () => {
    await open();
    type('road');
    await wait();
    expect(status()).toBe('3 rooms in 2 areas.');
    expect(screen.getByRole('region', { name: 'Algoron' })).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      '×',
      'Dark Wood (1)',
      'Wood Road',
      'Old Town (2)',
      'Mill Road (1 of 2)',
      'Mill Road (2 of 2)',
    ]);
  });

  it('hands over the loaded area with every match, or with the one room chosen', async () => {
    const { api } = await open();
    type('road');
    await wait();
    await press('Old Town (2)');
    expect(onPick).toHaveBeenLastCalledWith({ area: town, ids: ['r1', 'r2'], roomId: '', q: 'road' });
    await press('Mill Road (2 of 2)');
    expect(onPick).toHaveBeenLastCalledWith({ area: town, ids: ['r1', 'r2'], roomId: 'r2', q: 'road' });
    expect(api.getArea).toHaveBeenCalledWith('town', expect.anything());
  });

  it('says when the chosen area cannot be loaded', async () => {
    await open(fakeApi({ area: { ok: false, error: { kind: 'offline' } } }));
    type('road');
    await wait();
    await press('Old Town (2)');
    expect(screen.getByText('That area could not be loaded.')).toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('opens only the last area chosen when an earlier, slower load finishes after it', async () => {
    const loads: ((r: ApiResult<LoadedArea>) => void)[] = [];
    const api = fakeApi();
    api.getArea.mockImplementation(() => new Promise((resolve) => loads.push(resolve)));
    await open(api);
    type('road');
    await wait();
    await press('Old Town (2)');
    await press('Wood Road');
    const wood = { id: 'wood', name: 'Dark Wood' } as unknown as LoadedArea;
    await act(async () => loads[1]({ ok: true, value: wood }));
    await act(async () => loads[0]({ ok: true, value: town }));
    expect(onPick.mock.calls).toEqual([[{ area: wood, ids: ['w1'], roomId: 'w1', q: 'road' }]]);
    expect(screen.queryByText('That area could not be loaded.')).not.toBeInTheDocument();
  });

  it('ignores a list of areas that arrives from a map it no longer reads', async () => {
    let late: (r: ApiResult<WorldMapIndex>) => void = () => undefined;
    const first = fakeApi();
    (first.getIndex as jest.Mock).mockImplementation(() => new Promise((resolve) => (late = resolve)));
    const view = await open(first);
    view.rerender(<MapRoomSearch api={fakeApi()} visible={null} onPick={onPick} onClose={onClose} />);
    await act(async () => undefined);
    await act(async () => late({ ok: false, error: { kind: 'offline' } }));
    type('road');
    await wait();
    expect(status()).toBe('3 rooms in 2 areas.');
  });

  it('with fog of war lists only the visited rooms and says so', async () => {
    await open(fakeApi(), new Set(['w1']));
    type('road');
    await wait();
    expect(status()).toBe('1 room in 1 area. Only rooms you have visited are listed.');
    expect(screen.queryByText('Old Town (2)')).not.toBeInTheDocument();
  });

  it('does not search again when a visit is recorded, and does when fog is switched', async () => {
    const api = fakeApi();
    const view = await open(api, new Set(['w1']));
    type('road');
    await wait();
    view.rerender(<MapRoomSearch api={api} visible={new Set(['w1', 'r1'])} onPick={onPick} onClose={onClose} />);
    await wait();
    expect(api.search).toHaveBeenCalledTimes(1);
    view.rerender(<MapRoomSearch api={api} visible={null} onPick={onPick} onClose={onClose} />);
    expect(status()).toBe('Searching…');
    await wait();
    expect(api.search).toHaveBeenCalledTimes(2);
    expect(status()).toBe('3 rooms in 2 areas.');
  });

  it.each([
    ['nothing matches', null, 'No room on the map has that in its name.'],
    ['nothing visited matches', new Set<string>(), 'No room you have visited has that in its name.'],
  ])('says when %s', async (_n, visible, text) => {
    await open(fakeApi({ search: answering([]) }), visible);
    type('road');
    await wait();
    expect(status()).toBe(text);
  });

  it('says when not every match is listed', async () => {
    const lots = Array.from({ length: 501 }, (_, i) => hit(`r${i}`, 'town', 'Road'));
    await open(fakeApi({ search: answering(lots) }));
    type('road');
    await wait();
    expect(status()).toBe('500 rooms in 1 area. Not every match is listed: type more of the name.');
  });

  it('says when none of the matches looked through was visited', async () => {
    const search: SearchFn = async (q, _s, offset = 0) => ({
      ok: true,
      value: { versionId: 'v1', q, total: 9999, results: [hit(`r${offset}`, 'town', 'Road')], nextOffset: offset + 100 },
    });
    await open(fakeApi({ search }), new Set(['other']));
    type('road');
    await wait();
    expect(status()).toBe('No room you have visited was among the matches looked through: type more of the name.');
  });

  it('says why a search or the area list failed', async () => {
    const first = await open(fakeApi({ search: async () => ({ ok: false, error: { kind: 'offline' } }) }));
    type('road');
    await wait();
    expect(status()).toBe('The map is offline.');
    first.unmount();
    await open(fakeApi({ index: { ok: false, error: { kind: 'offline' } } }));
    type('road');
    await wait();
    expect(status()).toBe('The list of areas could not be loaded.');
  });

  it('shows only the newest answer and aborts the older request', async () => {
    const waiting: ((r: ApiResult<SearchResult>) => void)[] = [];
    const signals: AbortSignal[] = [];
    const search: SearchFn = (_q, signal) => {
      signals.push(signal);
      return new Promise((resolve) => waiting.push(resolve));
    };
    await open(fakeApi({ search }));
    type('old');
    await wait();
    type('new');
    await wait();
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
    const one = (id: string): ApiResult<SearchResult> => ({
      ok: true,
      value: { versionId: 'v1', q: 'x', total: 1, results: [hit(id, 'wood', id)], nextOffset: null },
    });
    await act(async () => waiting[1](one('newest')));
    await act(async () => waiting[0](one('stale')));
    expect(screen.getByRole('button', { name: 'newest' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'stale' })).not.toBeInTheDocument();
  });

  it('closes with its button and stops what it was doing when it goes', async () => {
    const signals: AbortSignal[] = [];
    const view = await open(
      fakeApi({
        search: (_q, signal) => {
          signals.push(signal);
          return new Promise(() => undefined);
        },
      }),
    );
    type('road');
    await wait();
    fireEvent.click(screen.getByRole('button', { name: 'Close the room search' }));
    expect(onClose).toHaveBeenCalled();
    view.unmount();
    expect(signals[0].aborted).toBe(true);
  });
});

describe('MapRoomSearch: going there', () => {
  const onGo = jest.fn();
  const openGo = async (api = fakeApi()) => {
    const view = render(<MapRoomSearch api={api} visible={null} onPick={onPick} onGo={onGo} onClose={onClose} />);
    await act(async () => undefined);
    return { ...view, api };
  };

  it('offers no Go button when the window cannot take a destination', async () => {
    await open();
    type('road');
    await wait();
    expect(screen.queryByRole('button', { name: /^Go to/ })).not.toBeInTheDocument();
  });

  it('goes to one match, or to every match held for the area, without asking the site for anything more', async () => {
    const { api } = await openGo();
    type('road');
    await wait();
    const asked = api.search.mock.calls.length;
    await press('Go to Mill Road (2 of 2)');
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: ['r2'], areaId: 'town', label: 'Mill Road (2 of 2)', source: 'search' });
    await press('Go to the 2 matches in Old Town');
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: ['r1', 'r2'], areaId: 'town', label: 'Old Town', source: 'search' });
    expect(api.search.mock.calls.length).toBe(asked);
    expect(api.getArea).not.toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it('goes to a match that sat on the second page of the site’s answer (the destination is built from every match held)', async () => {
    const pages: Record<number, SearchResult> = {
      0: { versionId: 'v1', q: 'road', total: 2, results: [hit('r1', 'town', 'Mill Road')], nextOffset: 1 },
      1: { versionId: 'v1', q: 'road', total: 2, results: [hit('r2', 'town', 'Mill Road')], nextOffset: null },
    };
    const api = fakeApi({ search: async (_q, _signal, offset = 0) => ({ ok: true, value: pages[offset] }) });
    await openGo(api);
    type('road');
    await wait();
    expect(api.search).toHaveBeenCalledTimes(2);
    await press('Go to Mill Road (2 of 2)');
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: ['r2'], areaId: 'town', label: 'Mill Road (2 of 2)', source: 'search' });
    await press('Go to the 2 matches in Old Town');
    expect(onGo.mock.calls.at(-1)?.[0].roomIds).toEqual(['r1', 'r2']);
  });
});

describe('MapRoomSearch: places by name', () => {
  const placed: WorldMapIndex = {
    ...index,
    areas: [
      { id: 'town', name: 'Old Town', continentId: 'c1', rooms: 3, subzones: [{ id: 'mill', name: 'Old Mill', rooms: 1 }] },
      { id: 'wood', name: 'Dark Wood', continentId: 'c1', rooms: 1 },
    ],
  };
  const room = (id: string) => ({ id, title: 'Mill Road' });
  const whole = {
    id: 'town',
    name: 'Old Town',
    map: {
      continents: [
        {
          areas: [
            {
              subzones: [
                { id: 'main', name: 'Main', rooms: [room('r1')] },
                { id: 'mill', name: 'Old Mill', rooms: [room('r2')] },
              ],
            },
          ],
        },
      ],
    },
  } as unknown as LoadedArea;
  const onGo = jest.fn();
  const openPlaces = async (parts: Parameters<typeof fakeApi>[0] = {}, visible: ReadonlySet<string> | null = null) => {
    const api = fakeApi({ index: { ok: true, value: placed }, area: { ok: true, value: whole }, search: answering([]), ...parts });
    render(<MapRoomSearch api={api} visible={visible} onPick={onPick} onGo={onGo} onClose={onClose} />);
    await act(async () => undefined);
    return api;
  };
  const places = () => within(screen.getByRole('region', { name: 'Places' }));
  const rows = () => places().getAllByRole('listitem').map((li) => li.textContent);

  it('lists matching places with what each is, a part with its area, before any room answers', async () => {
    await openPlaces();
    type('old');
    expect(rows()).toEqual(['Old TownareaGo', 'Old Mill (Old Town)part of an areaGo']);
    type('algo');
    expect(rows()).toEqual(['AlgoroncontinentGo']);
    type('a');
    expect(screen.queryByRole('region', { name: 'Places' })).not.toBeInTheDocument();
  });

  it('lists them with fog of war on, though no room is', async () => {
    await openPlaces({ search: answering(HITS) }, new Set());
    type('old');
    await wait();
    expect(status()).toBe('No room you have visited has that in its name.');
    expect(rows()).toHaveLength(2);
  });

  it('goes to a continent with nothing loaded, to an area with every room, and to a part with its rooms', async () => {
    const api = await openPlaces();
    type('algo');
    await press('Go to Algoron');
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: [], continentId: 'c1', label: 'Algoron', source: 'area' });
    expect(api.getArea).not.toHaveBeenCalled();
    type('old');
    await press('Go to Old Town');
    expect(api.getArea).toHaveBeenLastCalledWith('town', expect.anything());
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: ['r1', 'r2'], areaId: 'town', label: 'Old Town', source: 'area' });
    await press('Go to Old Mill (Old Town)');
    expect(onGo).toHaveBeenLastCalledWith({ roomIds: ['r2'], areaId: 'town', label: 'Old Mill (Old Town)', source: 'area' });
  });

  it('sets nothing and says why when the area will not load, or has no such room', async () => {
    await openPlaces({ area: { ok: false, error: { kind: 'offline' } } });
    type('old');
    await press('Go to Old Town');
    expect(screen.getByText('That area could not be loaded.')).toBeInTheDocument();
    expect(onGo).not.toHaveBeenCalled();
  });

  it('says a part has no room when the loaded area does not hold it', async () => {
    await openPlaces({ area: { ok: true, value: { ...whole, map: { continents: [] } } as unknown as LoadedArea } });
    type('mill');
    await press('Go to Old Mill (Old Town)');
    expect(screen.getByText('That area has no room to go to.')).toBeInTheDocument();
    expect(onGo).not.toHaveBeenCalled();
  });

  it('counts the places it does not list', async () => {
    const areas = Array.from({ length: 22 }, (_, i) => ({ id: `a${i}`, name: `Wood ${i}`, continentId: 'c1', rooms: 1 }));
    await openPlaces({ index: { ok: true, value: { ...placed, areas } } });
    type('wood');
    expect(rows()).toHaveLength(20);
    expect(places().getByText('2 more: type more of the name.')).toBeInTheDocument();
  });

  it('offers no places when the window cannot take a destination', async () => {
    await open(fakeApi({ index: { ok: true, value: placed } }));
    type('old');
    expect(screen.queryByRole('region', { name: 'Places' })).not.toBeInTheDocument();
  });
});
