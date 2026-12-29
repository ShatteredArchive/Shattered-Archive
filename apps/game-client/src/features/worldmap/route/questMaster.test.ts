// apps/game-client/src/features/worldmap/route/questMaster.test.ts
// The task master's room is found by following the quest bot's directions from the recall room, which is learned from a sent recall. Rooms are invented.
import type { RouteEdge, RouteExpansion, RouteGraph } from '@shatteredarchive/shattered-maps-core';
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import type { Location } from '../session';
import {
  createRecallTracker,
  findHomeTaskMaster,
  findTaskMasters,
  followDirections,
  RECALL_WINDOW_MS,
  type RecallTracker,
  type TaskMasterSources,
} from './questMaster';

const edge = (dir: RouteEdge['dir'], to: string, state?: RouteEdge['state']): RouteEdge => ({
  to,
  dir,
  kind: 'exit',
  ...(state ? { state } : {}),
});

/** A line of rooms r1 -N-> r2 -E-> r3 (in another area) -N-> r4, with some bad links. */
function graph(
  rooms: Record<string, RouteEdge[]>,
  failing: Record<string, 'unmapped' | 'error' | 'limit'> = {},
): RouteGraph {
  return {
    expand: async (id): Promise<RouteExpansion> => {
      if (failing[id]) return { ok: false, reason: failing[id] };
      const edges = rooms[id];
      return edges
        ? { ok: true, node: { id, areaId: id === 'r3' || id === 'r4' ? 'b' : 'a', edges } }
        : { ok: false, reason: 'unmapped' };
    },
  };
}

const LINE = graph({
  r1: [edge('N', 'r2'), edge('S', 'x1')],
  r2: [edge('E', 'r3', 'candidate'), edge('W', 'x2', 'unknown-target'), edge('N', 'x3', 'conflict')],
  r3: [edge('N', 'r4', 'confirmed')],
  r4: [],
});

describe('followDirections', () => {
  it('ends on the room the directions lead to, across areas, taking a candidate or confirmed link', async () => {
    expect(await followDirections(LINE, 'r1', ['n', 'e', 'n'])).toBe('r4');
    expect(await followDirections(LINE, 'r1', ['N', ' E '])).toBe('r3');
  });

  it('is the start room when there is nothing to follow', async () => {
    expect(await followDirections(LINE, 'r1', [])).toBe('r1');
  });

  it('never crosses a link the map is unsure of: unknown-target and conflict give no room (MAPID-06)', async () => {
    expect(await followDirections(LINE, 'r1', ['n', 'w'])).toBeNull();
    expect(await followDirections(LINE, 'r1', ['n', 'n'])).toBeNull();
  });

  it.each([
    ['a step with no exit that way', ['n', 's']],
    ['a word that is not a direction', ['n', 'open east']],
    ['a room the map does not have', ['s', 'n']],
  ])('gives no room for %s, rather than a guess', async (_name, directions) => {
    expect(await followDirections(LINE, 'r1', directions)).toBeNull();
  });

  it.each(['unmapped', 'error', 'limit'] as const)('gives no room when a room cannot be read (%s)', async (reason) => {
    const g = graph({ r1: [edge('N', 'r2')], r2: [edge('N', 'r3')] }, { r2: reason });
    expect(await followDirections(g, 'r1', ['n', 'n'])).toBeNull();
  });

  it('does not take a shortcut for an exit', async () => {
    const g = graph({ r1: [{ to: 'z', dir: null, kind: 'shortcut' }, edge('N', 'r2')], r2: [] });
    expect(await followDirections(g, 'r1', ['n'])).toBe('r2');
  });
});

