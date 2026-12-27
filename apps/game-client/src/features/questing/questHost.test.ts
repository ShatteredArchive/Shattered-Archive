import { ListenEvent } from '../event-emitter/event-dispatcher';
import * as dslToAnsi from '../userScripts/dslToAnsi';
import { resetConfigCacheForTests, resolveConfig, saveConfigPatch } from './questConfig';
import { characterKeyFor, createQuestHost, resolveHomeFor } from './questHost';
import { startAffiliation, stopAffiliation } from './affiliation';
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { __resetForTests as resetRoomData, setRoomData } from '../room/roomDataStore';
import { createRecallKingdom, setSharedRecallKingdom } from './recallKingdom';

let mockKey: string | null = null;
jest.mock('../character/characterStore', () => ({
  currentCharacterKey: () => mockKey,
  getCharacterState: () => ({ key: mockKey, name: null, inGame: mockKey !== null }),
  subscribeCharacter: () => () => {},
  connectionOfCharacter: (key: string) => key.slice(0, key.lastIndexOf('::')),
}));

let off: Array<() => void> = [];
afterEach(() => {
  off.forEach((fn) => fn());
  off = [];
});
beforeEach(() => {
  window.localStorage.clear();
  resetConfigCacheForTests();
  mockKey = 'conn-a::ann';
});

describe('characterKeyFor', () => {
  it('is the character in the game when it is on this connection, and null for another connection or none', () => {
    expect(characterKeyFor('conn-a')).toBe('conn-a::ann');
    expect(characterKeyFor('conn-b')).toBeNull();
    mockKey = null;
    expect(characterKeyFor('conn-a')).toBeNull();
  });
});

describe('createQuestHost: the room the game last named', () => {
  beforeEach(() => resetRoomData());

  it('is null before any room was said, and the title of the last room after', () => {
    const host = createQuestHost('conn-a');
    expect(host.roomTitle?.()).toBeNull();
    setRoomData({ room: 'Chamber of Repose', sector: 'inside', exits: [] } as never);
    expect(host.roomTitle?.()).toBe('Chamber of Repose');
  });

  it('is null for a room with no title', () => {
    setRoomData({ room: '', sector: 'inside', exits: [] } as never);
    expect(createQuestHost('conn-a').roomTitle?.()).toBeNull();
  });

  it('has a room key of the title, sector and exits, the same whatever order the exits come in, and null with no room (RUNLOOP-16)', () => {
    const host = createQuestHost('conn-a');
    expect(host.roomKey?.()).toBeNull();
    setRoomData({ room: 'Hall', sector: 'inside', exits: ['n', 'e'] } as never);
    const hall = host.roomKey?.();
    expect(hall).toEqual(expect.any(String));
    setRoomData({ room: 'Hall', sector: 'inside', exits: ['e', 'n'] } as never);
    expect(host.roomKey?.()).toBe(hall);
    setRoomData({ room: 'Hall', sector: 'inside', exits: ['n'] } as never);
    expect(host.roomKey?.()).not.toBe(hall); // another set of exits is another room
    setRoomData({ room: 'Hall' } as never);
    expect(host.roomKey?.()).toEqual(expect.any(String)); // a room said with no sector or exits still has a key
    setRoomData({ room: '', sector: 'inside', exits: [] } as never);
    expect(host.roomKey?.()).toBeNull();
  });
});

