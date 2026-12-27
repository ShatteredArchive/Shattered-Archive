// The hook the map window reads the route with: one service per world, bound while a component uses it.
import { act, renderHook, waitFor } from '@testing-library/react';

// siteApi.ts reads import.meta.env, which the jest transform does not support; the base only has to be a URL here.
jest.mock('../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

import { __resetSharedCommandLogForTests, sharedCommandLog } from '../autoleveling/autoleveling-queue';
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { setQuestMasterPathProvider } from '../questMasterPath';
import { questWalk } from '../questWalk';
import { __resetSharedMineForTests, sharedMineKv } from './mine/shared';
import { __resetSharedDestinationsForTests, sharedDestination } from './route/destination';
import { createLearnedExits } from './route/learnedExits';
import { __resetSharedRouteSettingsForTests, sharedRouteSettings } from './route/routeSettings';
import { sharedRouteWindow } from './route/routeWindow';
import {
  __resetWorldMapSessionForTests,
  bindQuestWalk,
  sharedGateDetector,
  sharedGateStore,
  sharedQuestGuide,
  sharedQuestGiverLearner,
  sharedQuestGivers,
  sharedRecallTracker,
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

  it('keeps an exit the game refused in the page store, for a service of a later session, and reports nothing in a build that is not local', async () => {
    const fetchSpy = jest.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    __resetSharedMineForTests();
    try {
      sharedRouteSettings(DSL_WORLD.id).set({ shareMapExits: true });
      sharedRouteService().blockExit('az1', 'N');
      // the write is asynchronous (read, then write): wait for it
      await waitFor(async () => {
        const kept = await sharedMineKv().get<{ v: number; items: { room: string; dir: string }[] }>('blocked|dsl');
        expect(kept?.v).toBe(1);
        expect(kept?.items).toEqual([expect.objectContaining({ room: 'az1', dir: 'n' })]);
      });
      // a service built after a reload reads it back from the same store
      __resetWorldMapSessionForTests();
      expect(await createLearnedExits(sharedMineKv(), DSL_WORLD.id).load()).toEqual(new Map([['az1', new Set(['n'])]]));
      // the jest build is not a local build: the sink is absent, so even with the option on nothing is posted
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
      __resetSharedMineForTests();
    }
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

  it('listens for sent casts from its creation on, so a cast sent before the first walk still counts as queued lag (E12)', () => {
    __resetSharedCommandLogForTests();
    sharedRouteWalker();
    DispatchEvent('shatteredarchive:command-sent', { text: "c 'sanctuary'" });
    expect(sharedCommandLog().allowanceMs()).toBeGreaterThan(0);
    __resetSharedCommandLogForTests();
  });
});

describe('bindQuestWalk: the quest bot walking through the route', () => {
  it('registers one bridge per world while bound, and none after', () => {
    expect(questWalk()).toBeNull();
    const unbind = bindQuestWalk();
    const first = questWalk();
    expect(first).not.toBeNull();
    expect(questWalk()).toBe(first);
    const sandbox = { id: 'sandbox', label: 'Sandbox', mapPrefix: '/api/world-map/sandbox' };
    registerMapWorld(sandbox);
    setActiveMapWorld(sandbox.id);
    expect(questWalk()).not.toBe(first);
    unbind();
    expect(questWalk()).toBeNull();
  });

  it('reads the guide option and the destination of the world shown, and starts nothing without a destination or a sure position', async () => {
    const unbind = bindQuestWalk();
    const walk = questWalk()!;
    expect(walk.guideOn()).toBe(false);
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    expect(walk.guideOn()).toBe(true);
    expect(walk.destination()).toBeNull();
    expect(walk.start()).toBe(false);
    sharedDestination(DSL_WORLD.id).set(dest);
    expect(walk.destination()).toEqual(dest);
    expect(walk.start()).toBe(false); // the player's position is not known, so the walker refuses
    expect(walk.state()).toEqual({ walking: false, blocked: expect.any(String), arrived: false, notice: null });
    expect(walk.here()).toBeNull();
    expect(walk.narrow(['r1', 'r2'])).toBe(true);
    expect(sharedDestination(DSL_WORLD.id).get()?.roomIds).toEqual(['r1', 'r2']);
    await expect(walk.settled()).resolves.toBeUndefined();
    unbind();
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

describe('sharedQuestGuide: the way back to the quest master', () => {
  afterEach(() => {
    setQuestMasterPathProvider(null);
    sharedRouteWindow().close();
    sharedRouteSettings(DSL_WORLD.id).reset();
    jest.restoreAllMocks();
  });

  it('sets every room quests were given in as the destination at the pickup, and follows the bot’s path from the recall room on the map', async () => {
    const guide = sharedQuestGuide();
    const api = sharedWorldMapApi();
    const asked = {
      checkFresh: jest.spyOn(api, 'checkFresh').mockResolvedValue(undefined as never),
      getIndex: jest.spyOn(api, 'getIndex').mockResolvedValue({ ok: true, value: { areas: [] } } as never),
      getRoomArea: jest
        .spyOn(api, 'getRoomArea')
        .mockResolvedValue({ ok: false, error: { kind: 'http', status: 404 } } as never),
    };
    setQuestMasterPathProvider(() => ({ home: 'Wargar', directions: ['n'] }));
    jest.spyOn(sharedRecallTracker(), 'recallRoomId').mockReturnValue('rc');
    await sharedQuestGivers().learn(DSL_WORLD.id, 'g1', Date.now());
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    const release = guide.bind();
    DispatchEvent('shatteredarchive:raw-data', { text: 'You get the Crown Jewels.\r\n' });
    await guide.whenSettled();
    release();
    // the path's room is not on this map, so the learned room stands alone
    expect(sharedDestination(DSL_WORLD.id).get()).toEqual({
      roomIds: ['g1'],
      label: 'Quest master',
      source: 'quest-master',
    });
    expect(sharedRouteWindow().get()).toBe(true);
    expect(asked.getIndex).toHaveBeenCalled();
    expect(asked.getRoomArea).toHaveBeenCalledWith('rc', expect.anything());
    sharedDestination(DSL_WORLD.id).clear();
  });

  it('adds the room the game says to return to into the list where quests were given, once', async () => {
    const guide = sharedQuestGuide();
    const api = sharedWorldMapApi();
    jest.spyOn(api, 'checkFresh').mockResolvedValue(undefined as never);
    jest
      .spyOn(api, 'getIndex')
      .mockResolvedValue({ ok: true, value: { areas: [{ id: 'a9', name: 'Verminasia' }] } } as never);
    jest.spyOn(api, 'getArea').mockResolvedValue({
      ok: true,
      value: {
        id: 'a9',
        name: 'Verminasia',
        map: { continents: [{ areas: [{ subzones: [{ rooms: [{ id: 'tm9', title: 'Room of Holy Ceremony' }] }] }] }] },
      },
    } as never);
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    const release = guide.bind();
    DispatchEvent('shatteredarchive:raw-data', {
      text: 'Return to The Royal Taskmaster of Verminasia in Room of Holy Ceremony (Verminasia).\r\n',
    });
    await guide.whenSettled();
    release();
    // writes are queued one after another: once this one is written, the earlier one is too
    await sharedQuestGivers().learn(DSL_WORLD.id, 'flush', Date.now());
    const listed = await sharedQuestGivers().list(DSL_WORLD.id);
    expect(listed.filter((g) => g.roomId === 'tm9')).toEqual([expect.objectContaining({ roomId: 'tm9', count: 1 })]);
  });

  it('still returns to the room the game named when the list cannot be written', async () => {
    const guide = sharedQuestGuide();
    const api = sharedWorldMapApi();
    jest.spyOn(api, 'checkFresh').mockResolvedValue(undefined as never);
    jest
      .spyOn(api, 'getIndex')
      .mockResolvedValue({ ok: true, value: { areas: [{ id: 'a9', name: 'Verminasia' }] } } as never);
    jest.spyOn(api, 'getArea').mockResolvedValue({
      ok: true,
      value: {
        id: 'a9',
        name: 'Verminasia',
        map: { continents: [{ areas: [{ subzones: [{ rooms: [{ id: 'tm8', title: 'Room of Holy Ceremony' }] }] }] }] },
      },
    } as never);
    const learn = jest.spyOn(sharedQuestGivers(), 'learn').mockRejectedValue(new Error('storage full'));
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    const release = guide.bind();
    DispatchEvent('shatteredarchive:raw-data', {
      text: 'Return to The Royal Taskmaster of Verminasia in Room of Holy Ceremony (Verminasia).\r\n',
    });
    await guide.whenSettled();
    DispatchEvent('shatteredarchive:raw-data', { text: 'You get the Crown Jewels.\r\n' });
    await guide.whenSettled();
    release();
    expect(learn).toHaveBeenCalledWith(DSL_WORLD.id, 'tm8', expect.any(Number));
    expect(sharedDestination(DSL_WORLD.id).get()).toEqual({
      roomIds: ['tm8'],
      label: 'Quest master',
      source: 'quest-master',
    });
    sharedDestination(DSL_WORLD.id).clear();
  });

  it('keeps the learned rooms when the map index cannot be read', async () => {
    const guide = sharedQuestGuide();
    const api = sharedWorldMapApi();
    jest.spyOn(api, 'checkFresh').mockResolvedValue(undefined as never);
    jest.spyOn(api, 'getIndex').mockResolvedValue({ ok: false, error: { kind: 'network' } } as never);
    setQuestMasterPathProvider(() => ({ home: 'Wargar', directions: ['n'] }));
    jest.spyOn(sharedRecallTracker(), 'recallRoomId').mockReturnValue('rc');
    await sharedQuestGivers().learn(DSL_WORLD.id, 'g1', Date.now());
    sharedRouteSettings(DSL_WORLD.id).set({ guideQuests: true });
    const release = guide.bind();
    DispatchEvent('shatteredarchive:raw-data', { text: 'You get the Crown Jewels.\r\n' });
    await guide.whenSettled();
    release();
    expect(sharedDestination(DSL_WORLD.id).get()?.roomIds).toContain('g1');
    sharedDestination(DSL_WORLD.id).clear();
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

  it('keeps one recall tracker, which listens only while bound, and forgets it in the test reset', () => {
    const tracker = sharedRecallTracker();
    expect(sharedRecallTracker()).toBe(tracker);
    expect(tracker.recallRoomId()).toBeNull();
    tracker.bind()();
    __resetWorldMapSessionForTests();
    expect(sharedRecallTracker()).not.toBe(tracker);
  });

  it('keeps one list of quest-giving rooms and one learner for it, and forgets both in the test reset', async () => {
    const store = sharedQuestGivers();
    const learner = sharedQuestGiverLearner();
    expect(sharedQuestGivers()).toBe(store);
    expect(sharedQuestGiverLearner()).toBe(learner);
    const release = learner.bind();
    // the browser's store outlives the reset, and other tests fill it
    const before = await store.list(DSL_WORLD.id);
    // a quest given while the player is not placed teaches nothing
    DispatchEvent('shatteredarchive:raw-data', {
      text: "The Royal Taskmaster of Verminasia says 'Look in the general vicinity of Algoron for A Hallway!'\r\n",
    });
    await learner.whenSettled();
    release();
    expect(await store.list(DSL_WORLD.id)).toEqual(before);
    __resetWorldMapSessionForTests();
    expect(sharedQuestGivers()).not.toBe(store);
    expect(sharedQuestGiverLearner()).not.toBe(learner);
  });
});
