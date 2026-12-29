import { cloneJson, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { goldenShared } from '../../testing/serviceFakes';
import { applyPatch, diffMap, isEmptyPatch, type MapPatch } from './mapPatch';

/** A draft keeps what changed against the shared map, not the map (the DSL map is tens of megabytes; the browser keeps a few). */

const base = (): MapFile => goldenShared().map;
/** The patch of a change; the change must be one a patch can say. */
const patchOf = (before: MapFile, after: MapFile): MapPatch => {
  const out = diffMap(before, after);
  if (!out.ok) throw new Error('expected a patch');
  return out.patch;
};
const firstRoom = (map: MapFile) => map.continents[0].areas[0].subzones[0].rooms[0];

describe('the changes between the shared map and the edited one', () => {
  it('is empty when nothing changed, even for another copy of the same map', () => {
    const before = base();
    const patch = patchOf(before, cloneJson(before));
    expect(isEmptyPatch(patch)).toBe(true);
    expect(patch).toEqual({ continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], removed: [] });
  });

  it('lists only the room that moved, whole, under its subzone', () => {
    const before = base();
    const after = cloneJson(before);
    firstRoom(after).coords = { x: 41, y: 42 };
    const patch = patchOf(before, after);
    expect(patch.rooms).toEqual([{ subzoneId: after.continents[0].areas[0].subzones[0].id, room: firstRoom(after) }]);
    expect(patch.continents.length + patch.areas.length + patch.subzones.length + patch.links.length + patch.typedLinks.length).toBe(0);
    expect(isEmptyPatch(patch)).toBe(false);
  });

  it('lists an area that was placed and a continent that was placed, each without what it holds', () => {
    const before = base();
    const after = cloneJson(before);
    after.continents[0].areas[0].placement = { x: 7, y: 8, w: 3, h: 2 };
    after.continents[0].placement = { x: 1, y: 2 };
    const patch = patchOf(before, after);
    expect(patch.areas).toHaveLength(1);
    expect(patch.areas[0].continentId).toBe(after.continents[0].id);
    expect(patch.areas[0].area.placement).toEqual({ x: 7, y: 8, w: 3, h: 2 });
    expect(patch.areas[0].area).not.toHaveProperty('subzones');
    expect(patch.continents).toHaveLength(1);
    expect(patch.continents[0].placement).toEqual({ x: 1, y: 2 });
    expect(patch.continents[0]).not.toHaveProperty('areas');
    expect(patch.rooms).toEqual([]);
  });

  it('lists a renamed subzone without its rooms, and a changed link', () => {
    const before = base();
    const after = cloneJson(before);
    after.continents[0].areas[0].subzones[0].name = 'Renamed';
    after.links[0].confidence = after.links[0].confidence === 1 ? 0.5 : 1;
    const patch = patchOf(before, after);
    expect(patch.subzones).toHaveLength(1);
    expect(patch.subzones[0].subzone.name).toBe('Renamed');
    expect(patch.subzones[0].subzone).not.toHaveProperty('rooms');
    expect(patch.links).toEqual([after.links[0]]);
  });

  it('lists what was added: a continent, an area, a subzone, a room, a link and a typed link, each under its parent', () => {
    const before = base();
    const after = cloneJson(before);
    const c = cloneJson(after.continents[0]);
    c.id = 'c-new';
    c.areas = [];
    after.continents.push(c);
    const a = cloneJson(after.continents[0].areas[0]);
    a.id = 'a-new';
    a.subzones = [];
    after.continents[0].areas.push(a);
    const s = cloneJson(after.continents[0].areas[0].subzones[0]);
    s.id = 's-new';
    s.rooms = [];
    after.continents[0].areas[0].subzones.push(s);
    const r = cloneJson(firstRoom(after));
    r.id = 'r-new';
    after.continents[0].areas[0].subzones[0].rooms.push(r);
    const l = cloneJson(after.links[0]);
    l.id = 'l-new';
    after.links.push(l);
    after.typedLinks = [{ id: 'tl-new', from: r.id, command: 'enter gate', to: null, state: l.state, confidence: 0, offPage: false, traversals: 0 }];
    const patch = patchOf(before, after);
    expect(patch.continents.map((x) => x.id)).toContain('c-new');
    expect(patch.areas.find((x) => x.area.id === 'a-new')?.continentId).toBe(after.continents[0].id);
    expect(patch.subzones.find((x) => x.subzone.id === 's-new')?.areaId).toBe(after.continents[0].areas[0].id);
    expect(patch.rooms.find((x) => x.room.id === 'r-new')?.subzoneId).toBe(after.continents[0].areas[0].subzones[0].id);
    expect(patch.links.map((x) => x.id)).toEqual(['l-new']);
    expect(patch.typedLinks.map((x) => x.id)).toEqual(['tl-new']);
  });

  it('records a change of the map’s stamp, including its removal', () => {
    const before = base();
    delete before.generatedAt;
    const stamped = cloneJson(before);
    stamped.generatedAt = '2026-12-26';
    expect(patchOf(before, stamped).generatedAt).toBe('2026-12-26');
    const clear = cloneJson(stamped);
    delete clear.generatedAt;
    expect(patchOf(stamped, clear).generatedAt).toBeNull();
    expect(isEmptyPatch(patchOf(stamped, clear))).toBe(false);
    const restamped = cloneJson(stamped);
    restamped.generatedAt = '2026-12-27';
    expect(patchOf(stamped, restamped).generatedAt).toBe('2026-12-27');
    expect(patchOf(stamped, cloneJson(stamped))).not.toHaveProperty('generatedAt');
  });

  it('lists what was removed, and putting the patch on removes exactly that', () => {
    const before = base();
    const after = cloneJson(before);
    const [room] = after.continents[0].areas[0].subzones[0].rooms.splice(0, 1);
    const links = after.links.map((l) => ({ kind: 'link', id: l.id }));
    after.links = [];
    const patch = patchOf(before, after);
    expect(patch.removed).toEqual([{ kind: 'room', id: room.id }, ...links]);
    expect(isEmptyPatch(patch)).toBe(false);
    expect(applyPatch(before, patch)).toEqual(after);
  });

  it('removes containers, and a typed link leaving no empty list behind', () => {
    const before = base();
    before.typedLinks = [{ id: 'tl-1', from: firstRoom(before).id, command: 'enter gate', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 }];
    const after = cloneJson(before);
    delete after.typedLinks;
    const harbor = after.continents[0].areas.pop()!;
    after.continents.push({ id: 'c-spare', name: 'Spare', areas: [] });
    const patch = patchOf(before, after);
    expect(patch.removed.map((r) => r.kind)).toEqual(['area', 'subzone', 'room', 'typed-link']);
    expect(applyPatch(before, patch)).toEqual(after);
    expect(applyPatch(after, patchOf(after, before))!.continents[0].areas.map((a) => a.id)).toContain(harbor.id);
    const back = cloneJson(after);
    back.continents.pop();
    expect(patchOf(after, back).removed).toEqual([{ kind: 'continent', id: 'c-spare' }]);
    expect(applyPatch(after, patchOf(after, back))).toEqual(back);
  });

  it('says "not expressible" when something moved under another parent', () => {
    const before = base();
    const moved = cloneJson(before);
    const [room] = moved.continents[0].areas[0].subzones[0].rooms.splice(0, 1);
    const other = moved.continents[0].areas[0].subzones[1] ?? moved.continents[0].areas[0].subzones[0];
    // a second subzone may not exist in the fixture: then re-parent by putting the room under a new subzone of the same area
    if (other === moved.continents[0].areas[0].subzones[0]) {
      const fresh = cloneJson(other);
      fresh.id = 's-other';
      fresh.rooms = [room];
      moved.continents[0].areas[0].subzones.push(fresh);
    } else other.rooms.push(room);
    expect(diffMap(before, moved)).toEqual({ ok: false });
  });
});

