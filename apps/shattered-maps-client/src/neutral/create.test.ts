import { LIMITS, buildIndex, validateMapFile, type MapFile } from '@shatteredarchive/shattered-maps-core';
import { candidatesMap } from '../testing/neutralFixtures';
import { createArea, createContinent, createLink, createRoom, createSubzone, createTypedLink, readableId, setTypedLinkState } from './create';

/** Creating entries by hand: every result is a valid map, nothing existing changes, and a refusal says why. */

const META = { at: '2026-12-25', random: (() => { let n = 0; return () => ((n += 0.137) % 1); })() };
const base = (): MapFile => candidatesMap();
const asOk = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  expect(r.ok).toBe(true);
  return r as Extract<T, { ok: true }>;
};
const valid = (map: MapFile): void => {
  const verdict = validateMapFile(JSON.parse(JSON.stringify(map)));
  expect(verdict.ok ? [] : verdict.errors).toEqual([]);
};

describe('ids', () => {
  it('reads a name into a readable id, and makes it unique with a counter', () => {
    expect(readableId('c', 'Green March', new Set())).toBe('c-green-march');
    expect(readableId('a', 'Green March', new Set(['a-green-march']))).toBe('a-green-march-2');
    expect(readableId('s', 'Green March', new Set(['s-green-march', 's-green-march-2']))).toBe('s-green-march-3');
  });

  it('copes with names that have no letters, accents, or a great length', () => {
    expect(readableId('c', '???', new Set())).toBe('c-new');
    expect(readableId('c', 'Café Noir', new Set())).toBe('c-cafe-noir');
    const long = readableId('a', 'x'.repeat(200), new Set());
    expect(long.length).toBeLessThanOrEqual(64);
    expect(long).toMatch(/^a-x+$/);
    expect(readableId('a', `${'ab '.repeat(30)}`, new Set())).not.toMatch(/-$/);
  });
});

describe('a continent, an area and a subzone', () => {
  it('adds a continent with no areas, and leaves the input alone', () => {
    const before = JSON.stringify(base());
    const input = base();
    const made = asOk(createContinent(input, '  Northreach ', META));
    expect(JSON.stringify(input)).toBe(before);
    expect(made.id).toBe('c-northreach');
    const created = made.map.continents.find((c) => c.id === made.id);
    expect(created).toEqual({ id: 'c-northreach', name: 'Northreach', areas: [] });
    expect(made.map.continents).toHaveLength(input.continents.length + 1);
    expect(made.map.generatedAt).toBe('2026-12-25');
    valid(made.map);
  });

  it('adds an area, unplaced and with a source, under its continent', () => {
    const made = asOk(createArea(base(), 'c-green', 'Mill Hill', META));
    const area = buildIndex(made.map).areas.get(made.id)!;
    expect(area.continentId).toBe('c-green');
    expect(area.area).toMatchObject({ name: 'Mill Hill', placement: null, subzones: [], sources: [{ kind: 'manual', ref: 'editor', date: '2026-12-25' }] });
    valid(made.map);
  });

  it('adds a subzone of a chosen kind (consistent when none is given)', () => {
    const plain = asOk(createSubzone(base(), 'a-farm', { name: 'Orchard' }, META));
    expect(buildIndex(plain.map).subzoneKinds.get(plain.id)).toBe('consistent');
    const maze = asOk(createSubzone(base(), 'a-farm', { name: 'Hedge maze', kind: 'maze' }, META));
    expect(buildIndex(maze.map).subzoneKinds.get(maze.id)).toBe('maze');
    valid(plain.map);
    valid(maze.map);
  });

  it.each([
    ['a continent with no name', () => createContinent(base(), '   ', META), /Give the continent a name/],
    ['a continent with a name that is too long', () => createContinent(base(), 'x'.repeat(LIMITS.shortText + 1), META), /at most 200 characters/],
    ['a continent called the same as another (any case)', () => createContinent(base(), 'GREENMARCH', META), /already a continent called/],
    ['an area in a continent that is not there', () => createArea(base(), 'c-nowhere', 'Hill', META), /continent is not in the map/],
    ['an area with no name', () => createArea(base(), 'c-green', '', META), /Give the area a name/],
    ['an area called the same as a sibling', () => createArea(base(), 'c-green', 'north farm', META), /already has an area called/],
    ['a subzone in an area that is not there', () => createSubzone(base(), 'a-nowhere', { name: 'X' }, META), /area is not in the map/],
    ['a subzone with no name', () => createSubzone(base(), 'a-farm', { name: ' ' }, META), /Give the subzone a name/],
    ['a subzone of an unknown kind', () => createSubzone(base(), 'a-farm', { name: 'X', kind: 'swamp' as never }, META), /not a kind of subzone/],
    ['a subzone called the same as a sibling', () => createSubzone(base(), 'a-farm', { name: 'fields' }, META), /already has a subzone called/],
  ])('refuses %s', (_name, make, reason) => {
    const out = make();
    expect(out.ok).toBe(false);
    expect(!out.ok && out.reason).toMatch(reason);
  });

  it('allows the same name under a different parent', () => {
    asOk(createSubzone(base(), 'a-harbor', { name: 'Fields' }, META));
  });
});

