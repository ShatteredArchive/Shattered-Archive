/**
 * @jest-environment jsdom
 */
// siteApi.ts reads import.meta.env, which the jest transform does not support; nothing here touches the network.
jest.mock('../../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import { startSessionGate } from '../../connection/sessionGate';
import { DispatchEvent, ListenEvent } from '../../event-emitter/event-dispatcher';
import { movementTracker } from '../../movement/movementTracker';
import { __resetForTests as resetRoomData, setRoomData } from '../../room/roomDataStore';
import type { LoadedArea } from '../api';
import type { Scope } from '../fog/identity';
import { startVisitRecorder } from '../fog/visitRecorder';
import { createVisitStore } from '../fog/visits';
import type { Location, Observation, ObserveOptions, WorldMapSession } from '../session';
import { createPositionService, MAX_QUEUED, type PositionService } from './positionService';

const area = { id: 'town' } as unknown as LoadedArea;
const located = (roomId: string, sure = true): Location => ({
  status: 'located',
  area,
  roomIds: [roomId],
  rooms: [{ id: roomId, confidence: sure ? 1 : 0.5 }],
  z: 0,
  exact: true,
  sure,
});

interface Call {
  observation: Observation;
  signal: AbortSignal;
  options: ObserveOptions;
  resolve: (l: Location | null) => void;
  reject: (e: unknown) => void;
}

/** A session whose answers the test gives by hand, so order and overlap can be controlled. */
function manualSession() {
  const calls: Call[] = [];
  const session = {
    observe: jest.fn(
      (observation: Observation, signal: AbortSignal, options: ObserveOptions) =>
        new Promise<Location | null>((resolve, reject) =>
          calls.push({ observation, signal, options, resolve, reject }),
        ),
    ),
    setHere: jest.fn((_area: LoadedArea, roomId: string) => (roomId === 'wrong' ? null : located(roomId))),
    reset: jest.fn(),
  };
  return { session: session as typeof session & WorldMapSession, calls };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

const room = (name: string, exits: string[] = ['n']) => ({ room: name, sector: 'inside', exits });
const enter = (name: string, exits?: string[]) => DispatchEvent('game:room-data', room(name, exits));
const command = (text: string) => DispatchEvent('shatteredarchive:command-sent', { text });
const text = (chunk: string) => DispatchEvent('shatteredarchive:raw-data', { text: chunk, rawText: chunk });

let release: (() => void)[] = [];
let world = 'dsl';
let scope: Scope = { world: 'dsl', account: 'a', character: 'Aldric-M' };
let worldListener: (() => void) | undefined;
let roomsListener: (() => void) | undefined;

function make(manual = manualSession(), sessions?: () => WorldMapSession): PositionService {
  const service = createPositionService({
    session: sessions ?? (() => manual.session),
    scope: () => ({ ...scope, world }),
    watchWorld: (listener) => {
      worldListener = listener;
      return () => (worldListener = undefined);
    },
    watchRooms: (listener) => {
      roomsListener = listener;
      return () => (roomsListener = undefined);
    },
  });
  release.push(service.bind());
  return service;
}

beforeEach(() => {
  world = 'dsl';
  resetRoomData();
  release.push(movementTracker.bind(), startSessionGate());
});
afterEach(() => {
  for (const off of release.reverse()) off();
  release = [];
});

describe('position service: one arrival, one step', () => {
  it('gives each arrival to the session once, with its move, however many consumers there are', async () => {
    const manual = manualSession();
    const service = make(manual);
    const renders = jest.fn();
    service.subscribe(renders);
    release.push(startVisitRecorder({ store: createVisitStore(memoryKvStore()), service }));
    release.push(service.bind()); // a window on top of the app's own binding

    enter('Gate', ['east']);
    command('e');
    enter('Corridor', ['east', 'west']);
    manual.calls[0].resolve(located('gate'));
    await settle();
    expect(manual.session.observe).toHaveBeenCalledTimes(2);
    expect(manual.calls[0].observation).toEqual({ title: 'Gate', exits: ['east'], move: null, changed: true });
    expect(manual.calls[1].observation).toMatchObject({ title: 'Corridor', move: 'E', changed: true });
    manual.calls[1].resolve(located('c1'));
    await settle();
    expect(service.get()).toEqual({ phase: 'done', title: 'Corridor', location: located('c1') });
    expect(renders).toHaveBeenCalled();
  });

  it('leaves the other listeners of the same events working', async () => {
    const seen: string[] = [];
    for (const name of ['game:room-data', 'shatteredarchive:raw-data', 'shatteredarchive:command-sent']) {
      release.push(ListenEvent(name, () => void seen.push(name), { key: `test::${name}` }));
    }
    make();
    text('x\n');
    command('look');
    enter('Gate');
    expect(seen).toEqual(['shatteredarchive:raw-data', 'shatteredarchive:command-sent', 'game:room-data']);
  });

  it('reads the description printed before the arrival, and not what came before the last command', async () => {
    const manual = manualSession();
    make(manual);
    text('Cell\r\nOld words.\r\n[Exits: north]\r\n');
    command('n');
    text('Cell\r\n  Fresh straw.\r\n [Exits: north]\r\n<5/5 hp ');
    enter('Cell');
    expect(manual.calls[0].observation.description).toBe('Fresh straw.');
  });

  it('does nothing for the repeated room data of a prompt, but looks again when a description was printed', async () => {
    const manual = manualSession();
    const service = make(manual);
    const renders = jest.fn();
    service.subscribe(renders);
    enter('Hall');
    manual.calls[0].resolve({ status: 'unmapped' });
    await settle();
    renders.mockClear();
    enter('Hall');
    enter('Hall');
    await settle();
    expect(manual.session.observe).toHaveBeenCalledTimes(1);
    expect(renders).not.toHaveBeenCalled();
    text('Hall\nDusty.\n[Exits: north]\n');
    enter('Hall');
    await settle();
    expect(manual.calls[1].observation).toMatchObject({ changed: false, move: null, description: 'Dusty.' });
  });

  it('counts another description under the same room data as a changed view, and a prompt as nothing', async () => {
    const manual = manualSession();
    make(manual);
    const described = (words: string) => {
      text(`Cell\r\n  ${words}\r\n [Exits: north]\r\n`);
      enter('Cell');
    };
    const answer = async (i: number) => {
      await settle();
      manual.calls[i].resolve({ status: 'unmapped' });
      await settle();
    };
    described('Fresh straw.');
    await answer(0);
    enter('Cell'); // the prompt repeats the room data with no text
    described('A puddle.'); // the same room data, another text
    await answer(1);
    described('a  puddle.');
    await answer(2);
    enter('Cell', ['east']); // new room data without text: the old text says nothing about it
    await answer(3);
    text('Cell\r\n  Fresh straw.\r\n [Exits: east]\r\n');
    enter('Cell', ['east']);
    await answer(4);
    expect(manual.calls.map((c) => c.observation.changed)).toEqual([true, true, false, true, false]);
  });

  it('tells the session to follow the trail only for the last of the arrivals that wait', async () => {
    const hurried: (boolean | undefined)[] = [];
    const release: (() => void)[] = [];
    const session = {
      observe: jest.fn(async (_seen: unknown, _signal: unknown, options?: { hurried?: () => boolean }) => {
        await new Promise<void>((resolve) => release.push(resolve));
        hurried.push(options?.hurried?.());
        return { status: 'unmapped' as const };
      }),
      setHere: jest.fn(),
      reset: jest.fn(),
      forget: jest.fn(),
    };
    make(manualSession(), () => session);
    enter('One');
    enter('Two');
    enter('Three');
    for (let i = 0; i < 3; i += 1) {
      await settle();
      release[i]();
      await settle();
    }
    expect(hurried).toEqual([true, true, false]);
  });

  it('tries again on a repeat while the map could not be used', async () => {
    const manual = manualSession();
    make(manual);
    enter('Hall');
    manual.calls[0].resolve({ status: 'unavailable', reason: 'offline', message: 'x' });
    await settle();
    enter('Hall');
    await settle();
    expect(manual.session.observe).toHaveBeenCalledTimes(2);
  });

  it('keeps the order when arrivals are faster than the answers, never cancelling one', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('A');
    command('n');
    enter('B');
    expect(manual.calls).toHaveLength(1);
    expect(manual.calls[0].signal.aborted).toBe(false);
    expect(manual.calls[0].options.skipSearch?.()).toBe(true); // a newer arrival waits
    manual.calls[0].resolve(null);
    await settle();
    expect(manual.calls[1].observation.title).toBe('B');
    expect(manual.calls[1].options.skipSearch?.()).toBe(false);
    expect(service.get()).toEqual({ phase: 'loading', title: 'B' });
  });

  it('gives up the walk and takes the newest room when too many wait', async () => {
    const manual = manualSession();
    make(manual);
    for (let i = 0; i <= MAX_QUEUED + 1; i += 1) enter(`R${i}`);
    expect(manual.calls[0].signal.aborted).toBe(true);
    expect(manual.session.reset).toHaveBeenCalledTimes(1);
    expect(manual.calls).toHaveLength(2);
    expect(manual.calls[1].observation.title).toBe(`R${MAX_QUEUED + 1}`);
    manual.calls[0].resolve(located('late'));
    await settle();
    manual.calls[1].resolve(located('new'));
    await settle();
    expect(manual.session.observe).toHaveBeenCalledTimes(2);
  });

  it('says the map could not be used when the session fails, and carries on', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('A');
    manual.calls[0].reject(new Error('boom'));
    await settle();
    expect(service.get()).toMatchObject({ phase: 'done', location: { status: 'unavailable', reason: 'error' } });
    enter('B');
    expect(manual.calls).toHaveLength(2);
  });

  it('ignores an arrival with no title, and text events that carry none', async () => {
    const manual = manualSession();
    make(manual);
    DispatchEvent('game:room-data', { room: '  ' });
    DispatchEvent('game:room-data', {});
    DispatchEvent('shatteredarchive:raw-data', {});
    expect(manual.session.observe).not.toHaveBeenCalled();
  });

  it('says nothing about a failure that arrives after everything started again', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('A');
    roomsListener?.();
    manual.calls[0].reject(new Error('late'));
    await settle();
    expect(service.get()).toEqual({ phase: 'loading', title: 'A' }); // the fresh look, still waiting
    expect(manual.calls).toHaveLength(2);
  });

  it('starts from the room the game last reported', () => {
    setRoomData(room('Market Square'));
    const manual = manualSession();
    make(manual);
    expect(manual.calls[0].observation).toMatchObject({ title: 'Market Square', move: null, changed: true });
  });
});