describe('createQuestHost', () => {
  it('reads the layered settings for the character on its connection each time it is asked', () => {
    saveConfigPatch({ kind: 'user' }, { beeContainer: 'chest' });
    saveConfigPatch({ kind: 'character', characterKey: 'conn-a::ann' }, { beeContainer: 'sack' });
    const host = createQuestHost('conn-a');
    expect(host.getConfig().beeContainer).toBe('sack');
    mockKey = null;
    expect(host.getConfig().beeContainer).toBe('chest');
  });

  it('updateConfig writes the user layer, keeping only what differs from the defaults', () => {
    const host = createQuestHost('conn-a');
    host.updateConfig({ debug: true, homeLocation: 'auto' });
    expect(resolveConfig(null).debug).toBe(true);
    expect(JSON.parse(window.localStorage.getItem('questing-user-v1')!)).toEqual({ debug: true });
  });

  it("keeps the clears of each character apart, and the user's own list when no character is in the game (E64)", () => {
    const host = createQuestHost('conn-a');
    expect(host.loadClears!()).toEqual([]);
    host.saveClears!([1, 2, 3]);
    expect(host.loadClears!()).toEqual([1, 2, 3]);
    expect(JSON.parse(window.localStorage.getItem('questing-clears-v1:conn-a::ann')!)).toEqual([1, 2, 3]);

    mockKey = 'conn-a::bo';
    expect(host.loadClears!()).toEqual([]);
    mockKey = null;
    host.saveClears!([9]);
    expect(JSON.parse(window.localStorage.getItem('questing-clears-v1:user')!)).toEqual([9]);
    mockKey = 'conn-a::ann';
    expect(host.loadClears!()).toEqual([1, 2, 3]);
  });

  it('reads a damaged or foreign stored list as no clears', () => {
    const host = createQuestHost('conn-a');
    window.localStorage.setItem('questing-clears-v1:conn-a::ann', '{not json');
    expect(host.loadClears!()).toEqual([]);
    window.localStorage.setItem('questing-clears-v1:conn-a::ann', '{"a":1}');
    expect(host.loadClears!()).toEqual([]);
    window.localStorage.setItem('questing-clears-v1:conn-a::ann', '[5,"x",null,7]');
    expect(host.loadClears!()).toEqual([5, 7]);
  });

  it('does not stop a quest when the clears cannot be stored', () => {
    const host = createQuestHost('conn-a');
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => host.saveClears!([1])).not.toThrow();
    spy.mockRestore();
  });

  it('sends a batch as one send event per command, in order, in one synchronous run (E68)', () => {
    const seen: unknown[] = [];
    off.push(ListenEvent('shatteredarchive:send-command', (p) => seen.push(p), { key: 'test::host-batch' }));
    createQuestHost('conn-a').sendBatch!(['open cab', 'get all cab', 'recall']);
    expect(seen).toEqual([
      { cmd: 'open cab', connectionId: 'conn-a' },
      { cmd: 'get all cab', connectionId: 'conn-a' },
      { cmd: 'recall', connectionId: 'conn-a' },
    ]);
  });

  it('tells the listener the name of each user timer that fires, until released', () => {
    const names: string[] = [];
    const release = createQuestHost('conn-a').onUserTimer!((name) => names.push(name));
    DispatchEvent('shatteredarchive:user-timer-fired', { id: 'm1', name: 'food', intervalMs: 1000, at: 1 });
    DispatchEvent('shatteredarchive:user-timer-fired', { id: 'm2', intervalMs: 1000, at: 2 }); // no name: a generic one
    release();
    DispatchEvent('shatteredarchive:user-timer-fired', { id: 'm1', name: 'food', intervalMs: 1000, at: 3 });
    expect(names).toEqual(['food', 'a timer']);
  });

  it('sends a command as a send event for its connection', () => {
    const seen: unknown[] = [];
    off.push(ListenEvent('shatteredarchive:send-command', (p) => seen.push(p), { key: 'test::host-send' }));
    createQuestHost('conn-a').sendCommand('recall');
    expect(seen).toEqual([{ cmd: 'recall', connectionId: 'conn-a' }]);
  });

  it('writes terminal text as ANSI, marked as written by a script so it bypasses the omit rules', () => {
    const seen: Array<{ rawText: string; fromUserScript: boolean }> = [];
    off.push(
      ListenEvent<{ rawText: string; fromUserScript: boolean }>(
        'shatteredarchive:write-terminal',
        (p) => seen.push(p),
        {
          key: 'test::host-write',
        },
      ),
    );
    createQuestHost('conn-a').writeTerminal('{G[QuestBot] hello{x\n');
    expect(seen).toHaveLength(1);
    expect(seen[0].rawText).toContain('hello');
    expect(seen[0].rawText).toContain('\x1b[');
    expect(seen[0].rawText).not.toContain('{G');
    expect(seen[0].fromUserScript).toBe(true);
  });

  it('a line that cannot be drawn is dropped without throwing, and nothing is written', () => {
    const seen: unknown[] = [];
    off.push(ListenEvent('shatteredarchive:write-terminal', (p) => seen.push(p), { key: 'test::host-write-bad' }));
    const draw = jest.spyOn(dslToAnsi, 'renderDslToAnsi').mockImplementation(() => {
      throw new Error('cannot draw');
    });
    try {
      expect(() => createQuestHost('conn-a').writeTerminal('text')).not.toThrow();
    } finally {
      draw.mockRestore();
    }
    expect(seen).toEqual([]);
  });
});

