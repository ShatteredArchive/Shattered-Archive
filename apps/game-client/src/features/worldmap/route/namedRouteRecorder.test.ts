import { SUBMISSION_LIMITS } from '@shatteredarchive/shattered-maps-core';
import { DispatchEvent } from '../../event-emitter/event-dispatcher';
import type { Location } from '../session';
import { createNamedRouteRecorder, sharedRouteRecorder } from './namedRouteRecorder';

const at = (room: string, areaId = 'a', sure = true): Location =>
  ({ status: 'located', area: { id: areaId }, roomIds: [room], sure }) as unknown as Location;

function position(start: Location | null) {
  const listeners = new Set<(location: Location, scope: undefined) => void>();
  return {
    get: () => (start ? ({ phase: 'done', title: 't', location: start } as const) : ({ phase: 'idle' } as const)),
    onPlaced: (listener: (location: Location, scope: undefined) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    arrive: (location: Location) => listeners.forEach((l) => l(location, undefined)),
    listening: () => listeners.size,
  };
}

describe('recording a walk', () => {
  it('keeps each new room and area from where it started, portals included, and ignores a repeat', () => {
    const p = position(at('r1'));
    const recorder = createNamedRouteRecorder(p);
    const seen: number[] = [];
    const off = recorder.subscribe(() => seen.push(recorder.get().rooms.length));
    expect(recorder.start('old')).toBe(true);
    for (const next of [at('r1'), at('r2'), at('r9', 'z'), at('r1')]) p.arrive(next);
    expect(recorder.stop()).toEqual({ rooms: ['r1', 'r2', 'r9', 'r1'], areaIds: ['a', 'z'] });
    expect(recorder.get()).toMatchObject({ recording: false, ended: null, replaces: 'old' });
    expect(p.listening()).toBe(0);
    expect(seen[seen.length - 1]).toBe(4);
    recorder.clear();
    expect(recorder.get().rooms).toEqual([]);
    expect(recorder.stop().rooms).toEqual([]);
    off();
  });

  it('does not start from an unsure or unknown position', () => {
    for (const start of [null, at('r1', 'a', false)]) {
      const recorder = createNamedRouteRecorder(position(start));
      expect(recorder.start()).toBe(false);
      expect(recorder.get().ended).toMatch(/not sure where you are/);
    }
  });

  it('ends, keeping what it has, when the position is lost or the connection closes', () => {
    const p = position(at('r1'));
    const recorder = createNamedRouteRecorder(p);
    recorder.start();
    p.arrive(at('r2'));
    p.arrive(at('r3', 'a', false));
    expect(recorder.get()).toMatchObject({ recording: false, rooms: ['r1', 'r2'], ended: expect.stringContaining('no longer sure') });
    recorder.start();
    DispatchEvent('game:remote-server:close', {});
    expect(recorder.get()).toMatchObject({ recording: false, ended: expect.stringContaining('connection closed') });
    expect(p.listening()).toBe(0);
  });

  it('stops at the most rooms and areas a route holds', () => {
    const p = position(at('r0'));
    const recorder = createNamedRouteRecorder(p);
    recorder.start();
    for (let i = 1; i < SUBMISSION_LIMITS.routeRooms; i += 1) p.arrive(at(`r${i}`));
    expect(recorder.get()).toMatchObject({ recording: false, ended: expect.stringContaining('no more rooms') });
    expect(recorder.get().rooms).toHaveLength(SUBMISSION_LIMITS.routeRooms);
    recorder.start();
    for (let i = 1; i <= SUBMISSION_LIMITS.routeAreas; i += 1) p.arrive(at(`s${i}`, `area${i}`));
    expect(recorder.get().ended).toMatch(/no more areas/);
  });

  it('has one recorder for a position service', () => {
    const p = position(null);
    expect(sharedRouteRecorder(p)).toBe(sharedRouteRecorder(p));
  });
});
