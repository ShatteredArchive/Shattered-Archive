// "My portals": every saved portal with what is wrong with it, Edit and Delete, and the way to add one said.
import '@testing-library/jest-dom';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { memoryKvStore } from '../features/autoleveling/autoleveling-idb';
import type { ApiResult, LoadedArea, WorldMapApi } from '../features/worldmap/api';
import { createPortalStore, type OwnPortal, type OwnPortalSpec, type PortalStore } from '../features/worldmap/mine/portalStore';
import MapPortalsPanel, { type MapPortalsPanelProps } from './MapPortalsPanel';

const area = (id: string, roomIds: string[], typed: { from: string; command: string }[] = []): LoadedArea => ({
  id,
  name: id,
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
            name: id,
            placement: null,
            subzones: [{ id: `${id}-main`, name: 'Main', kind: 'consistent', rooms: roomIds.map((r) => ({ id: r, title: r, exits: {}, sources: [] })) }],
          },
        ],
      },
    ],
    links: [],
    ...(typed.length ? { typedLinks: typed.map((t, i) => ({ id: `t${i}`, ...t, to: 'x', state: 'confirmed' as const, confidence: 1, offPage: true, traversals: 1 })) } : {}),
  },
});

const AREAS: Record<string, LoadedArea> = {
  town: area('town', ['square'], [{ from: 'square', command: 'enter pool' }]),
  isles: area('isles', ['isle', 'cave']),
};

const api = {
  getArea: async (id: string): Promise<ApiResult<LoadedArea>> => {
    if (id === 'offline') return { ok: false, error: { kind: 'offline' } };
    return AREAS[id] ? { ok: true, value: AREAS[id] } : { ok: false, error: { kind: 'http', status: 404, message: 'none' } };
  },
} as unknown as WorldMapApi;

const spec = (extra: Partial<OwnPortalSpec> = {}): OwnPortalSpec => ({
  keyword: 'mirror',
  from: 'square',
  fromTitle: 'Market Square',
  fromAreaId: 'town',
  to: 'isle',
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

const open = (props: Partial<MapPortalsPanelProps> = {}) =>
  render(<MapPortalsPanel api={api} store={store} world={{ id: 'dsl', label: '' }} onEdit={() => undefined} onClose={() => undefined} {...props} />);
const press = async (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));
const saved = () => within(screen.getByRole('list', { name: 'Saved portals' })).getAllByRole('listitem');

describe('MapPortalsPanel', () => {
  it('says how to add one, lists what is saved, and deletes', async () => {
    open();
    expect(await screen.findByText('No portals yet.')).toBeInTheDocument();
    expect(screen.getByText('Add fixture…')).toBeInTheDocument();
    await act(async () => void (await store.add('dsl', spec())));
    await waitFor(() => expect(saved()).toHaveLength(1));
    expect(saved()[0]).toHaveTextContent('enter mirror: Market Square → Isle Shore');
    await press('Delete enter mirror from Market Square');
    expect(await screen.findByText('No portals yet.')).toBeInTheDocument();
    expect(await store.list('dsl')).toEqual([]);
  });

  it('hands the portal chosen for editing to the window', async () => {
    await store.add('dsl', spec());
    const edited: OwnPortal[] = [];
    open({ onEdit: (p) => edited.push(p) });
    await waitFor(() => expect(saved()).toHaveLength(1));
    await press('Edit enter mirror from Market Square');
    expect(edited).toEqual(await store.list('dsl'));
  });

  it('marks a portal over a published one, and one whose room or area is gone (which cannot be edited), and nothing it cannot check', async () => {
    await store.add('dsl', spec({ keyword: 'pool' }));
    await store.add('dsl', spec({ keyword: 'gone', to: 'sunk' }));
    await store.add('dsl', spec({ keyword: 'lost', to: 'x', toAreaId: 'removed', toTitle: 'Lost Hall' }));
    await store.add('dsl', spec({ keyword: 'far', to: 'y', toAreaId: 'offline', toTitle: 'Far Hall' }));
    open();
    await waitFor(() => expect(saved()[0]).toHaveTextContent('overrides the published portal'));
    expect(saved()[0]).not.toHaveTextContent('room not on the map');
    expect(saved()[1]).toHaveTextContent('room not on the map');
    expect(saved()[2]).toHaveTextContent('room not on the map');
    expect(saved()[3]).not.toHaveTextContent('room not on the map');
    expect(screen.getByRole('button', { name: 'Edit enter gone from Market Square' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit enter far from Market Square' })).toBeEnabled();
  });

  it('keeps to its own world and closes by its button', async () => {
    let closed = 0;
    open({ onClose: () => (closed += 1), world: { id: 'sim', label: 'Simulacrum' } });
    await act(async () => void (await store.add('dsl', spec())));
    expect(screen.getByText('No portals yet.')).toBeInTheDocument();
    expect(screen.getByText(/Portals you know of in Simulacrum/)).toBeInTheDocument();
    await press('Close');
    expect(closed).toBe(1);
  });
});
