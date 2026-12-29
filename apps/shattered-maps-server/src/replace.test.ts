import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import type { Flag } from './flag-store.js';
import type { WorkingCopy } from './map-store.js';
import { EXAMPLES_SHOWN, planReplace, targetExists } from './replace.js';
import { clone, edited, link, room, sampleArranged, sampleLog, sampleMap, subzoneOf } from './testing/map-fixture.js';

const copyOf = (map: MapFile, over: Partial<WorkingCopy> = {}): WorkingCopy => ({ revision: 3, savedAt: '2026-12-24T10:00:00.000Z', savedBy: 'acct-1', map, log: sampleLog(), arranged: sampleArranged(), authors: {}, routes: [], ...over });
const flag = (id: string, kind: 'room' | 'link', target: string, status: Flag['status'] = 'open'): Flag => ({
  id,
  target: { kind, id: target },
  note: 'odd',
  by: { accountId: 'acct-1', username: 'test-trusted' },
  at: '2026-12-24T10:00:00.000Z',
  status,
});

/** What an editor made on top of the sample: an edit to the gate, and a room with a link of its own. */
const withEdits = (): MapFile =>
  edited((m) => {
    const fields = subzoneOf(m, 's-fields');
    fields.rooms[0].title = 'The Grand Gate';
    fields.rooms.push(room('r-mine', 'My Room', 2, 0, { exits: { W: 'l-mine' } }));
    m.links.push(link('l-mine', 'r-mine', 'W', 'r-barn'));
  });

/** What the source says now: the sample, with a new room in the harbor and a typed link. */
const fromSource = (): MapFile =>
  edited((m) => {
    subzoneOf(m, 's-quay').rooms.push(room('r-new', 'New Dock', 1, 0));
    m.typedLinks = [{ id: 't-door', from: 'r-quay', to: 'r-new', kind: 'door' } as never];
  });

describe('targetExists', () => {
  it('finds a room by id in any subzone, a link by id, and a typed link by id, and nothing else', () => {
    const map = fromSource();
    expect(targetExists(map, { kind: 'room', id: 'r-quay' })).toBe(true);
    expect(targetExists(map, { kind: 'room', id: 'r-new' })).toBe(true);
    expect(targetExists(map, { kind: 'room', id: 'l1' })).toBe(false);
    expect(targetExists(map, { kind: 'link', id: 'l1' })).toBe(true);
    expect(targetExists(map, { kind: 'link', id: 't-door' })).toBe(true);
    expect(targetExists(map, { kind: 'link', id: 'r-quay' })).toBe(false);
    expect(targetExists(sampleMap(), { kind: 'link', id: 't-door' })).toBe(false);
  });
});

describe('planReplace', () => {
  it('counts what the source adds, what it would change back, and what it does not have, by kind, with the first few named', () => {
    const plan = planReplace(copyOf(withEdits()), fromSource(), []);
    expect(plan.added.total).toBe(2);
    expect(plan.added.byKind).toMatchObject({ room: 1, 'typed-link': 1, link: 0 });
    expect(plan.modified).toMatchObject({ total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-gate' }] });
    expect(plan.removed.total).toBe(2);
    expect(plan.removed.byKind).toMatchObject({ room: 1, link: 1 });
    expect(plan.removed.examples.map((e) => e.id).sort()).toEqual(['l-mine', 'r-mine']);
  });

  it('shows only the first twenty examples but counts them all', () => {
    const many = edited((m) => {
      for (let i = 0; i < 30; i++) subzoneOf(m, 's-fields').rooms.push(room(`r-x${i}`, `X ${i}`, 5, i));
    });
    const plan = planReplace(copyOf(many), sampleMap(), []);
    expect(plan.removed.total).toBe(30);
    expect(plan.removed.examples).toHaveLength(EXAMPLES_SHOWN);
  });

  it('reports no change for a source that is the stored map, whatever the key order', () => {
    const same = clone(sampleMap());
    const plan = planReplace(copyOf(sampleMap()), same, []);
    expect([plan.added.total, plan.modified.total, plan.removed.total]).toEqual([0, 0, 0]);
  });

  it('counts the layout entries it would reset and the review decisions it keeps', () => {
    const plan = planReplace(copyOf(sampleMap(), { arranged: { continents: { 'c-green': null }, areas: { 'a-fields': null }, rooms: { 'r-gate': null, 'r-barn': null } } }), sampleMap(), []);
    expect(plan.arrangedLost).toBe(4);
    expect(plan.logKept).toBe(1);
    expect(planReplace(copyOf(sampleMap(), { arranged: { continents: {}, areas: {}, rooms: {} } }), sampleMap(), []).arrangedLost).toBe(0);
  });

  it('keeps an open flag whose target is still in the source and closes the rest, leaving closed flags out of the numbers (E8, E9)', () => {
    const flags = [
      flag('f-gate', 'room', 'r-gate'),
      flag('f-mine', 'room', 'r-mine'),
      flag('f-link', 'link', 'l1'),
      flag('f-mine-link', 'link', 'l-mine'),
      flag('f-typed', 'link', 't-door'),
      flag('f-old', 'room', 'r-mine', 'resolved'),
      flag('f-dismissed', 'room', 'r-gone', 'dismissed'),
    ];
    const plan = planReplace(copyOf(withEdits()), fromSource(), flags);
    expect(plan.flags.open).toBe(5);
    expect(plan.flags.keep.map((f) => f.id)).toEqual(['f-gate', 'f-link', 'f-typed']);
    expect(plan.flags.close.map((f) => f.id)).toEqual(['f-mine', 'f-mine-link']);
  });
});