describe('position service: starting again', () => {
  it('forgets the walk, the waiting rooms and the text when the connection drops', async () => {
    const manual = manualSession();
    const service = make(manual);
    DispatchEvent('game:remote-server:open', { host: 'h', port: 1 });
    enter('A');
    enter('B');
    text('C\nOld.\n[Exits: north]\n');
    DispatchEvent('game:remote-server:close', {});
    expect(manual.calls[0].signal.aborted).toBe(true);
    expect(manual.session.reset).toHaveBeenCalledTimes(1);
    expect(service.get()).toEqual({ phase: 'idle' });
    manual.calls[0].resolve(located('a'));
    await settle();
    expect(service.get()).toEqual({ phase: 'idle' });
    expect(manual.session.observe).toHaveBeenCalledTimes(1);
    DispatchEvent('game:remote-server:open', { host: 'h', port: 1 });
    expect(manual.session.reset).toHaveBeenCalledTimes(1); // only a drop resets
    enter('C');
    expect(manual.calls[1].observation.description).toBeUndefined();
  });

  it('uses the session and scope of the world the arrival happened in', async () => {
    const dsl = manualSession();
    const other = manualSession();
    const service = make(dsl, () => (world === 'dsl' ? dsl.session : other.session));
    const scopes: (Scope | undefined)[] = [];
    service.onPlaced((_location, at) => scopes.push(at));
    setRoomData(room('Here'));
    world = 'sandbox';
    worldListener?.();
    expect(other.calls[0].observation.title).toBe('Here');
    expect(other.session.reset).not.toHaveBeenCalled(); // a session never used has nothing to forget
    scope = { ...scope, character: 'Mira-F' };
    enter('There');
    scope = { ...scope, character: 'Aldric-M' };
    other.calls[0].resolve(located('x'));
    await settle();
    other.calls[1].resolve(located('y'));
    await settle();
    expect(scopes.map((s) => [s?.world, s?.character])).toEqual([
      ['sandbox', 'Aldric-M'],
      ['sandbox', 'Mira-F'],
    ]);
  });

  it('looks again from nothing when the player’s own rooms change', async () => {
    const manual = manualSession();
    make(manual);
    setRoomData(room('Attic'));
    enter('Attic');
    manual.calls[0].resolve({ status: 'unmapped' });
    await settle();
    roomsListener?.();
    expect(manual.session.reset).toHaveBeenCalled();
    expect(manual.calls[1].observation).toMatchObject({ title: 'Attic', changed: true });
  });

  it('stops listening and aborts when the last holder lets go', async () => {
    const manual = manualSession();
    const service = createPositionService({ session: () => manual.session });
    const first = service.bind();
    const second = service.bind();
    enter('A');
    first();
    first(); // releasing twice counts once
    expect(manual.calls[0].signal.aborted).toBe(false);
    second();
    expect(manual.calls[0].signal.aborted).toBe(true);
    enter('B');
    expect(manual.session.observe).toHaveBeenCalledTimes(1);
    expect(service.get()).toEqual({ phase: 'idle' });
  });
});