describe('a room', () => {
  it('adds a room with a minted id, a source, a history line and no exits, and changes nothing else', () => {
    const input = base();
    const made = asOk(createRoom(input, 's-fields', { title: ' The Mill ', sector: 'inside', vnum: 4242, coords: { x: 2, y: 1 } }, META));
    expect(made.id).toMatch(/^r[0-9a-z]{10}$/);
    const found = buildIndex(made.map).rooms.get(made.id)!;
    expect(found.subzoneId).toBe('s-fields');
    expect(found.room).toEqual({
      id: made.id,
      title: 'The Mill',
      sector: 'inside',
      vnum: 4242,
      exits: {},
      coords: { x: 2, y: 1, z: 0 },
      sources: [{ kind: 'manual', ref: 'editor', date: '2026-12-25' }],
      history: [{ at: '2026-12-25', op: 'create', note: 'created in the map editor' }],
    });
    // every room that was there is the same, and no link changed
    for (const [id, was] of buildIndex(input).rooms) expect(buildIndex(made.map).rooms.get(id)!.room).toEqual(was.room);
    expect(made.map.links).toEqual(input.links);
    valid(made.map);
  });

  it('needs only a title: no terrain, no number, not placed yet', () => {
    const made = asOk(createRoom(base(), 's-fields', { title: 'Lone shed' }, META));
    const room = buildIndex(made.map).rooms.get(made.id)!.room;
    expect(room.sector).toBeUndefined();
    expect(room.vnum).toBeUndefined();
    expect(room.coords).toBeUndefined();
    valid(made.map);
  });

  it('never reuses an id a room or a link already has', () => {
    const input = base();
    const taken = new Set([...buildIndex(input).rooms.keys(), ...buildIndex(input).links.keys()]);
    let first = true;
    const stuck = (): number => {
      if (first) {
        first = false;
        return 0;
      }
      return 0.99;
    };
    // the first draw would be `r0000000000` and is not taken here, so plant it
    const planted = JSON.parse(JSON.stringify(input)) as MapFile;
    planted.continents[0].areas[0].subzones[0].rooms.push({ id: 'r0000000000', title: 'Planted', exits: {}, sources: [{ kind: 'manual' }] });
    const made = asOk(createRoom(planted, 's-fields', { title: 'Next' }, { at: '2026-12-25', random: stuck }));
    expect(made.id).not.toBe('r0000000000');
    expect(taken.has(made.id)).toBe(false);
  });

  it('does not mint the id of a typed exit either', () => {
    const map = base();
    map.typedLinks = [{ id: 'r0000000000', from: 'r-gate', command: 'enter tempest', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 }];
    let first = true;
    const draws = (): number => {
      const v = first ? 0 : 0.5;
      first = false;
      return v;
    };
    const made = asOk(createRoom(map, 's-fields', { title: 'Next' }, { at: '2026-12-25', random: draws }));
    expect(made.id).not.toBe('r0000000000');
  });

  it.each([
    ['no title', { title: ' ' }, /Give the room a title/],
    ['a title that is too long', { title: 'x'.repeat(LIMITS.shortText + 1) }, /at most 200 characters/],
    ['terrain that is too long', { title: 'A', sector: 'x'.repeat(LIMITS.shortText + 1) }, /terrain is at most/],
    ['a room number that is not whole', { title: 'A', vnum: 1.5 }, /whole number/],
    ['a negative room number', { title: 'A', vnum: -1 }, /whole number/],
    ['a room number past the limit', { title: 'A', vnum: LIMITS.maxVnum + 1 }, /whole number/],
    ['a room number a live room already has', { title: 'A', vnum: 100 }, /already used by The Gate/],
    ['a coordinate that is not whole', { title: 'A', coords: { x: 0.5, y: 0 } }, /Coordinates/],
    ['a coordinate far outside', { title: 'A', coords: { x: 0, y: LIMITS.maxCoord + 1 } }, /Coordinates/],
  ])('refuses %s', (_name, input, reason) => {
    const out = createRoom(base(), 's-fields', input, META);
    expect(out.ok).toBe(false);
    expect(!out.ok && out.reason).toMatch(reason);
  });

  it('refuses a subzone that is not there', () => {
    const out = createRoom(base(), 's-nowhere', { title: 'A' }, META);
    expect(out.ok).toBe(false);
    expect(!out.ok && out.reason).toMatch(/subzone is not in the map/);
  });

  it('lets a merged-away room’s number be used again (it is not a live room)', () => {
    const map = base();
    const old = buildIndex(map).rooms.get('r-old')!.room;
    old.vnum = 777;
    asOk(createRoom(map, 's-fields', { title: 'A', vnum: 777 }, META));
  });
});

