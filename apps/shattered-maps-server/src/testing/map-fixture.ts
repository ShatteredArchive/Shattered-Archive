import type { Link, MapFile, Room } from '@shatteredarchive/shattered-maps-core';

import type { Decision, PositionSnapshot, ReviewLog } from '../validators.js';

/** Test support: a small valid map with invented places, and helpers that change it the way an editor would. Not shipped (excluded from the build). */

export function room(id: string, title: string, x: number, y: number, extra: Partial<Room> = {}): Room {
  return { id, title, exits: {}, coords: { x, y, z: 0 }, sources: [{ kind: 'azah', ref: id, credit: 'Test Author', date: '2026-10-01' }], ...extra };
}

export function link(id: string, from: string, dir: Link['dir'], to: string | null, extra: Partial<Link> = {}): Link {
  return {
    id,
    from,
    dir,
    to,
    state: to === null ? 'unknown-target' : 'candidate',
    confidence: to === null ? 0 : 0.6,
    offPage: false,
    traversals: 0,
    reverse: false,
    ...extra,
  };
}

/** One continent, two areas: "Fields" (rooms Gate, Barn, linked east-west) and "Harbor" (one room, not placed). */
export function sampleMap(): MapFile {
  const gate = room('r-gate', 'The Gate', 0, 0, { description: 'A tall gate.', exits: { E: 'l1' } });
  const barn = room('r-barn', 'The Barn', 1, 0, { exits: { W: 'l2' } });
  const quay = room('r-quay', 'The Quay', 0, 0);
  return {
    version: 1,
    generatedAt: '2026-12-01',
    continents: [
      {
        id: 'c-green',
        name: 'Greenmarch',
        placement: { x: 0, y: 0, w: 4, h: 3 },
        areas: [
          { id: 'a-fields', name: 'Fields', placement: { x: 0, y: 0, w: 2, h: 1 }, subzones: [{ id: 's-fields', name: 'Open fields', kind: 'consistent', rooms: [gate, barn] }] },
          { id: 'a-harbor', name: 'Harbor', placement: null, subzones: [{ id: 's-quay', name: 'Quay', kind: 'consistent', rooms: [quay] }] },
        ],
      },
    ],
    links: [link('l1', 'r-gate', 'E', 'r-barn', { state: 'confirmed', confidence: 0.95, reverse: true, traversals: 3 }), link('l2', 'r-barn', 'W', 'r-gate', { state: 'confirmed', confidence: 0.95, reverse: true, traversals: 2 })],
  };
}

export const sampleLog = (): ReviewLog => ({
  version: 1,
  decisions: [{ kind: 'room', id: 'r-gate', status: 'accepted', at: '2026-12-01', note: 'looked right' }],
});

export const sampleArranged = (): PositionSnapshot => ({ continents: {}, areas: { 'a-fields': { x: 0, y: 1, w: 2, h: 1 } }, rooms: { 'r-barn': { x: 2, y: 0, z: 0 } } });

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** The sample map after `change`, a deep copy, so the stored one is never shared with a test's edit. */
export function edited(change: (map: MapFile) => void, base: MapFile = sampleMap()): MapFile {
  const map = clone(base);
  change(map);
  return map;
}

export const subzoneOf = (map: MapFile, id: string) => map.continents.flatMap((c) => c.areas).flatMap((a) => a.subzones).find((s) => s.id === id)!;

export const decision = (over: Partial<Decision> = {}): Decision => ({ kind: 'room', id: 'r-barn', status: 'accepted', at: '2026-12-02', note: 'ok', ...over });