describe('putting the changes back on the shared map', () => {
  it('gives the edited map exactly, for every kind of change at once', () => {
    const before = base();
    const after = cloneJson(before);
    firstRoom(after).coords = { x: 5, y: 6 };
    after.continents[0].areas[0].placement = { x: 2, y: 3 };
    after.continents[0].placement = { x: 4, y: 4 };
    after.continents[0].areas[0].subzones[0].name = 'Renamed';
    after.links[0].traversals += 3;
    const a = cloneJson(after.continents[0].areas[0]);
    a.id = 'a-new';
    a.subzones = [];
    after.continents[0].areas.push(a);
    const s = cloneJson(after.continents[0].areas[0].subzones[0]);
    s.id = 's-new';
    s.rooms = [];
    a.subzones.push(s);
    const r = cloneJson(firstRoom(after));
    r.id = 'r-new';
    s.rooms.push(r);
    const l = cloneJson(after.links[0]);
    l.id = 'l-new';
    after.links.push(l);
    after.typedLinks = [{ id: 'tl-new', from: r.id, command: 'enter gate', to: null, state: l.state, confidence: 0, offPage: false, traversals: 0 }];
    after.generatedAt = '2026-12-26';
    const c = cloneJson(after.continents[0]);
    c.id = 'c-new';
    c.areas = [];
    after.continents.push(c);
    const applied = applyPatch(before, patchOf(before, after));
    expect(applied).toEqual(after);
  });

  it('does not change the map it is put on', () => {
    const before = base();
    const snapshot = JSON.stringify(before);
    const after = cloneJson(before);
    firstRoom(after).coords = { x: 9, y: 9 };
    const applied = applyPatch(before, patchOf(before, after));
    expect(firstRoom(applied as MapFile).coords).toEqual({ x: 9, y: 9 });
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('survives being written to storage and read back (what a draft does)', () => {
    const before = base();
    const after = cloneJson(before);
    firstRoom(after).coords = { x: 11, y: 12 };
    after.generatedAt = '2026-12-26';
    const stored = JSON.parse(JSON.stringify(patchOf(before, after))) as MapPatch;
    expect(applyPatch(before, stored)).toEqual(after);
  });

  it('drops a field that the edited thing no longer has', () => {
    const before = base();
    const withCoords = cloneJson(before);
    firstRoom(withCoords).coords = { x: 1, y: 1 };
    const without = cloneJson(withCoords);
    delete firstRoom(without).coords;
    expect(firstRoom(applyPatch(withCoords, patchOf(withCoords, without)) as MapFile)).not.toHaveProperty('coords');
  });

  it('clears the stamp when the patch says "absent"', () => {
    const before = base();
    before.generatedAt = '2026-01-01';
    const applied = applyPatch(before, { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], removed: [], generatedAt: null });
    expect(applied).not.toHaveProperty('generatedAt');
    // a patch from storage may carry `undefined` as "absent" too
    expect(applyPatch(before, { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], removed: [], generatedAt: undefined })).not.toHaveProperty('generatedAt');
  });

  it('changes a typed link that the map already has, and finds a map that had none', () => {
    const plain = base();
    const withLink = cloneJson(plain);
    withLink.typedLinks = [{ id: 'tl-1', from: firstRoom(plain).id, command: 'enter gate', to: null, state: plain.links[0].state, confidence: 0, offPage: false, traversals: 0 }];
    delete plain.typedLinks;
    expect(patchOf(plain, cloneJson(plain)).typedLinks).toEqual([]); // a map without typed links has none to list
    expect(patchOf(withLink, plain).removed).toEqual([{ kind: 'typed-link', id: 'tl-1' }]);
    const walked = cloneJson(withLink);
    (walked.typedLinks ?? [])[0].traversals = 4;
    const patch = patchOf(withLink, walked);
    expect(patch.typedLinks).toHaveLength(1);
    expect(applyPatch(withLink, patch)).toEqual(walked);
    expect(patchOf(withLink, cloneJson(withLink)).typedLinks).toEqual([]); // one that did not change is not listed
  });

  it('is the same map for an empty patch', () => {
    const before = base();
    expect(applyPatch(before, patchOf(before, cloneJson(before)))).toEqual(before);
  });

  it.each([
    ['an area under a continent the map lacks', (p: MapPatch) => void p.areas.push({ continentId: 'c-missing', area: { id: 'a-x', name: 'X', placement: null } })],
    ['a subzone under an area the map lacks', (p: MapPatch) => void p.subzones.push({ areaId: 'a-missing', subzone: { id: 's-x', name: 'X', kind: base().continents[0].areas[0].subzones[0].kind } })],
    ['a room under a subzone the map lacks', (p: MapPatch) => void p.rooms.push({ subzoneId: 's-missing', room: { ...firstRoom(base()), id: 'r-x' } })],
  ])('answers "does not fit" for %s', (_name, add) => {
    const before = base();
    const patch: MapPatch = { continents: [], areas: [], subzones: [], rooms: [], links: [], typedLinks: [], removed: [] };
    add(patch);
    expect(applyPatch(before, patch)).toBeNull();
  });
});

describe('a free move in the draft (E16)', () => {
  it('keeps decimal positions through a patch written to JSON and read back, and applies to the same map', () => {
    const before = base();
    const after = cloneJson(before);
    firstRoom(after).coords = { x: 2.25, y: -0.5, z: 0 };
    after.continents[0].areas[0].placement = { x: 0.5, y: 1.25, w: 2.5, h: 1.5 };
    const patch = patchOf(before, after);
    const reread = JSON.parse(JSON.stringify(patch)) as MapPatch;
    expect(reread).toEqual(patch);
    expect(applyPatch(before, reread)).toEqual(after);
    expect(firstRoom(applyPatch(before, reread) as MapFile).coords).toEqual({ x: 2.25, y: -0.5, z: 0 });
  });
});