describe('an exit', () => {
  it('puts the link in its room’s slot, confirmed, on the page when both rooms are in one area', () => {
    const input = base();
    const made = asOk(createLink(input, { from: 'r-well', dir: 'W', to: 'r-barn' }, META));
    const link = buildIndex(made.map).links.get(made.id)!;
    expect(link).toEqual({
      id: made.id,
      from: 'r-well',
      dir: 'W',
      to: 'r-barn',
      state: 'confirmed',
      confidence: 0.95,
      offPage: false,
      traversals: 0,
      reverse: false,
      sources: [{ kind: 'manual', ref: 'editor', date: '2026-12-25' }],
    });
    expect(buildIndex(made.map).rooms.get('r-well')!.room.exits.W).toBe(made.id);
    expect(made.map.links).toHaveLength(input.links.length + 1);
    valid(made.map);
  });

  it('marks an exit to another area as leaving the page, and can be only a candidate', () => {
    const made = asOk(createLink(base(), { from: 'r-well', dir: 'S', to: 'r-quay', state: 'candidate' }, META));
    const link = buildIndex(made.map).links.get(made.id)!;
    expect(link).toMatchObject({ offPage: true, state: 'candidate', confidence: 0.6 });
    valid(made.map);
  });

  it('makes an exit whose target is not known an unknown-target one, whatever state was asked', () => {
    const made = asOk(createLink(base(), { from: 'r-well', dir: 'N', to: null, state: 'confirmed' }, META));
    expect(buildIndex(made.map).links.get(made.id)).toMatchObject({ to: null, state: 'unknown-target', confidence: 0 });
    valid(made.map);
  });

  it.each([
    ['a direction that does not exist', { from: 'r-well', dir: 'UP' as never, to: 'r-barn' }, /not an exit direction/],
    ['a start room that is not there', { from: 'r-nowhere', dir: 'W' as const, to: 'r-barn' }, /starts in is not in the map/],
    ['a merged-away start room', { from: 'r-old', dir: 'W' as const, to: 'r-barn' }, /starts in is not in the map/],
    ['a slot that is taken', { from: 'r-gate', dir: 'E' as const, to: 'r-well' }, /already has an exit E/],
    ['a target that is not there', { from: 'r-well', dir: 'W' as const, to: 'r-nowhere' }, /leads to is not in the map/],
    ['a merged-away target', { from: 'r-well', dir: 'W' as const, to: 'r-old' }, /leads to is not in the map/],
    ['an exit back into its own room', { from: 'r-well', dir: 'W' as const, to: 'r-well' }, /its own room/],
  ])('refuses %s', (_name, input, reason) => {
    const out = createLink(base(), input, META);
    expect(out.ok).toBe(false);
    expect(!out.ok && out.reason).toMatch(reason);
  });
});

describe('without a random source of its own', () => {
  it('mints room and link ids from Math.random', () => {
    const room = asOk(createRoom(base(), 's-fields', { title: 'A' }, { at: '2026-12-25' }));
    expect(room.id).toMatch(/^r[0-9a-z]{10}$/);
    const link = asOk(createLink(room.map, { from: room.id, dir: 'N', to: null }, { at: '2026-12-25' }));
    expect(link.id).toMatch(/^l[0-9a-z]{10}$/);
  });
});

describe('a whole new place built step by step stays a valid map', () => {
  it('continent, area, subzone, two rooms and an exit between them', () => {
    let map = asOk(createContinent(base(), 'Northreach', META)).map;
    map = asOk(createArea(map, 'c-northreach', 'Frost Pass', META)).map;
    map = asOk(createSubzone(map, 'a-frost-pass', { name: 'The pass' }, META)).map;
    const a = asOk(createRoom(map, 's-the-pass', { title: 'Pass entrance', coords: { x: 0, y: 0 } }, META));
    const b = asOk(createRoom(a.map, 's-the-pass', { title: 'Pass summit', coords: { x: 1, y: 0 } }, META));
    const link = asOk(createLink(b.map, { from: a.id, dir: 'E', to: b.id }, META));
    valid(link.map);
    expect(buildIndex(link.map).linksFrom.get(a.id)).toHaveLength(1);
  });
});