describe('the recall tracker', () => {
  let listeners: ((location: Location) => void)[];
  let time: number;
  let world: string;
  let tracker: RecallTracker;
  let release: () => void;

  const located = (roomId: string, sure = true): Location =>
    ({ status: 'located', roomIds: [roomId], sure }) as unknown as Location;
  const arrive = (location: Location): void => listeners.forEach((listener) => listener(location));
  const type = (text: string): void => DispatchEvent('shatteredarchive:command-sent', { text });
  const BOUND = 'You will now recall to this room.\r\n';
  const hear = (text: string, extra: object = {}): void =>
    DispatchEvent('shatteredarchive:raw-data', { text, ...extra });

  beforeEach(() => {
    listeners = [];
    time = 1000;
    world = 'dsl';
    tracker = createRecallTracker({
      position: {
        onPlaced: (listener) => {
          const own = (location: Location) => listener(location, undefined);
          listeners.push(own);
          return () => void (listeners = listeners.filter((l) => l !== own));
        },
      },
      world: () => world,
      now: () => time,
    });
    release = tracker.bind();
  });
  afterEach(() => release());

  it('knows nothing until a recall has been followed by an arrival', () => {
    expect(tracker.recallRoomId()).toBeNull();
    arrive(located('a1'));
    expect(tracker.recallRoomId()).toBeNull();
    type('recall');
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('remembers the room the locator is sure of after a sent recall, however the recall was typed', () => {
    type('  RECALL ');
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('ignores a place it is not sure of, and keeps waiting for one (MAPID-02)', () => {
    type('recall');
    arrive(located('r1', false));
    arrive({ status: 'unmapped' } as Location);
    expect(tracker.recallRoomId()).toBeNull();
    arrive(located('r2'));
    expect(tracker.recallRoomId()).toBe('r2');
  });

  it('only waits a short while for the arrival', () => {
    type('recall');
    time += RECALL_WINDOW_MS + 1;
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('takes the first sure arrival only: later moves do not change where recall leads', () => {
    type('recall');
    arrive(located('r1'));
    arrive(located('r5'));
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it.each(['recalled', 'cast word of recall', 'recall now', 'say recall'])('does not take %s for a recall', (text) => {
    type(text);
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('cancels the wait when a move is sent first: the arrival then is not the recall room', () => {
    type('recall');
    type('n');
    arrive(located('r9'));
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('replaces the room at every later recall (a rebound recall point is picked up at the next recall)', () => {
    type('recall');
    arrive(located('r1'));
    type('recall');
    arrive(located('r7'));
    expect(tracker.recallRoomId()).toBe('r7');
  });

  it.each(['bind', 'bind soul', 'BIND'])('forgets the room when %s is sent, as the recall point may change', (text) => {
    type('recall');
    arrive(located('r1'));
    type(text);
    expect(tracker.recallRoomId()).toBeNull();
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('does not forget on a word that only starts with bind', () => {
    type('recall');
    arrive(located('r1'));
    type('binder');
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('says nothing about a room of another world', () => {
    type('recall');
    arrive(located('r1'));
    world = 'simulacrum';
    expect(tracker.recallRoomId()).toBeNull();
    world = 'dsl';
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('forgets the room and a pending recall when the connection closes', () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    type('recall');
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBe('r1');
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    expect(tracker.recallRoomId()).toBeNull();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    type('recall');
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    arrive(located('r2'));
    expect(tracker.recallRoomId()).toBeNull();
    stopGate();
  });

  it('stops listening once released', () => {
    release();
    type('recall');
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBeNull();
    expect(listeners).toEqual([]);
    release = tracker.bind();
  });

  it('ignores a sent line that carries no text', () => {
    type('recall');
    DispatchEvent('shatteredarchive:command-sent', {});
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('takes the room the player stands in for the recall room when the game confirms a bind, without a recall', () => {
    arrive(located('r4'));
    type('bind');
    expect(tracker.recallRoomId()).toBeNull();
    hear(BOUND);
    expect(tracker.recallRoomId()).toBe('r4');
  });

  it('replaces the recall room at a rebind: the new stone, not the old one', () => {
    type('recall');
    arrive(located('r1'));
    arrive(located('r6'));
    type('bind');
    hear(BOUND);
    expect(tracker.recallRoomId()).toBe('r6');
    type('recall');
    arrive(located('r9'));
    expect(tracker.recallRoomId()).toBe('r9');
  });

  it('reads the confirmation however the text is split or coloured, and with a prompt in front', () => {
    arrive(located('r4'));
    hear('You will now recall');
    expect(tracker.recallRoomId()).toBeNull();
    hear(' to this room.\r\n');
    expect(tracker.recallRoomId()).toBe('r4');
    arrive(located('r5'));
    hear('\u001b[0m<20/20hp 100/100m 38/100mv 1850tnl> You will now recall to this room.\r\n');
    expect(tracker.recallRoomId()).toBe('r5');
  });

  it('does not learn a room the locator is not sure of, and drops the old one it can no longer vouch for (MAPID-02)', () => {
    type('recall');
    arrive(located('r1'));
    arrive(located('r2', false));
    hear(BOUND);
    expect(tracker.recallRoomId()).toBeNull();
    arrive({ status: 'unmapped' } as Location);
    hear(BOUND);
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('does not learn from another player quoting the line, or from a line a script wrote', () => {
    arrive(located('r4'));
    hear("Bob says 'You will now recall to this room.'\r\n");
    hear(BOUND, { fromUserScript: true });
    hear('\r\n');
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('takes the confirmation as the answer to a waiting recall too: the wait ends', () => {
    type('recall');
    arrive(located('r4'));
    type('recall');
    hear(BOUND);
    arrive(located('r8'));
    expect(tracker.recallRoomId()).toBe('r4');
  });

  it('forgets a half-heard line when the connection closes', () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    arrive(located('r4'));
    hear('You will now recall');
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    arrive(located('r4'));
    hear(' to this room.\r\n');
    expect(tracker.recallRoomId()).toBeNull();
    stopGate();
  });

  it('says nothing about the confirmed room in another world', () => {
    arrive(located('r4'));
    hear(BOUND);
    world = 'simulacrum';
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('ignores a heard event that carries no text', () => {
    arrive(located('r4'));
    DispatchEvent('shatteredarchive:raw-data', {});
    expect(tracker.recallRoomId()).toBeNull();
    hear(BOUND);
    expect(tracker.recallRoomId()).toBe('r4');
  });

  it('ignores the game repeating the room the player left by recall: the arrival is the next room (E22)', () => {
    arrive(located('r4'));
    type('get all cab');
    type('recall');
    arrive(located('r4'));
    expect(tracker.recallRoomId()).toBeNull();
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('still takes the room the player is already in when the place they left was not one the locator was sure of', () => {
    arrive(located('r4', false));
    type('recall');
    arrive(located('r4'));
    expect(tracker.recallRoomId()).toBe('r4');
  });

  it('keeps waiting through a repeated room, but only for the window (E22)', () => {
    arrive(located('r4'));
    type('recall');
    arrive(located('r4'));
    time += RECALL_WINDOW_MS + 1;
    arrive(located('r1'));
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('sends nothing to the game while it learns', () => {
    const sent = jest.fn();
    const stop = ListenEvent('shatteredarchive:send-command', sent, { key: 'test::recall-sent' });
    type('recall');
    arrive(located('r1'));
    type('bind');
    expect(sent).not.toHaveBeenCalled();
    stop();
  });
});

describe('the recall tracker with a kept room', () => {
  let listeners: ((location: Location) => void)[];
  let kept: Map<string, string | null>;
  let tracker: RecallTracker;
  let release: () => void;
  let world: string;
  const located = (roomId: string): Location => ({ status: 'located', roomIds: [roomId], sure: true }) as unknown as Location;
  const arrive = (location: Location): void => listeners.forEach((listener) => listener(location));
  const type = (text: string): void => DispatchEvent('shatteredarchive:command-sent', { text });

  const make = (): void => {
    listeners = [];
    tracker = createRecallTracker({
      position: {
        onPlaced: (listener) => {
          const own = (location: Location) => listener(location, undefined);
          listeners.push(own);
          return () => void (listeners = listeners.filter((l) => l !== own));
        },
      },
      world: () => world,
      saved: {
        load: (w) => kept.get(w) ?? null,
        save: (w, roomId) => void kept.set(w, roomId),
      },
    });
    release = tracker.bind();
  };

  beforeEach(() => {
    kept = new Map();
    world = 'dsl';
    make();
  });
  afterEach(() => release());

  it('keeps the room it learned, and a tracker made after a reload knows it with no recall typed', () => {
    type('recall');
    arrive(located('r1'));
    expect(kept.get('dsl')).toBe('r1');
    release();
    make(); // the page was loaded again: nothing learned in this session
    expect(tracker.recallRoomId()).toBe('r1');
  });

  it('keeps it when the connection closes (a new login), unlike the room learned in the session', () => {
    const stopGate = startSessionGate();
    DispatchEvent('game:remote-server:open', { host: 'test', port: 1 });
    type('recall');
    arrive(located('r1'));
    DispatchEvent('game:remote-server:close', { host: 'test', port: 1 });
    expect(tracker.recallRoomId()).toBe('r1');
    stopGate();
  });

  it('forgets the kept room when a bind is sent, since the recall point may be about to change', () => {
    type('recall');
    arrive(located('r1'));
    type('bind');
    expect(kept.get('dsl')).toBeNull();
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('keeps the room the game says is the new recall point', () => {
    arrive(located('r5'));
    DispatchEvent('shatteredarchive:raw-data', { text: 'You will now recall to this room.\r\n' });
    expect(kept.get('dsl')).toBe('r5');
  });

  it('does not lend a kept room of one world to another', () => {
    type('recall');
    arrive(located('r1'));
    world = 'other';
    expect(tracker.recallRoomId()).toBeNull();
  });

  it('prefers what the session learned over what was kept', () => {
    kept.set('dsl', 'old');
    type('recall');
    arrive(located('r2'));
    expect(tracker.recallRoomId()).toBe('r2');
  });
});

describe('findTaskMasters', () => {
  const PATH = { home: 'Wargar', directions: ['n', 'e'] };
  const signal = new AbortController().signal;
  let graphAsked: number;
  const sources = (extra: Partial<TaskMasterSources> = {}): TaskMasterSources => ({
    path: () => PATH,
    recallRoomId: () => 'r1',
    givers: async () => ['g1'],
    graph: async () => {
      graphAsked += 1;
      return LINE;
    },
    ...extra,
  });
  beforeEach(() => {
    graphAsked = 0;
  });

  it('lists the rooms where quests were given, then the room the path leads to from the recall room', async () => {
    expect(await findTaskMasters(sources(), signal)).toEqual({ roomIds: ['g1', 'r3'], path: PATH, recallKnown: true });
  });

  it('lists a room once when the path leads to a room quests were given in', async () => {
    const found = await findTaskMasters(sources({ givers: async () => ['r3', 'g2'] }), signal);
    expect(found.roomIds).toEqual(['r3', 'g2']);
  });

  it('gives the path room alone when no quest was given anywhere yet', async () => {
    const found = await findTaskMasters(sources({ givers: async () => [] }), signal);
    expect(found.roomIds).toEqual(['r3']);
  });

  it('keeps the learned rooms and asks nothing of the map when the plugin has no path (E4)', async () => {
    const found = await findTaskMasters(sources({ path: () => null }), signal);
    expect(found).toEqual({ roomIds: ['g1'], path: null, recallKnown: true });
    expect(graphAsked).toBe(0);
  });

  it('keeps the learned rooms and asks nothing of the map when the recall room is not known', async () => {
    const found = await findTaskMasters(sources({ recallRoomId: () => null }), signal);
    expect(found).toEqual({ roomIds: ['g1'], path: PATH, recallKnown: false });
    expect(graphAsked).toBe(0);
  });

  it('keeps the learned rooms when the path cannot be followed, or the map cannot be read (E2)', async () => {
    const lost = await findTaskMasters(sources({ path: () => ({ home: 'Wargar', directions: ['w', 'w'] }) }), signal);
    expect(lost.roomIds).toEqual(['g1']);
    const none = await findTaskMasters(sources({ graph: async () => null }), signal);
    expect(none.roomIds).toEqual(['g1']);
  });

  it('does not ask the map once the lookup has been dropped', async () => {
    const stop = new AbortController();
    stop.abort();
    const found = await findTaskMasters(sources(), stop.signal);
    expect(found.roomIds).toEqual(['g1']);
    expect(graphAsked).toBe(0);
  });
});

describe('findHomeTaskMaster', () => {
  const signal = new AbortController().signal;
  const sources = (extra: Partial<TaskMasterSources> = {}) => ({
    path: () => ({ home: 'Wargar', directions: ['n', 'e'] }),
    recallRoomId: () => 'r1' as string | null,
    graph: async () => LINE,
    ...extra,
  });

  it('is the room the home walk leads to from the recall room', async () => {
    expect(await findHomeTaskMaster(sources(), signal)).toBe('r3');
  });

  it.each([
    ['no walk is shared', { path: () => null }],
    ['the recall room is not known', { recallRoomId: () => null }],
    ['the map cannot be read', { graph: async () => null }],
  ])('is unknown when %s', async (_why, extra) => {
    expect(await findHomeTaskMaster(sources(extra), signal)).toBeNull();
  });
});
