// apps/game-client/src/features/worldmap/position/positionService.ts
//
// The one owner of "where is the player". Every room arrival (shatteredarchive:room-arrival, from the movement tracker) is given to the map
// session exactly once, in the order it happened, with the move that led there and the room text printed before it; the window, the fog
// recorder and "I am here" only read or ask this service, so one arrival is never followed twice. It works whether or not the map is open:
// with nobody subscribed nothing is drawn, and the session asks the site only for what it does not already hold.
//
// A description that differs from the one printed last makes the view a changed one (the movement tracker only compares room data).
//
// Arrivals are never cancelled by a newer one (each is a step of the walk). If more than MAX_QUEUED wait, the walk is given up and the
// newest room is matched afresh. A dropped connection, another map world or a change to the player's own rooms starts again too.

import { hashText, readRoomText, roomViewLines, type Direction } from '@shatteredarchive/shattered-maps-core';
import type { RoomDataPayload } from '../../../hooks/useCompassBlock';
import { subscribeSession } from '../../connection/sessionGate';
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import { getRoomData } from '../../room/roomDataStore';
import type { LoadedArea } from '../api';
import type { Scope } from '../fog/identity';
import type { Location, WorldMapSession } from '../session';
import { createRoomTextBuffer } from './roomTextBuffer';

export const MAX_QUEUED = 20;

export interface RoomArrival {
  room: RoomDataPayload;
  /** The movement command that led here; null when none is known. */
  move: Direction | null;
  /** The room data differs from the previous one. */
  changed: boolean;
}

export type WorldMapView =
  | { phase: 'idle' }
  | { phase: 'loading'; title: string }
  | { phase: 'done'; title: string; location: Location };

/** What the game showed for the arrival an answer belongs to (absent for "I am here", which is no arrival). */
export interface ObservedRoom {
  title: string;
  exits: string[];
  move: Direction | null;
  /** Whether the view differs from the one before it. False with a `move` means the game printed the same room again: the move has not happened (yet). */
  changed?: boolean;
}

export type SetHereResult = { ok: true } | { ok: false; message: string };

export interface PositionServiceDeps {
  /** The session of the world shown now. */
  session: () => WorldMapSession;
  /** Whose exploration an arrival belongs to, read when it happens. */
  scope?: () => Scope;
  /** Called when the world shown changes; returns the unsubscribe. */
  watchWorld?: (listener: () => void) => () => void;
  /** Called when the player's own rooms of the world shown change; returns the unsubscribe. */
  watchRooms?: (listener: () => void) => () => void;
}

export interface PositionService {
  get(): WorldMapView;
  subscribe(listener: () => void): () => void;
  /** Called with every answer the session gave, with the scope of the arrival it answers. */
  onPlaced(listener: (location: Location, scope: Scope | undefined, observed?: ObservedRoom) => void): () => void;
  /** The player says which room they are in. Takes its turn behind the arrivals already waiting. */
  setHere(area: LoadedArea, roomId: string): Promise<SetHereResult>;
  /** Starts listening (counted: the last release stops). Returns the release. */
  bind(): () => void;
}

type Job = (generation: number) => Promise<void>;

const IDLE: WorldMapView = { phase: 'idle' };
let services = 0;

