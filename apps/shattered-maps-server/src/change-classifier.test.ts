import { arrangedChanged, canonical, diffMaps, logExtension, sameJson } from './change-classifier.js';
import { decision, edited, link, room, sampleArranged, sampleMap, subzoneOf } from './testing/map-fixture.js';

/** The same value with every object's keys in the opposite order. */
function reverseKeys(value: unknown): any {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reverseKeys(v)]));
  return value;
}

const ids = (refs: { kind: string; id: string }[]) => refs.map((r) => `${r.kind}:${r.id}`);

describe('diffMaps', () => {
  it('finds nothing when nothing changed, however the keys are ordered, and ignores the stamp date', () => {
    const same = edited((m) => {
      m.generatedAt = '2027-01-01';
    });
    expect(diffMaps(sampleMap(), same)).toEqual({ added: [], modified: [], removed: [] });
    const reordered = reverseKeys(sampleMap());
    const roomsReordered = edited((m) => {
      subzoneOf(m, 's-fields').rooms.reverse();
      m.links.reverse();
    });
    expect(diffMaps(sampleMap(), reordered)).toEqual({ added: [], modified: [], removed: [] });
    expect(diffMaps(sampleMap(), roomsReordered)).toEqual({ added: [], modified: [], removed: [] });
  });

  it('counts a changed title, coordinate or description as a modified room (arranging and editing are the same kind of change)', () => {
    const after = edited((m) => {
      const rooms = subzoneOf(m, 's-fields').rooms;
      rooms[0].title = 'The Grand Gate';
      rooms[1].coords = { x: 5, y: 5, z: 0 };
    });
    expect(ids(diffMaps(sampleMap(), after).modified)).toEqual(['room:r-gate', 'room:r-barn']);
  });

  it('counts a renamed or re-placed container as modified, and only that container', () => {
    const after = edited((m) => {
      m.continents[0].name = 'Greenmarch Reach';
      m.continents[0].areas[0].placement = { x: 3, y: 3, w: 2, h: 1 };
      subzoneOf(m, 's-quay').name = 'Old Quay';
    });
    expect(ids(diffMaps(sampleMap(), after).modified).sort()).toEqual(['area:a-fields', 'continent:c-green', 'subzone:s-quay']);
  });

  it('counts an existing room moved to another subzone as modified, not as added and removed', () => {
    const after = edited((m) => {
      const moved = subzoneOf(m, 's-fields').rooms.pop()!;
      subzoneOf(m, 's-quay').rooms.push(moved);
    });
    expect(diffMaps(sampleMap(), after)).toEqual({ added: [], modified: [{ kind: 'room', id: 'r-barn' }], removed: [] });
  });

  it.each([
    ['a continent', (m: ReturnType<typeof sampleMap>) => m.continents.push({ id: 'c-new', name: 'New', areas: [] }), 'continent:c-new'],
    ['an area', (m: ReturnType<typeof sampleMap>) => m.continents[0].areas.push({ id: 'a-new', name: 'New', placement: null, subzones: [] }), 'area:a-new'],
    ['a subzone', (m: ReturnType<typeof sampleMap>) => m.continents[0].areas[0].subzones.push({ id: 's-new', name: 'New', kind: 'maze', rooms: [] }), 'subzone:s-new'],
    ['a room', (m: ReturnType<typeof sampleMap>) => subzoneOf(m, 's-fields').rooms.push(room('r-new', 'New', 9, 9)), 'room:r-new'],
    ['a link', (m: ReturnType<typeof sampleMap>) => m.links.push(link('l-new', 'r-gate', 'N', null)), 'link:l-new'],
    [
      'a typed link',
      (m: ReturnType<typeof sampleMap>) =>
        (m.typedLinks = [{ id: 't-new', from: 'r-gate', command: 'enter cave', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 }]),
      'typed-link:t-new',
    ],
  ])('counts %s as added', (_name, add, expected) => {
    const change = diffMaps(sampleMap(), edited(add));
    expect(ids(change.added)).toEqual([expected]);
    expect(change.removed).toEqual([]);
  });

  it.each([
    ['a continent', (m: ReturnType<typeof sampleMap>) => (m.continents = []), ['continent:c-green', 'area:a-fields', 'area:a-harbor', 'subzone:s-fields', 'subzone:s-quay', 'room:r-gate', 'room:r-barn', 'room:r-quay']],
    ['a room', (m: ReturnType<typeof sampleMap>) => subzoneOf(m, 's-fields').rooms.pop(), ['room:r-barn']],
    ['a link', (m: ReturnType<typeof sampleMap>) => m.links.pop(), ['link:l2']],
  ])('counts %s as removed', (_name, remove, expected) => {
    expect(ids(diffMaps(sampleMap(), edited(remove)).removed).sort()).toEqual([...expected].sort());
  });

  it('counts a rename that keeps the id as modified, and a changed id as one removed plus one added', () => {
    const renamed = diffMaps(sampleMap(), edited((m) => (subzoneOf(m, 's-quay').rooms[0].title = 'The Old Quay')));
    expect(renamed).toEqual({ added: [], modified: [{ kind: 'room', id: 'r-quay' }], removed: [] });
    const reId = diffMaps(sampleMap(), edited((m) => (subzoneOf(m, 's-quay').rooms[0].id = 'r-quay2')));
    expect(ids(reId.added)).toEqual(['room:r-quay2']);
    expect(ids(reId.removed)).toEqual(['room:r-quay']);
  });
});

describe('logExtension', () => {
  const a = decision({ id: 'a' });
  const b = decision({ id: 'b', status: 'rejected' });

  it('accepts the stored log unchanged, or with lines added at the end', () => {
    expect(logExtension([a], [a])).toEqual({ ok: true, appended: [] });
    expect(logExtension([a], [a, b])).toEqual({ ok: true, appended: [b] });
    expect(logExtension([], [a, b])).toEqual({ ok: true, appended: [a, b] });
  });

  it('refuses a shorter log, a changed line, and a reordered log', () => {
    expect(logExtension([a, b], [a])).toEqual({ ok: false });
    expect(logExtension([a], [{ ...a, note: 'rewritten' }])).toEqual({ ok: false });
    expect(logExtension([a, b], [b, a])).toEqual({ ok: false });
  });
});

describe('canonical, sameJson and arrangedChanged', () => {
  it('ignores key order and undefined values, and tells different values apart', () => {
    expect(canonical({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
    expect(sameJson({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
    expect(canonical(undefined)).toBe('null');
    expect(canonical(null)).toBe('null');
  });

  it('sees a moved seed record', () => {
    expect(arrangedChanged(sampleArranged(), sampleArranged())).toBe(false);
    const moved = sampleArranged();
    moved.rooms['r-barn'] = { x: 9, y: 9, z: 0 };
    expect(arrangedChanged(sampleArranged(), moved)).toBe(true);
  });
});
