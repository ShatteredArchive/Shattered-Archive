import { act, renderHook } from '@testing-library/react';

import { DispatchEvent, ListenEvent } from '../features/event-emitter/event-dispatcher';
import { engageEmergencyStop, resetEmergencyStopForTests } from '../features/emergencyStop/emergencyStop';
import { getCharacterProfile, resetCharacterProfileForTests } from '../features/character/characterProfile';
import { getActiveQuestController } from '../features/questing/questController';
import { resolveConfig, resetConfigCacheForTests, saveConfigPatch } from '../features/questing/questConfig';
import { resetQuestStatus } from '../features/questing/questStatus';
import { tryQuestCommand } from '../features/questing/questCommands';
import { QUEST_STATUS_TICK_MS, useQuesting } from './useQuesting';

let mockKey: string | null = null;
const characterListeners = new Set<() => void>();
/** The character store changing who is in the game (a quit, or another login). */
const switchCharacter = (key: string | null) =>
  act(() => {
    mockKey = key;
    characterListeners.forEach((listener) => listener());
  });
jest.mock('../features/character/characterStore', () => ({
  startCharacterStore: jest.fn(),
  getCharacterState: () => ({ key: mockKey, name: null, inGame: mockKey !== null }),
  currentCharacterKey: () => mockKey,
  connectionOfCharacter: (key: string) => key.slice(0, key.lastIndexOf('::')),
  subscribeCharacter: (listener: () => void) => {
    characterListeners.add(listener);
    return () => characterListeners.delete(listener);
  },
}));

// the map is not part of this test: a recall kingdom that answers what the test sets
let mockRecallRoom: string | null = null;
jest.mock('../features/questing/recallKingdomBinding', () => ({
  createMapRecallKingdom: () =>
    jest.requireActual('../features/questing/recallKingdom').createRecallKingdom({
      recallRoomId: () => mockRecallRoom,
      areaOfRoom: async (id: string) => id,
      kingdomName: async (id: string) => (id === 'room-in-darkonin' ? 'Darkonin' : null),
    }),
}));

jest.mock('../features/plugins/core-plugins/questbot-stats-idb', () => ({
  finalizeSession: jest.fn().mockResolvedValue(undefined),
  incrementSessionCount: jest.fn().mockResolvedValue(undefined),
  loadAllAreaStats: jest.fn().mockResolvedValue([]),
  loadAllTime: jest.fn().mockResolvedValue({}),
  recordQuestCompletion: jest.fn().mockResolvedValue(undefined),
  resetStats: jest.fn().mockResolvedValue(undefined),
}));

const sentCommands: string[] = [];
let unlistenSend: (() => void) | null = null;
const written: string[] = [];
let unlistenWrite: (() => void) | null = null;

beforeEach(() => {
  jest.useFakeTimers();
  window.localStorage.clear();
  resetConfigCacheForTests();
  resetEmergencyStopForTests();
  resetQuestStatus();
  resetCharacterProfileForTests();
  mockRecallRoom = null;
  // a home for the tests that start: the user's own default (the character below has no clan or kingdom said)
  saveConfigPatch({ kind: 'user' }, { homeLocation: 'wargar', questDifficulty: 'normal' }); // Elite (the default) needs the route guide
  mockKey = 'conn-a::ann';
  sentCommands.length = 0;
  written.length = 0;
  unlistenSend = ListenEvent<{ cmd: string }>('shatteredarchive:send-command', (p) => sentCommands.push(p.cmd), {
    key: 'test::send',
  });
  unlistenWrite = ListenEvent<{ rawText: string }>('shatteredarchive:write-terminal', (p) => written.push(p.rawText), {
    key: 'test::write',
  });
});
afterEach(() => {
  unlistenSend?.();
  unlistenWrite?.();
  jest.useRealTimers();
});

const raw = (rawText: string) => act(() => DispatchEvent('shatteredarchive:raw-data', { rawText }));
const charData = (payload: Record<string, unknown>) => act(() => DispatchEvent('game:char-data', payload));

