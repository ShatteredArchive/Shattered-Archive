// The app-scope movement tracker (bound once): it keeps the shared current-room cache, so a window opened later (the map) knows where the player
// stands even when no HUD widget that used to fill the cache is on screen; and the same bound listeners still decide every typed move.
import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { __resetForTests, getRoomData } from '../room/roomDataStore';
import { movementTracker } from './movementTracker';

type Seen = { name: string; payload: Record<string, unknown> };

describe('movementTracker, bound', () => {
  let unbind: () => void;
  let seen: Seen[];
  let stop: (() => void)[];

  beforeEach(() => {
    jest.useFakeTimers();
    __resetForTests();
    seen = [];
    stop = ['attempt', 'succeeded', 'failed'].map((kind) =>
      ListenEvent<Record<string, unknown>>(`shatteredarchive:movement-${kind}`, (payload) => void seen.push({ name: kind, payload: payload ?? {} }), { key: `test::${kind}` }),
    );
    unbind = movementTracker.bind();
  });
  afterEach(() => {
    unbind();
    stop.forEach((off) => off());
    jest.useRealTimers();
  });

  it('keeps the room of every game:room-data in the shared cache, with no HUD widget listening', () => {
    expect(getRoomData()).toBeNull();
    DispatchEvent('game:room-data', { room: 'The House of Arms', sector: 'inside', exits: ['S'] });
    expect(getRoomData()).toEqual({ room: 'The House of Arms', sector: 'inside', exits: ['S'] });
    DispatchEvent('game:room-data', { room: 'The Hall', sector: 'inside', exits: ['N', 'S'] });
    expect(getRoomData()?.room).toBe('The Hall');
  });

  it('stores an empty payload as an empty room (the map then waits for a real one) and stops when unbound', () => {
    DispatchEvent('game:room-data', null as unknown as object);
    expect(getRoomData()).toEqual({});
    unbind();
    DispatchEvent('game:room-data', { room: 'After unbind' });
    expect(getRoomData()).toEqual({});
    unbind = movementTracker.bind();
  });

  it('still decides a typed move: attempt, then success when the room changes', () => {
    DispatchEvent('game:room-data', { room: 'A', sector: 'city', exits: ['N'] });
    DispatchEvent('shatteredarchive:command-sent', { text: 'n' });
    expect(seen.map((s) => s.name)).toEqual(['attempt']);
    expect(movementTracker.pendingCount()).toBe(1);
    DispatchEvent('game:room-data', { room: 'B', sector: 'city', exits: ['S'] });
    expect(seen.map((s) => s.name)).toEqual(['attempt', 'succeeded']);
    expect(seen[1].payload).toMatchObject({ cmd: 'n', room: { room: 'B' } });
    expect(movementTracker.pendingCount()).toBe(0);
  });

  it('ignores a command that is not a move, and a payload with no text', () => {
    DispatchEvent('shatteredarchive:command-sent', { text: 'look' });
    DispatchEvent('shatteredarchive:command-sent', null as unknown as object);
    expect(seen).toEqual([]);
    expect(movementTracker.pendingCount()).toBe(0);
  });

  it('fails a move when the game says it cannot be done (a line read from the raw text)', () => {
    DispatchEvent('shatteredarchive:command-sent', { text: 'n' });
    DispatchEvent('shatteredarchive:raw-data', { text: 'Alas, you cannot go that way.\r\n' });
    expect(seen.map((s) => s.name)).toEqual(['attempt', 'failed']);
    expect(seen[1].payload).toMatchObject({ cmd: 'n', reasonLine: 'Alas, you cannot go that way.' });
    DispatchEvent('shatteredarchive:raw-data', null as unknown as object); // nothing pending, nothing to do
    expect(seen).toHaveLength(2);
  });

  it('fails a move nothing answered, after the head-of-queue window, as a timeout', () => {
    DispatchEvent('shatteredarchive:command-sent', { text: 'e' });
    jest.advanceTimersByTime(10_000);
    expect(seen.map((s) => s.name)).toEqual(['attempt', 'failed']);
    expect(seen[1].payload).toMatchObject({ reasonLine: '(timeout)' });
    expect(movementTracker.pendingCount()).toBe(0);
  });

  it('forgets what is pending when unbound, stops its timer, and a second bind is a no-op until then', () => {
    DispatchEvent('shatteredarchive:command-sent', { text: 's' });
    expect(movementTracker.pendingCount()).toBe(1);
    const second = movementTracker.bind(); // already bound: does nothing
    second();
    expect(movementTracker.pendingCount()).toBe(1);
    unbind();
    expect(movementTracker.pendingCount()).toBe(0);
    jest.advanceTimersByTime(10_000);
    expect(seen.map((s) => s.name)).toEqual(['attempt']); // no timeout fires after the unbind
    unbind = movementTracker.bind();
  });
});

describe('movementTracker: room arrivals', () => {
  let unbind: () => void;
  let stop: () => void;
  let arrivals: { room: { room?: string }; move: string | null; changed: boolean }[];

  const enter = (room: string, exits: string[] = ['north']) => DispatchEvent('game:room-data', { room, sector: 'inside', exits });
  const send = (text: string) => DispatchEvent('shatteredarchive:command-sent', { text });
  const seen = () => arrivals.map((a) => [a.room.room, a.move, a.changed]);

  beforeEach(() => {
    jest.useFakeTimers();
    arrivals = [];
    stop = ListenEvent<(typeof arrivals)[number]>('shatteredarchive:room-arrival', (a) => void arrivals.push(a), {
      key: 'test::room-arrival',
    });
    unbind = movementTracker.bind();
  });
  afterEach(() => {
    unbind();
    stop();
    jest.useRealTimers();
  });

  it('says which move led to each room, and whether the view changed', () => {
    enter('Gate');
    send('n');
    enter('Hall');
    send('ne');
    enter('Hall'); // an identical neighbour
    enter('Hall'); // the prompt repeating it
    expect(seen()).toEqual([
      ['Gate', null, true],
      ['Hall', 'N', true],
      ['Hall', 'NE', false],
      ['Hall', null, false],
    ]);
  });

  it('gives no move after darkness, and sends nothing for the dark room itself', () => {
    enter('Gate');
    send('n');
    DispatchEvent('game:room-data', { room: 'darkness' });
    jest.advanceTimersByTime(1500); // the move into the dark is never answered and times out
    send('n');
    enter('Hall');
    send('s');
    enter('Gate');
    expect(seen()).toEqual([
      ['Gate', null, true],
      ['Hall', null, true],
      ['Gate', 'S', true],
    ]);
  });

  it('gives no move once the waiting one timed out', () => {
    enter('Gate');
    send('n');
    jest.advanceTimersByTime(1500);
    enter('Hall');
    expect(seen()[1]).toEqual(['Hall', null, true]);
  });

  it('forgets the last room when unbound', () => {
    enter('Gate');
    unbind();
    unbind = movementTracker.bind();
    enter('Gate');
    expect(seen()[1]).toEqual(['Gate', null, true]);
  });
});
