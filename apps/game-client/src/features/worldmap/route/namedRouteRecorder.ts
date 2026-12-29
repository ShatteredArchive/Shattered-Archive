// apps/game-client/src/features/worldmap/route/namedRouteRecorder.ts
//
// Records a walk as the rooms of a named route. It hears the position service only (EVENTBUS-02: a second reader of the room events would count a move
// twice), so a portal taken on the way is simply the next room. It sends nothing. A route is only as good as its rooms, so the recording ends, keeping
// what it has, as soon as the position is not sure or lost, or the game connection closes.

import { SUBMISSION_LIMITS } from '@shatteredarchive/shattered-maps-core';
import { ListenEvent } from '../../event-emitter/event-dispatcher';
import type { PositionService } from '../position/positionService';
import type { Location } from '../session';

export interface Recording {
  rooms: string[];
  areaIds: string[];
}

export interface RecorderState extends Recording {
  recording: boolean;
  /** Why the recording ended by itself, or null. */
  ended: string | null;
  /** The saved route this walk is to replace, or null for a new one. */
  replaces: string | null;
}

export interface NamedRouteRecorder {
  get(): RecorderState;
  subscribe(listener: () => void): () => void;
  /** Starts from the room the player is in. False, with the reason in `ended`, when the map is not sure where that is. */
  start(replaces?: string): boolean;
  /** Ends the recording and returns what it holds. */
  stop(): Recording;
  /** Forgets what was recorded. */
  clear(): void;
}

const EMPTY: RecorderState = { recording: false, rooms: [], areaIds: [], ended: null, replaces: null };
let recorders = 0;

export function createNamedRouteRecorder(position: Pick<PositionService, 'get' | 'onPlaced'>): NamedRouteRecorder {
  let state: RecorderState = EMPTY;
  let stops: (() => void)[] = [];
  const listeners = new Set<() => void>();
  const key = `namedRouteRecorder::close::${(recorders += 1)}`;

  const publish = (next: RecorderState): void => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const release = (): void => {
    for (const stop of stops) stop();
    stops = [];
  };
  const end = (why: string): void => {
    release();
    publish({ ...state, recording: false, ended: why });
  };

  function placed(location: Location): void {
    if (location.status !== 'located' || !location.sure) return end('The recording ended: the map is no longer sure where you are.');
    const room = location.roomIds[0];
    if (state.rooms[state.rooms.length - 1] === room) return;
    const areaIds = state.areaIds.includes(location.area.id) ? state.areaIds : [...state.areaIds, location.area.id];
    if (areaIds.length > SUBMISSION_LIMITS.routeAreas) return end('The recording ended: a route holds no more areas than this.');
    publish({ ...state, rooms: [...state.rooms, room], areaIds });
    if (state.rooms.length >= SUBMISSION_LIMITS.routeRooms) end('The recording ended: a route holds no more rooms than this.');
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start(replaces) {
      release();
      const view = position.get();
      const location = view.phase === 'done' ? view.location : null;
      if (location === null || location.status !== 'located' || !location.sure) {
        publish({ ...EMPTY, ended: 'The map is not sure where you are, so nothing can be recorded from here.' });
        return false;
      }
      publish({ recording: true, rooms: [location.roomIds[0]], areaIds: [location.area.id], ended: null, replaces: replaces ?? null });
      stops = [
        position.onPlaced((next) => placed(next)),
        ListenEvent('game:remote-server:close', () => end('The recording ended: the game connection closed.'), { key }),
      ];
      return true;
    },
    stop() {
      release();
      if (state.recording) publish({ ...state, recording: false });
      return { rooms: state.rooms, areaIds: state.areaIds };
    },
    clear() {
      release();
      publish(EMPTY);
    },
  };
}

const shared = new WeakMap<object, NamedRouteRecorder>();

/** One recorder for each position service, so a walk goes on being recorded while the panel is closed. */
export function sharedRouteRecorder(position: Pick<PositionService, 'get' | 'onPlaced'>): NamedRouteRecorder {
  let recorder = shared.get(position);
  if (recorder === undefined) {
    recorder = createNamedRouteRecorder(position);
    shared.set(position, recorder);
  }
  return recorder;
}