describe('position service: what the game showed for an answer', () => {
  it('gives the listeners the title, the exits and the move of the arrival an answer belongs to, and nothing for "I am here"', async () => {
    const manual = manualSession();
    const service = make(manual);
    const seen: unknown[] = [];
    service.onPlaced((_location, _scope, observed) => seen.push(observed));
    enter('Gate', ['east']);
    command('e');
    enter('Corridor', ['east', 'west']);
    manual.calls[0].resolve(located('gate'));
    await settle();
    manual.calls[1].resolve({ status: 'unmapped' });
    await settle();
    expect(seen).toEqual([
      { title: 'Gate', exits: ['east'], move: null, changed: true },
      { title: 'Corridor', exits: ['east', 'west'], move: 'E', changed: true },
    ]);
    const asked = service.setHere(area, 'h2');
    await expect(asked).resolves.toEqual({ ok: true });
    expect(seen).toHaveLength(3);
    expect(seen[2]).toBeUndefined();
  });
});

describe('position service: I am here', () => {
  it('takes its turn behind the waiting arrivals, then publishes and records the room', async () => {
    const manual = manualSession();
    const service = make(manual);
    const placed = jest.fn();
    service.onPlaced(placed);
    enter('Hall');
    const asked = service.setHere(area, 'h2');
    expect(manual.session.setHere).not.toHaveBeenCalled();
    manual.calls[0].resolve(located('h1', false));
    await expect(asked).resolves.toEqual({ ok: true });
    expect(manual.session.setHere).toHaveBeenCalledWith(area, 'h2');
    expect(service.get()).toEqual({ phase: 'done', title: 'Hall', location: located('h2') });
    expect(placed).toHaveBeenLastCalledWith(located('h2'), expect.objectContaining({ character: scope.character }));
  });

  it('refuses a room of another name without changing what is shown', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('Hall');
    manual.calls[0].resolve(located('h1'));
    await settle();
    const before = service.get();
    await expect(service.setHere(area, 'wrong')).resolves.toEqual({
      ok: false,
      message: 'The room you are in has a different name.',
    });
    expect(service.get()).toBe(before);
  });

  it('answers once when everything starts again while the room is being published', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('Hall');
    manual.calls[0].resolve(located('h1'));
    await settle();
    service.onPlaced(() => roomsListener?.()); // a listener of this very publish makes the map start over
    await expect(service.setHere(area, 'h2')).resolves.toEqual({
      ok: false,
      message: 'The map started over. Try again.',
    });
    expect(manual.session.setHere).toHaveBeenCalledWith(area, 'h2');
  });

  it('is answered, not left waiting, when everything starts again first', async () => {
    const manual = manualSession();
    const service = make(manual);
    enter('Hall');
    const asked = service.setHere(area, 'h2');
    roomsListener?.();
    await expect(asked).resolves.toEqual({ ok: false, message: 'The map started over. Try again.' });
    expect(manual.session.setHere).not.toHaveBeenCalled();
  });
});
