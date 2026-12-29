import { cloneJson, validateMapFile, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { createArea, createContinent, createLink, createRoom, createSubzone, createTypedLink, type Created } from './create';
import { entryKey, removeEntry, type Removal } from './remove';

/** Removing what you added: the result is a valid map without it, anything of somebody else's stops it, and the input is untouched. */

let n = 0;
const META = { at: '2026-12-28', random: () => ((n += 0.0137) % 1) };
const made = (result: Created): { map: MapFile; id: string } => {
  if (!result.ok) throw new Error(result.reason);
  return result;
};

/** A continent, area, subzone, two rooms, an exit and a portal, all new. */
function built() {
  const continent = made(createContinent(candidatesMap(), 'Northreach', META));
  const area = made(createArea(continent.map, continent.id, 'Mill Hill', META));
  const subzone = made(createSubzone(area.map, area.id, { name: 'Main' }, META));
  const a = made(createRoom(subzone.map, subzone.id, { title: 'The Mill' }, META));
  const b = made(createRoom(a.map, subzone.id, { title: 'The Wheel' }, META));
  const exit = made(createLink(b.map, { from: a.id, dir: 'N', to: b.id }, META));
  const portal = made(createTypedLink(exit.map, { from: b.id, command: 'enter race', to: a.id }, META));
  const keys: Removal[] = [
    { kind: 'continent', id: continent.id },
    { kind: 'area', id: area.id },
    { kind: 'subzone', id: subzone.id },
    { kind: 'room', id: a.id },
    { kind: 'room', id: b.id },
    { kind: 'link', id: exit.id },
    { kind: 'typed-link', id: portal.id },
  ];
  return { map: portal.map, continent: keys[0], area: keys[1], subzone: keys[2], a: keys[3], b: keys[4], exit: keys[5], portal: keys[6], mine: new Set(keys.map(entryKey)) };
}

const gone = (map: MapFile, entry: Removal, mine: ReadonlySet<string>) => {
  const before = JSON.stringify(map);
  const result = removeEntry(map, entry, mine, '2026-12-29');
  if (!result.ok) throw new Error(result.reason);
  expect(JSON.stringify(map)).toBe(before);
  const verdict = validateMapFile(JSON.parse(JSON.stringify(result.map)));
  expect(verdict.ok ? [] : verdict.errors).toEqual([]);
  return result;
};
const why = (map: MapFile, entry: Removal, mine: ReadonlySet<string>): string => {
  const result = removeEntry(map, entry, mine, '2026-12-29');
  return result.ok ? 'removed' : result.reason;
};

describe('removeEntry', () => {
  it('removes a portal, leaving no empty list behind, and an exit with its slot', () => {
    const w = built();
    const noPortal = gone(w.map, w.portal, w.mine);
    expect('typedLinks' in noPortal.map).toBe('typedLinks' in candidatesMap());
    expect(noPortal.map.generatedAt).toBe('2026-12-29');
    const noExit = gone(w.map, w.exit, w.mine);
    expect(noExit.map.links.some((l) => l.id === w.exit.id)).toBe(false);
    expect(JSON.stringify(noExit.map)).not.toContain(w.exit.id);
  });

  it('removes a room with your own ways to and from it, then the emptied subzone, area and continent', () => {
    const w = built();
    const first = gone(w.map, w.a, w.mine);
    expect(first.removed).toEqual([w.a, w.exit, w.portal]);
    let map = gone(first.map, w.b, w.mine).map;
    map = gone(map, w.subzone, w.mine).map;
    map = gone(map, w.area, w.mine).map;
    map = gone(map, w.continent, w.mine).map;
    expect(map.continents.map((c) => c.id)).toEqual(candidatesMap().continents.map((c) => c.id));
  });

  it("refuses what is not yours, and a room somebody else's exit or portal still uses", () => {
    const w = built();
    expect(why(w.map, w.portal, new Set())).toBe('Only the account that added an entry can remove it.');
    const noPortal = new Set([...w.mine].filter((k) => k !== entryKey(w.portal)));
    expect(why(w.map, w.a, noPortal)).toBe('Somebody else’s portal “enter race” from The Wheel still leads from or to this room.');
    expect(why(w.map, w.a, new Set([entryKey(w.a)]))).toBe('Somebody else’s exit N from The Mill still leads from or to this room (and 1 more).');
  });

  it('refuses a container that still holds something, and a room another name points at', () => {
    const w = built();
    expect(why(w.map, w.subzone, w.mine)).toMatch(/empty subzone/);
    expect(why(w.map, w.area, w.mine)).toMatch(/empty area/);
    expect(why(w.map, w.continent, w.mine)).toMatch(/empty continent/);
    const aliased = cloneJson(w.map);
    aliased.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms))).find((r) => r.id === w.b.id)!.aliasOf = w.a.id;
    expect(why(aliased, w.a, w.mine)).toBe('The Mill has another name merged into it (The Wheel), so it cannot be removed.');
  });

  it('says when the entry is already gone', () => {
    for (const [kind, words] of [['link', /exit is not/], ['typed-link', /portal is not/], ['room', /room is not/], ['subzone', /subzone is not/], ['area', /area is not/], ['continent', /continent is not/]] as const) {
      const entry = { kind, id: 'nothing' };
      expect(why(built().map, entry, new Set([entryKey(entry)]))).toMatch(words);
    }
  });
});

it('keeps the other portals when one of several is removed', () => {
  const w = built();
  const two = made(createTypedLink(w.map, { from: w.a.id, command: 'enter sluice', to: w.b.id }, META));
  const result = gone(two.map, w.portal, w.mine);
  expect(result.map.typedLinks?.map((t) => t.command)).toContain('enter sluice');
  expect(result.map.typedLinks?.some((t) => t.id === w.portal.id)).toBe(false);
});

it('works on a map that has no portals at all', () => {
  const map = candidatesMap();
  delete map.typedLinks;
  for (const subzone of map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones))) subzone.rooms = subzone.rooms.filter((r) => r.aliasOf === undefined);
  const room = map.links[0].from;
  const mine = new Set([`room:${room}`, ...map.links.map((l) => `link:${l.id}`), 'typed-link:nothing']);
  expect(gone(map, { kind: 'room', id: room }, mine).removed[0]).toEqual({ kind: 'room', id: room });
  expect(why(map, { kind: 'typed-link', id: 'nothing' }, mine)).toBe('That portal is not in the map.');
});
