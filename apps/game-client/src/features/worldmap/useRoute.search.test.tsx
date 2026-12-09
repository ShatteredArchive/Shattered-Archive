// The shared route service reaches the site through the page's own map client: a destination with a located player runs a search that asks it.
import { act, renderHook } from '@testing-library/react';

// siteApi.ts reads import.meta.env, which the jest transform does not support; the base only has to be a URL here.
jest.mock('../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

const mockApi = {
  checkFresh: jest.fn(async () => undefined),
  getIndex: jest.fn(async () => ({ ok: false, error: { kind: 'offline' } })),
};
jest.mock('./api', () => ({ ...jest.requireActual('./api'), createWorldMapApi: () => mockApi }));
jest.mock('./position/positionService', () => ({
  ...jest.requireActual('./position/positionService'),
  createPositionService: () => ({
    get: () => ({
      phase: 'done',
      title: 'Market Square',
      location: {
        status: 'located',
        area: { id: 'town', name: 'Old Town' },
        roomIds: ['r1'],
        rooms: [{ id: 'r1', confidence: 1 }],
        z: 0,
        exact: true,
        sure: true,
      },
    }),
    onPlaced: () => () => undefined,
    bind: () => () => undefined,
    subscribe: () => () => undefined,
  }),
}));

import { __resetSharedDestinationsForTests } from './route/destination';
import { __resetSharedRouteSettingsForTests } from './route/routeSettings';
import { __resetWorldMapSessionForTests, sharedRouteService, useRoute } from './useWorldMap';
import { __resetMapWorldsForTests } from './world';

afterEach(() => {
  __resetWorldMapSessionForTests();
  __resetSharedDestinationsForTests();
  __resetSharedRouteSettingsForTests();
  __resetMapWorldsForTests();
});

describe('useRoute with a placed player', () => {
  it('asks the page’s map client for the index, and shows what it says when the site is offline', async () => {
    const { result } = renderHook(() => useRoute());
    act(() => {
      result.current.setDestination({ roomIds: ['r9'], areaId: 'wood', label: 'The Glade', source: 'map' });
    });
    await act(async () => {
      await sharedRouteService().whenSettled();
    });
    expect(mockApi.getIndex).toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ phase: 'error', error: { kind: 'offline' } });
  });
});
