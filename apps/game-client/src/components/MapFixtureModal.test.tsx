// The fixtures popup of a room: the exact destination picked from lists over the published map and the player's own rooms, add, edit, remove, nothing sent.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import { ListenEvent } from '../features/event-emitter/event-dispatcher';
import type { ApiResult, LoadedArea, WorldMapApi, WorldMapIndex } from '../features/worldmap/api';
import { withLayer } from '../features/worldmap/mine/layeredApi';
import { createLayerStore } from '../features/worldmap/mine/layerStore';
import { createPortalStore, type OwnPortalSpec, type PortalStore } from '../features/worldmap/mine/portalStore';
import MapFixtureModal, { type MapFixtureModalProps } from './MapFixtureModal';

interface R {
  id: string;
  title: string;
  exits?: Record<string, string>;
}

const area = (id: string, name: string, rooms: R[], typed: string[] = []): LoadedArea => ({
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
        name: 'Mainland',
        areas: [{ id, name, placement: null, subzones: [{ id: `${id}-main`, name: 'Main', kind: 'consistent', rooms: rooms.map((r) => ({ exits: {}, ...r, sources: [{ kind: 'walked' as const }] })) }] }],
      },
    ],
    links: [],
    ...(typed.length ? { typedLinks: typed.map((command, i) => ({ id: `t${i}`, from: 'square', command, to: 'x', state: 'confirmed' as const, confidence: 1, offPage: true, traversals: 1 })) } : {}),
  },
});

const AREAS: Record<string, LoadedArea> = {
  town: area('town', 'Old Town', [{ id: 'square', title: 'Market Square' }], ['enter pool']),
  isles: area('isles', 'The Isles', [
    { id: 'shore', title: 'Isle Shore', exits: { N: 'l1', E: 'l2' } },
    { id: 'cave1', title: 'Dark Cave' },
    { id: 'cave2', title: 'Dark Cave' },
  ]),
};

const index: WorldMapIndex = {
  available: true,
  versionId: 'v1',
  credits: [],
  continents: [{ id: 'c1', name: 'Mainland', areas: 2, rooms: 4 }],
  areas: Object.values(AREAS).map((a) => ({ id: a.id, name: a.name, continentId: 'c1', rooms: 1 })),
};

const published = (parts: Partial<WorldMapApi> = {}): WorldMapApi =>
  ({
    getIndex: async () => ({ ok: true, value: index }),
    getArea: async (id: string): Promise<ApiResult<LoadedArea>> =>
      AREAS[id] ? { ok: true, value: AREAS[id] } : { ok: false, error: { kind: 'http', status: 404, message: 'none' } },
    ...parts,
  }) as unknown as WorldMapApi;

const ROOM = { roomId: 'square', title: 'Market Square', areaId: 'town' };
const spec = (extra: Partial<OwnPortalSpec> = {}): OwnPortalSpec => ({
  keyword: 'mirror',
  from: 'square',
  fromTitle: 'Market Square',
  fromAreaId: 'town',
  to: 'shore',
  toTitle: 'Isle Shore',
  toAreaId: 'isles',
  at: '2026-12-28',
  ...extra,
});

let store: PortalStore;
beforeEach(() => {
  let n = 0;
  store = createPortalStore(memoryKvStore(), () => ((n += 1) * 0.0371) % 1);
});

const open = async (props: Partial<MapFixtureModalProps> = {}) => {
  const view = render(
    <MapFixtureModal api={published()} store={store} world={{ id: 'dsl', label: '' }} room={ROOM} onClose={() => undefined} onAddRoom={() => undefined} {...props} />,
  );
  await act(async () => undefined);
  return view;
};
const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;
const choose = async (label: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(label), { target: { value } }));
const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const options = (label: string) => [...select(label).options].map((o) => o.textContent);
const listed = () => within(screen.getByRole('list', { name: 'Portals in this room' })).getAllByRole('listitem');