export function createPositionService(deps: PositionServiceDeps): PositionService {
  const id = (services += 1);
  const buffer = createRoomTextBuffer();
  const listeners = new Set<() => void>();
  const placed = new Set<(location: Location, scope: Scope | undefined, observed?: ObservedRoom) => void>();

  let view: WorldMapView = IDLE;
  let queue: Job[] = [];
  let running = false;
  let generation = 0;
  let controller = new AbortController();
  /** The last room was answered, so a repeat of the same room data adds nothing. */
  let settled = false;
  /** What stands for the description printed last in the room data shown now. */
  let lastText: number | null = null;
  /** The title of the room the player is in, for "I am here" and the loading line. */
  let currentTitle = '';
  let used: WorldMapSession | null = null;
  let bound = 0;
  let stops: (() => void)[] = [];

  /** "I am here" requests still waiting: they are answered, never left hanging, when the queue is thrown away. */
  const asking = new Set<(result: SetHereResult) => void>();

  function answer(resolve: (result: SetHereResult) => void, result: SetHereResult): void {
    if (asking.delete(resolve)) resolve(result);
  }

  function publish(next: WorldMapView): void {
    view = next;
    for (const listener of [...listeners]) listener();
  }

  /** Throws away everything waiting or in flight. */
  function drop(): void {
    generation += 1;
    running = false;
    settled = false;
    lastText = null;
    queue = [];
    controller.abort();
    controller = new AbortController();
    for (const resolve of [...asking]) answer(resolve, { ok: false, message: 'The map started over. Try again.' });
  }

  function forget(): void {
    drop();
    used?.reset();
  }

  async function pump(mine: number): Promise<void> {
    while (mine === generation && queue.length > 0) await (queue.shift() as Job)(mine);
    if (mine === generation) running = false;
  }

  function enqueue(job: Job): void {
    queue.push(job);
    if (running) return;
    running = true;
    void pump(generation);
  }

  function place(location: Location, scope: Scope | undefined, observed?: ObservedRoom): void {
    publish({ phase: 'done', title: currentTitle, location });
    settled = location.status !== 'unavailable';
    for (const listener of [...placed]) {
      // a listener of "I am here" is given no third argument at all
      if (observed === undefined) listener(location, scope);
      else listener(location, scope, observed);
    }
  }

  function arrive(arrival: RoomArrival): void {
    const title = String(arrival.room.room ?? '').trim();
    const lines = buffer.take(); // the text belongs to this arrival even when it is handled later
    if (!title) return;
    const description = readRoomText(roomViewLines(lines), title).description;
    const scope = deps.scope?.();
    // the game repeats the room data before every prompt: with nothing new to read there is nothing to do
    const repeat = arrival.move === null && !arrival.changed && description === undefined;
    if (queue.length >= MAX_QUEUED) forget();
    // another description under the same title and exits is another view: a neighbour that looks alike in the room data only
    const text = description === undefined ? null : hashText(description);
    const changed = arrival.changed || (text !== null && lastText !== null && text !== lastText);
    // new room data without a text leaves nothing to compare with: the old text belongs to the view before it
    lastText = text ?? (arrival.changed ? null : lastText);

    enqueue(async (mine) => {
      if (repeat && settled) return;
      const session = deps.session();
      used = session;
      currentTitle = title;
      publish({ phase: 'loading', title });
      try {
        const location = await session.observe(
          {
            title,
            exits: arrival.room.exits ?? [],
            move: arrival.move,
            changed,
            ...(description === undefined ? {} : { description }),
          },
          controller.signal,
          { skipSearch: () => queue.length > 0, hurried: () => queue.length > 0 },
        );
        if (mine !== generation) return;
        if (location === null) settled = false;
        else place(location, scope, { title, exits: arrival.room.exits ?? [], move: arrival.move, changed });
      } catch {
        if (mine !== generation) return;
        settled = false;
        publish({
          phase: 'done',
          title,
          location: { status: 'unavailable', reason: 'error', message: 'The map could not be used.' },
        });
      }
    });
  }

  /** Looks at the room the player is already in, as a first sight of it. */
  function look(): void {
    const room = getRoomData();
    if (room) arrive({ room, move: null, changed: true });
  }

  function restart(): void {
    forget();
    used = null;
    publish(IDLE);
    look();
  }

  function start(): void {
    const key = (name: string): string => `worldMapPosition::${name}::${id}`;
    stops = [
      ListenEvent<RoomArrival>('shatteredarchive:room-arrival', (payload) => arrive(payload), {
        key: key('room-arrival'),
      }),
      ListenEvent<{ text?: string }>(
        'shatteredarchive:raw-data',
        (payload) => buffer.push(String(payload?.text ?? '')),
        {
          key: key('raw-data'),
        },
      ),
      ListenEvent('shatteredarchive:command-sent', () => buffer.clear(), { key: key('command-sent') }),
      subscribeSession((change) => {
        if (change.state !== 'down') return;
        forget();
        buffer.clear();
        publish(IDLE);
      }),
    ];
    if (deps.watchWorld) stops.push(deps.watchWorld(restart));
    if (deps.watchRooms) stops.push(deps.watchRooms(restart));
    look();
  }

  function stop(): void {
    for (const release of stops) release();
    stops = [];
    drop();
    buffer.clear();
    view = IDLE;
  }

  return {
    get: () => view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onPlaced(listener) {
      placed.add(listener);
      return () => placed.delete(listener);
    },
    setHere(area, roomId) {
      return new Promise<SetHereResult>((resolve) => {
        asking.add(resolve);
        const scope = deps.scope?.();
        enqueue(async () => {
          const session = deps.session();
          used = session;
          const location = session.setHere(area, roomId);
          if (location === null) {
            answer(resolve, { ok: false, message: 'The room you are in has a different name.' });
            return;
          }
          place(location, scope);
          answer(resolve, { ok: true });
        });
      });
    },
    bind() {
      bound += 1;
      if (bound === 1) start();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        bound -= 1;
        if (bound === 0) stop();
      };
    },
  };
}
