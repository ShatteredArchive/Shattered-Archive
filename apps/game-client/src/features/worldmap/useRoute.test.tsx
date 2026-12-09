// The hook the map window reads the route with: one service per world, bound while a component uses it.
import { act, renderHook } from '@testing-library/react';

// siteApi.ts reads import.meta.env, which the jest transform does not support; the base only has to be a URL here.
jest.mock('../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { __resetSharedDestinationsForTests, sharedDestination } from './route/destination';
import { __resetSharedRouteSettingsForTests, sharedRouteSettings } from './route/routeSettings';
import { sharedRouteWindow } from './route/routeWindow';
import {
  __resetWorldMapSessionForTests,
  sharedGateDetector,
  sharedGateStore,
  sharedQuestGuide,
  sharedRouteService,
  sharedRouteWalker,
  sharedTaleGuide,
  sharedWorldMapApi,
  useRoute,
} from './useWorldMap';
import { __resetMapWorldsForTests, DSL_WORLD, registerMapWorld, setActiveMapWorld } from './world';

afterEach(() => {
  __resetWorldMapSessionForTests();
  __resetSharedDestinationsForTests();
  __resetSharedRouteSettingsForTests();
  __resetMapWorldsForTests();
});

const dest = { roomIds: ['r1'], label: 'The Inn', source: 'map' as const };

describe('useRoute', () => {
  it('starts idle, says the player is not placed when a destination is set first, and idle again when it is cleared', async () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current.state).toEqual({ phase: 'idle' });
    let accepted = false;
    act(() => {
      accepted = result.current.setDestination(dest);
    });
    expect(accepted).toBe(true);
    await act(async () => {
      await sharedRouteService().whenSettled();
    });
    expect(result.current.state).toMatchObject({ phase: 'unavailable', reason: 'no-position', destination: dest });
    act(() => result.current.clearDestination());
    expect(result.current.state).toEqual({ phase: 'idle' });
  });

  it('refuses a destination with no room and shows nothing for it', () => {
    const { result } = renderHook(() => useRoute());
    let accepted = true;
    act(() => {
      accepted = result.current.setDestination({ ...dest, roomIds: [] });
    });
    expect(accepted).toBe(false);
    expect(result.current.state).toEqual({ phase: 'idle' });
  });

  it('is one service for a world until the shared pieces are reset, and a service of its own for another world', () => {
    const first = sharedRouteService();
    expect(sharedRouteService()).toBe(first);
    registerMapWorld({ id: 'sandbox', label: 'Sandbox', mapPrefix: '/api/world-map/sandbox' });
    expect(sharedRouteService({ id: 'sandbox', label: 'Sandbox', mapPrefix: '/api/world-map/sandbox' })).not.toBe(
      first,
    );
    __resetWorldMapSessionForTests();
    expect(sharedRouteService()).not.toBe(first);
  });

  it('keeps one world’s destination out of another world’s route, and follows the world that is shown', async () => {
    const sandbox = { id: 'sandbox', label: 'Sandbox', mapPrefix: '/api/world-map/sandbox' };
    registerMapWorld(sandbox);
    const { result, rerender } = renderHook(() => useRoute());
    act(() => {
      sharedDestination('sandbox').set(dest);
    });
    expect(result.current.state).toEqual({ phase: 'idle' }); // the DSL's route does not see it
    act(() => setActiveMapWorld(sandbox.id));
    rerender();
    await act(async () => {
      await sharedRouteService(sandbox).whenSettled();
    });
    expect(result.current.state).toMatchObject({ phase: 'unavailable', reason: 'no-position' });
    act(() => setActiveMapWorld(DSL_WORLD.id));
  });

  it('gives the options of the world shown, changes them for every reader, and puts them back', () => {
    const { result } = renderHook(() => useRoute());
    expect(result.current.settings).toMatchObject({ avoidMazes: true, avoidWater: false, avoidKingdoms: [] });
    act(() => result.current.setSettings({ avoidWater: true, avoidKingdoms: ['k1'] }));
    expect(result.current.settings).toMatchObject({ avoidWater: true, avoidKingdoms: ['k1'] });
    expect(sharedRouteSettings(DSL_WORLD.id).get().avoidWater).toBe(true);
    act(() => result.current.resetSettings());
    expect(result.current.settings).toMatchObject({ avoidWater: false, avoidKingdoms: [] });
  });
});

describe('sharedRouteWalker', () => {
  it('is one walker per world, for the world shown when none is named, and forgotten by the test reset', () => {
    const first = sharedRouteWalker();
    expect(sharedRouteWalker(DSL_WORLD)).toBe(first);
    expect(sharedRouteWalker({ id: 'sandbox', label: 'Sandbox', mapPrefix: '/api/world-map/sandbox' })).not.toBe(first);
    expect(first.get()).toEqual({ walking: false, blocked: null, notice: null });
    __resetWorldMapSessionForTests();
    expect(sharedRouteWalker()).not.toBe(first);
  });
});

describe('sharedQuestGuide', () => {
  it('is one listener that sets the shown world’s destination and opens the route window, and is forgotten by the test reset', async () => {
    const guide = sharedQuestGuide();
    expect(sharedQuestGuide()).toBe(guide);
    const api = sharedWorldMapApi();
    jest.spyOn(api, 'checkFresh').mockResolvedValue(undefined as never);
    jest
      .spyOn(api, 'getIndex')
      .mockResolvedValue({ ok: true, value: { areas: [{ id: 'a1', name: 'Algoron' }] } } as never);
    jest.spyOn(api, 'getArea').mockResolvedValue({
      ok: true,
      value: {
        id: 'a1',
        name: 'Algoron',
        map: { continents: [{ areas: [{ subzones: [{ rooms: [{ id: 'r1', title: 'The Bank' }] }] }] }] },
      },
    } as never);
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    const release = guide.bind();
    DispatchEvent('shatteredarchive:raw-data', {
      text: "The Royal Taskmaster of Verminasia says 'Look in the general vicinity of Algoron for The Bank!'\r\n",
    });
    await guide.whenSettled();
    expect(sharedDestination(DSL_WORLD.id).get()).toMatchObject({ roomIds: ['r1'], source: 'quest' });
    expect(sharedRouteWindow().get()).toBe(true);
    release();
    sharedRouteWindow().close();
    sharedRouteSettings(DSL_WORLD.id).reset();
    __resetWorldMapSessionForTests();
    expect(sharedQuestGuide()).not.toBe(guide);
  });
});

describe('sharedTaleGuide', () => {
  it('is one guide over the shipped tales, none of them followable yet, and is forgotten by the test reset', () => {
    const guide = sharedTaleGuide();
    expect(sharedTaleGuide()).toBe(guide);
    expect(guide.tales).toHaveLength(14);
    const release = guide.bind();
    expect(guide.start(guide.tales[0].id)).toBe(false);
    expect(guide.get()).toEqual({ phase: 'idle' });
    release();
    __resetWorldMapSessionForTests();
    expect(sharedTaleGuide()).not.toBe(guide);
  });
});

describe('the shared gate store and detector', () => {
  it('are one each, listen only while bound, and are forgotten by the test reset', async () => {
    const store = sharedGateStore();
    const detector = sharedGateDetector();
    expect(sharedGateStore()).toBe(store);
    expect(sharedGateDetector()).toBe(detector);
    const release = detector.bind();
    release();
    await detector.whenSettled();
    __resetWorldMapSessionForTests();
    expect(sharedGateStore()).not.toBe(store);
    expect(sharedGateDetector()).not.toBe(detector);
  });
});