describe('MapFixtureModal', () => {
  it('lists the rooms of the chosen area so each can be told apart, and adds a portal to the one picked without sending anything', async () => {
    const sent: unknown[] = [];
    const off = ListenEvent('shatteredarchive:send-command', (p) => sent.push(p), { key: 'fixture-test' });
    await open();
    expect(screen.getByRole('dialog', { name: 'Room fixtures' })).toBeInTheDocument();
    expect(options('Fixture')).toEqual(['Portal']);
    expect(select('Exact room')).toBeDisabled();
    await choose('Comes out in', 'isles');
    expect(options('Exact room')).toEqual(['Choose a room…', 'Dark Cave · Main', 'Dark Cave · Main (2)', 'Isle Shore · Main · exits N, E']);

    await choose('Enter what', 'mirror');
    await choose('Exact room', 'cave2');
    await press('Add portal');
    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]).toHaveTextContent('enter mirror → Dark Cave');
    expect(await store.list('dsl')).toMatchObject([{ from: 'square', fromAreaId: 'town', to: 'cave2', toAreaId: 'isles', command: 'enter mirror' }]);
    expect((screen.getByLabelText('Enter what') as HTMLInputElement).value).toBe('');
    expect(sent).toEqual([]);
    off();
  });

  it("offers the player's own rooms beside the published ones, and never the room the portal is in", async () => {
    const layer = createLayerStore(memoryKvStore());
    await layer.add('dsl', { title: 'My Attic', place: { continentId: 'c1', continent: 'Mainland', areaId: 'town', area: 'Old Town', subzone: 'Roof' }, exits: {}, source: 'manual', at: '2026-12-28' });
    await open({ api: withLayer(published(), layer, 'dsl') });
    await choose('Comes out in', 'town');
    expect(options('Exact room')).toEqual(['Choose a room…', 'My Attic · Roof']);
  });

  it('says what the map already has in the room', async () => {
    await open();
    expect(screen.getByText(/The map already has: enter pool/)).toBeInTheDocument();
  });

  it('edits a portal in place, or leaves it when the edit is cancelled, and removes it', async () => {
    await store.add('dsl', spec());
    await open();
    await press('Edit enter mirror');
    expect((screen.getByLabelText('Enter what') as HTMLInputElement).value).toBe('mirror');
    await waitFor(() => expect(select('Exact room').value).toBe('shore'));
    await press('Cancel the edit');
    expect(select('Comes out in').value).toBe('');

    await press('Edit enter mirror');
    await choose('Enter what', 'looking glass');
    await press('Save changes');
    await waitFor(() => expect(listed()[0]).toHaveTextContent('enter looking glass → Isle Shore'));
    expect(await store.list('dsl')).toHaveLength(1);

    await press('Edit enter looking glass');
    await press('Remove enter looking glass');
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Portals in this room' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Add portal' })).toBeInTheDocument();
    expect(await store.list('dsl')).toEqual([]);
  });

  it('opens the portal asked for, ready to edit, and keeps the edit when the list changes', async () => {
    const added = await store.add('dsl', spec());
    if (!added.ok) throw new Error('setup');
    await open({ editId: added.portal.id });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    await choose('Enter what', 'typed since');
    await act(async () => void (await store.add('dsl', spec({ keyword: 'gate' }))));
    expect((screen.getByLabelText('Enter what') as HTMLInputElement).value).toBe('typed since');
  });

  it.each([
    ['no room was chosen', 'mirror', '', 'Choose the room you come out in.'],
    ['the word could send more than one command', 'a;b', 'shore', 'Type the word you use with "enter"'],
  ])('refuses and says why when %s', async (_name, word, roomId, message) => {
    await open();
    await choose('Enter what', word);
    await choose('Comes out in', 'isles');
    if (roomId) await choose('Exact room', roomId);
    await press('Add portal');
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(await store.list('dsl')).toEqual([]);
  });

  it('says when the areas or an area cannot be read', async () => {
    await open({ api: published({ getIndex: async () => ({ ok: false, error: { kind: 'offline' } }) }) });
    expect(screen.getByRole('alert')).toHaveTextContent('The list of areas could not be read.');
  });

  it('says when the chosen area cannot be read', async () => {
    await open({ api: published({ getArea: async () => ({ ok: false, error: { kind: 'offline' } }) }) });
    await choose('Comes out in', 'isles');
    expect(screen.getByRole('alert')).toHaveTextContent('That area could not be read.');
    expect(select('Exact room')).toBeDisabled();
  });

  it('drops answers that arrive after it has closed or another area was chosen', async () => {
    const waiting: (() => void)[] = [];
    const slow = <T,>(value: T) => new Promise<T>((resolve) => void waiting.push(() => resolve(value)));
    const api = published({
      getIndex: () => slow({ ok: true as const, value: index }),
      getArea: (id: string) => slow({ ok: true as const, value: AREAS[id] }),
    });
    const view = await open({ api });
    view.unmount();
    await act(async () => waiting.splice(0).forEach((answer) => answer()));
    expect(screen.queryByRole('dialog')).toBeNull();

    await open({ api });
    await act(async () => waiting.splice(0).forEach((answer) => answer()));
    await choose('Comes out in', 'town');
    const late = waiting.splice(0);
    await choose('Comes out in', 'isles');
    await act(async () => waiting.splice(0).forEach((answer) => answer()));
    await act(async () => late.forEach((answer) => answer()));
    expect(options('Exact room')).toContain('Isle Shore · Main · exits N, E');
  });

  it("keeps a room's late list out of another room's popup, and says nothing about published portals where there are none", async () => {
    await store.add('dsl', spec());
    await store.add('dsl', spec({ keyword: 'tide', from: 'shore', fromTitle: 'Isle Shore', fromAreaId: 'isles', to: 'square', toTitle: 'Market Square', toAreaId: 'town' }));
    const held: (() => void)[] = [];
    let hold = true;
    const slowStore: PortalStore = {
      ...store,
      list: async (world) => {
        const list = await store.list(world);
        if (hold) await new Promise<void>((resolve) => void held.push(resolve));
        return list;
      },
    };
    const props = { api: published(), store: slowStore, world: { id: 'dsl', label: '' }, onClose: () => undefined, onAddRoom: () => undefined };
    const view = render(<MapFixtureModal {...props} room={ROOM} />);
    await act(async () => undefined);
    hold = false;
    view.rerender(<MapFixtureModal {...props} room={{ roomId: 'shore', title: 'Isle Shore', areaId: 'isles' }} />);
    await act(async () => undefined);
    await act(async () => held.splice(0).forEach((answer) => answer()));
    expect(listed().map((item) => item.textContent)).toEqual([expect.stringContaining('enter tide')]);
    expect(screen.queryByText(/The map already has/)).toBeNull();
  });

  it('removes a portal that is not being edited without disturbing what is typed', async () => {
    await store.add('dsl', spec());
    await open();
    fireEvent.change(screen.getByLabelText('Enter what'), { target: { value: 'fountain' } });
    await press('Remove enter mirror');
    await waitFor(async () => expect(await store.list('dsl')).toEqual([]));
    expect((screen.getByLabelText('Enter what') as HTMLInputElement).value).toBe('fountain');
  });

  it('sends the player to add a missing room, closes by either button and Escape, and gives the keyboard back', async () => {
    const input = document.createElement('input');
    input.id = 'game-command-input';
    document.body.appendChild(input);
    let closed = 0;
    let adding = 0;
    const view = await open({ onClose: () => (closed += 1), onAddRoom: () => (adding += 1), world: { id: 'sim', label: 'Simulacrum' } });
    expect(screen.getByText(/for Simulacrum/)).toBeInTheDocument();
    await press('Add a room…');
    await press('Close the fixtures');
    await press('Close');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect([adding, closed]).toEqual([1, 3]);
    view.unmount();
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