describe('useQuesting', () => {
  it('opening does nothing by itself: no command is sent until a start (E1)', () => {
    renderHook(() => useQuesting('conn-a'));
    raw('You ask the task master for a quest.');
    raw('May the gods go with you!');
    raw('You can now quest again.');
    expect(sentCommands).toEqual([]);
  });

  it('its listeners have their own keys, so a default-key listener registered before and after still receives (E24)', () => {
    const before = jest.fn();
    const off1 = ListenEvent<unknown>('shatteredarchive:raw-data', before);
    renderHook(() => useQuesting('conn-a'));
    const after = jest.fn();
    const off2 = ListenEvent<unknown>('game:char-data', after);
    const afterRaw = jest.fn();
    const off3 = ListenEvent<unknown>('shatteredarchive:raw-data', afterRaw, { key: 'test::after-raw' });
    raw('anything');
    charData({ gold: 5 });
    expect(before).toHaveBeenCalledTimes(1);
    expect(afterRaw).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
    off1();
    off2();
    off3();
  });

  it('feeds lines to the engine: a typed start walks, and the status shows it running at once', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    expect(result.current.controller).not.toBeNull();
    act(() => {
      expect(tryQuestCommand('pq start')).toBe(true);
    });
    expect(result.current.status.running).toBe(true);
    expect(sentCommands).toEqual(['pq info']); // a start asks the game first
    raw("You aren't currently on a quest.\r\nYou may request a quest now.\r\n");
    expect(sentCommands[1]).toBe('recall');
    // movement is not known yet, so the two refresh casts go first; then the travel buffs (on by default) are cast before the walk, and the
    // request follows once each is answered (the engine tests cover that part)
    expect(sentCommands).toEqual(['pq info', 'recall', 'cast refresh', 'cast refresh', 'c fly']);
    expect(written.some((t) => t.includes('Starting quest automation'))).toBe(true);
  });

  it('a button start through the controller is refused with no character in the game, and says why (E22)', () => {
    mockKey = null;
    const { result } = renderHook(() => useQuesting('conn-a'));
    let outcome: unknown;
    act(() => {
      outcome = result.current.controller!.start();
    });
    expect(outcome).toEqual({ ok: false, reason: 'not-in-game' });
    expect(sentCommands).toEqual([]);
    expect(written.some((t) => t.includes('no character is in the game'))).toBe(true);
  });

  it('copies a change that happens on a timer into the status within a second, without any event', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    act(() => {
      result.current.controller!.start();
    });
    raw('You ask the task master for a quest.');
    raw("The task master says 'Look in the general vicinity of nowhere at all for a hole!'");
    raw('May the gods go with you!'); // an unknown area: it clears the quest and waits 45 s to ask again
    expect(result.current.status.state).toBe('requesting');
    act(() => {
      jest.advanceTimersByTime(45_000 + QUEST_STATUS_TICK_MS);
    });
    expect(result.current.status.state).toBe('capturing');
  });

  it('registers the stopper under questing: a running job is stopped and named, an idle one is not', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    let names: string[] = [];
    act(() => {
      names = engageEmergencyStop();
    });
    expect(names).toEqual([]);
    act(() => {
      result.current.controller!.start();
    });
    act(() => {
      names = engageEmergencyStop();
    });
    expect(names).toEqual(['Quest']);
    expect(result.current.status.running).toBe(false);
  });

  it('a closed connection stops a running job, and the gold read before it is not carried over (E4, E20)', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    charData({ gold: 700 });
    expect(result.current.status.gold).toBe(700);
    expect(result.current.status.goldAt).toBeGreaterThan(0);
    act(() => {
      result.current.controller!.start();
    });
    sentCommands.length = 0;
    act(() => DispatchEvent('game:remote-server:close', {}));
    expect(result.current.status.running).toBe(false);
    expect(result.current.status.gold).toBe(0);
    expect(result.current.status.goldAt).toBe(0);
    act(() => {
      jest.advanceTimersByTime(120_000);
    });
    expect(sentCommands).toEqual([]);
  });

  it('settings are read for the character on THIS connection, and for no one else (E21)', () => {
    saveConfigPatch({ kind: 'user' }, { homeLocation: 'thaxanos' });
    saveConfigPatch({ kind: 'character', characterKey: 'conn-a::ann' }, { homeLocation: 'verm' });
    const { result, rerender } = renderHook(({ id }) => useQuesting(id), { initialProps: { id: 'conn-a' } });
    expect(result.current.controller!.host.getConfig().homeLocation).toBe('verm');
    rerender({ id: 'conn-b' }); // the character in the game is on conn-a: conn-b sees the user's defaults
    expect(result.current.controller!.host.getConfig().homeLocation).toBe('thaxanos');
    expect(resolveConfig('conn-a::ann').homeLocation).toBe('verm');
  });

  it('a change of connection stops the old engine quietly and hands the typed commands to the new one', () => {
    const { result, rerender } = renderHook(({ id }) => useQuesting(id), { initialProps: { id: 'conn-a' } });
    act(() => {
      result.current.controller!.start();
    });
    const first = getActiveQuestController();
    written.length = 0;
    rerender({ id: 'conn-b' });
    expect(first!.engine.snapshot().running).toBe(false);
    expect(written).toEqual([]); // no "Stopped" line from a cleanup
    expect(getActiveQuestController()).not.toBe(first);
    expect(result.current.status.running).toBe(false);
  });

  it('unmounting releases everything: the typed commands, the stopper and the listeners (E24)', () => {
    const { result, unmount } = renderHook(() => useQuesting('conn-a'));
    act(() => {
      result.current.controller!.start();
    });
    sentCommands.length = 0;
    unmount();
    expect(getActiveQuestController()).toBeNull();
    expect(tryQuestCommand('pq start')).toBe(false);
    raw('You can now quest again.');
    act(() => {
      jest.advanceTimersByTime(120_000);
    });
    expect(sentCommands).toEqual([]);
    expect(engageEmergencyStop()).toEqual([]);
  });

  it('learns the level of the character in the game while mounted, and stops when unmounted (E56, E57)', () => {
    const { unmount } = renderHook(() => useQuesting('conn-a'));
    act(() => DispatchEvent('game:character-login', { name: 'Ann', level: 31 }));
    expect(getCharacterProfile('conn-a::ann')?.level).toBe(31);
    unmount();
    act(() => DispatchEvent('game:character-login', { name: 'Ann', level: 40 }));
    expect(getCharacterProfile('conn-a::ann')?.level).toBe(31);
  });

  it('carries the retired plugin settings over when it mounts (E16)', () => {
    window.localStorage.clear(); // no home of the user's own yet
    resetConfigCacheForTests();
    window.localStorage.setItem(
      'shatteredArchive.plugins.installed',
      JSON.stringify([{ id: 'questbot', userConfig: { homeLocation: 'shadow' }, enabled: false }]),
    );
    renderHook(() => useQuesting('conn-a'));
    expect(resolveConfig(null).homeLocation).toBe('shadow');
  });

  const loginAs = (payload: Record<string, unknown>) => act(() => DispatchEvent('game:character-login', payload));

  it('the home comes from the clan or kingdom the login names, and the status says where it came from (E46, E48)', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    expect(result.current.status.home).toEqual({ home: 'wargar', source: 'user-default' });

    loginAs({ name: 'Ann', is_clan: true, clan: 'Shadow', is_kingdom: false });
    act(() => {
      jest.advanceTimersByTime(QUEST_STATUS_TICK_MS);
    });
    expect(result.current.status.home).toEqual({ home: 'shadow', source: 'affiliation' });
  });

  it('a character with neither is placed by the kingdom around the recall room, marked as a guess (E49)', async () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    loginAs({ name: 'Ann', is_clan: false, is_kingdom: false });
    mockRecallRoom = 'room-in-darkonin';
    await act(async () => {
      jest.advanceTimersByTime(QUEST_STATUS_TICK_MS);
    });
    await act(async () => {
      jest.advanceTimersByTime(QUEST_STATUS_TICK_MS);
    });
    expect(result.current.status.home).toEqual({ home: 'darkonin', source: 'recall-guess' });
  });

  it('another character logging in on the same connection ends the run and gets its own home (E46)', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    loginAs({ name: 'Ann', is_clan: true, clan: 'Wargar', is_kingdom: false });
    act(() => {
      result.current.controller!.start();
    });
    expect(result.current.status.running).toBe(true);
    written.length = 0;

    switchCharacter(null); // the quit line
    expect(result.current.status.running).toBe(false);
    expect(written.some((l) => l.includes('the character changed'))).toBe(true);

    loginAs({ name: 'Bea', is_clan: false, is_kingdom: true, kingdom: 'Verminasia' });
    switchCharacter('conn-a::bea');
    expect(result.current.status.home).toEqual({ home: 'verm', source: 'affiliation' });
  });

  it('a character change that changes nothing, or finds nothing running, prints nothing', () => {
    const { result } = renderHook(() => useQuesting('conn-a'));
    written.length = 0;
    switchCharacter('conn-a::ann'); // the same character again
    switchCharacter(null); // a quit with nothing running
    expect(written).toEqual([]);
    expect(result.current.status.running).toBe(false);
  });

  it('a start with no home to be had is refused with one line and sends nothing', () => {
    window.localStorage.clear();
    resetConfigCacheForTests();
    saveConfigPatch({ kind: 'user' }, { questDifficulty: 'normal' }); // no home, but not a route-guide refusal either
    const { result } = renderHook(() => useQuesting('conn-a'));
    let outcome: unknown;
    act(() => {
      outcome = result.current.controller!.start();
    });
    expect(outcome).toEqual({ ok: false, reason: 'no-home' });
    expect(sentCommands).toEqual([]);
    expect(written.some((l) => l.includes('Choose your home'))).toBe(true);
  });
});