describe('resolveHomeFor (plan P6)', () => {
  const ANN = { kind: 'character', characterKey: 'conn-a::ann' } as const;
  const login = (payload: Record<string, unknown>) => DispatchEvent('game:character-login', payload);
  beforeEach(() => startAffiliation());
  afterEach(() => {
    stopAffiliation();
    setSharedRecallKingdom(null);
  });

  it('is none when nothing says which home, and the host carries it for the engine', () => {
    expect(resolveHomeFor('conn-a')).toEqual({ home: null });
    expect(createQuestHost('conn-a').resolveHome()).toEqual({ home: null });
  });

  it('comes from the clan or kingdom the login named, for the character on this connection only', () => {
    login({ name: 'Ann', is_clan: true, clan: 'Darkonin', is_kingdom: false });
    expect(resolveHomeFor('conn-a')).toEqual({ home: 'darkonin', source: 'affiliation' });
    expect(resolveHomeFor('conn-b')).toEqual({ home: null }); // another connection's character is never read
  });

  it("the character's own choice wins over the affiliation, and the user's default is used only after both", () => {
    login({ name: 'Ann', is_clan: true, clan: 'Darkonin', is_kingdom: false });
    saveConfigPatch({ kind: 'user' }, { homeLocation: 'verm' });
    expect(resolveHomeFor('conn-a').home).toBe('darkonin');
    saveConfigPatch(ANN, { homeLocation: 'thaxanos' });
    expect(resolveHomeFor('conn-a')).toEqual({ home: 'thaxanos', source: 'choice' });
    mockKey = null;
    expect(resolveHomeFor('conn-a')).toEqual({ home: 'verm', source: 'user-default' });
  });

  it("a character set to automatic does not fall back to the user's own home", () => {
    saveConfigPatch({ kind: 'user' }, { homeLocation: 'verm' });
    saveConfigPatch(ANN, { homeLocation: 'auto' });
    expect(resolveHomeFor('conn-a')).toEqual({ home: null });
  });

  it('a renegade is placed by the recall kingdom, a guess that a known affiliation never loses to (E49, E50)', async () => {
    const recall = createRecallKingdom({
      recallRoomId: () => 'r1',
      areaOfRoom: async () => 'a1',
      kingdomName: async () => 'Verminasia',
    });
    await recall.refresh();
    setSharedRecallKingdom(recall);
    login({ name: 'Ann', is_clan: false, is_kingdom: false });
    expect(resolveHomeFor('conn-a')).toEqual({ home: 'verm', source: 'recall-guess' });
    login({ name: 'Ann', is_clan: true, clan: 'Wargar', is_kingdom: false });
    expect(resolveHomeFor('conn-a')).toEqual({ home: 'wargar', source: 'affiliation', recallHome: 'verm' });
  });
});