describe('a portal', () => {
  const two = () => {
    const continent = asOk(createContinent(base(), 'Northreach', META));
    const area = asOk(createArea(continent.map, continent.id, 'Mill Hill', META));
    const other = asOk(createArea(area.map, continent.id, 'Far Shore', META));
    const here = asOk(createSubzone(other.map, area.id, { name: 'Main' }, META));
    const there = asOk(createSubzone(here.map, other.id, { name: 'Main' }, META));
    const a = asOk(createRoom(there.map, here.id, { title: 'The Mill' }, META));
    const b = asOk(createRoom(a.map, here.id, { title: 'The Wheel' }, META));
    const far = asOk(createRoom(b.map, there.id, { title: 'The Shore' }, META));
    return { map: far.map, a: a.id, b: b.id, far: far.id };
  };

  it('is added as typed, lower-cased, confirmed, and marked off the page only when it leaves the area', () => {
    const w = two();
    const near = asOk(createTypedLink(w.map, { from: w.a, command: '  Enter   Mirror ', to: w.b }, META));
    expect(near.map.typedLinks?.find((t) => t.id === near.id)).toMatchObject({ from: w.a, command: 'enter mirror', to: w.b, state: 'confirmed', offPage: false, traversals: 0 });
    const away = asOk(createTypedLink(near.map, { from: w.a, command: 'enter tide', to: w.far }, META));
    expect(away.map.typedLinks?.find((t) => t.id === away.id)?.offPage).toBe(true);
    valid(away.map);
  });

  it('refuses a bad command, a missing or same room, and a second portal for one command', () => {
    const w = two();
    const why = (from: string, command: string, to: string, map = w.map) => {
      const result = createTypedLink(map, { from, command, to }, META);
      return result.ok ? 'made' : result.reason;
    };
    expect(why(w.a, '1enter', w.b)).toMatch(/starting with a letter/);
    expect(why(w.a, 'e'.repeat(LIMITS.command + 1), w.b)).toMatch(/at most/);
    expect(why('nothing', 'enter mirror', w.b)).toBe('The room the portal is in is not in the map.');
    expect(why(w.a, 'enter mirror', 'nothing')).toBe('The room the portal leads to is not in the map.');
    expect(why(w.a, 'enter mirror', w.a)).toMatch(/its own room/);
    const once = asOk(createTypedLink(w.map, { from: w.a, command: 'enter mirror', to: w.b }, META));
    expect(why(w.a, 'ENTER mirror', w.far, once.map)).toBe('The Mill already has a portal for “enter mirror”.');
  });

  it('refuses one more than the map holds', () => {
    const w = two();
    const full = { ...w.map, typedLinks: Array.from({ length: LIMITS.maxTypedLinks }, (_, i) => ({ id: `t${i}`, from: w.b, command: `enter ${i}`, to: w.a, state: 'confirmed' as const, confidence: 1, offPage: false, traversals: 0 })) };
    const result = createTypedLink(full, { from: w.a, command: 'enter mirror', to: w.b }, META);
    expect(result.ok ? '' : result.reason).toMatch(/the most it holds/);
  });

  it('is switched off and on again, staying in the map', () => {
    const w = two();
    const on = asOk(createTypedLink(w.map, { from: w.a, command: 'enter mirror', to: w.b }, META));
    const off = asOk(setTypedLinkState(on.map, on.id, false, META));
    expect(off.map.typedLinks?.[off.map.typedLinks.length - 1]).toMatchObject({ state: 'conflict', confidence: 0 });
    valid(off.map);
    const again = asOk(setTypedLinkState(off.map, on.id, true, META));
    expect(again.map.typedLinks?.[again.map.typedLinks.length - 1]).toMatchObject({ state: 'confirmed', confidence: 0.95 });
    const why = (map: MapFile, id: string, to: boolean) => {
      const result = setTypedLinkState(map, id, to, META);
      return result.ok ? 'changed' : result.reason;
    };
    expect(why(on.map, on.id, true)).toBe('That portal is already on.');
    expect(why(off.map, on.id, false)).toBe('That portal is already off.');
    expect(why(w.map, 'nothing', false)).toBe('That portal is not in the map.');
  });
});
