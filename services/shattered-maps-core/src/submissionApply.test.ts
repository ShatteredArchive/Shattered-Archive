import { createArea, createContinent, createLink, createRoom, createSubzone, createTypedLink } from './create';
import { buildIndex } from './hierarchy';
import { emptyMap, type MapFile } from './schema';
import { SUBMISSION_FORMAT, type MapSubmission, type NamedRoute, type SubmittedRoom } from './submission';
import { applySubmission, editSubmission, portalKey, publishableRoutes, roomKey, routeKey, submissionKeys } from './submissionApply';
import { validateMapFile } from './validate';

/** Accepting a submission: what goes into the map, what is refused, and that all of it goes in or none does. */

let seed = 0;
const META = { at: '2026-12-28', random: (): number => ((seed += 0.137) % 1) };
const ok = <T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error((result as unknown as { reason: string }).reason);
  return result as Extract<T, { ok: true }>;
};

/** Fields (area) with a gate room whose north exit leads nowhere known, and Harbor with a quay. */
function published(): { map: MapFile; gate: string; quay: string } {
  const continent = ok(createContinent(emptyMap(), 'Mainland', META));
  const fields = ok(createArea(continent.map, continent.id, 'Fields', META));
  const open = ok(createSubzone(fields.map, fields.id, { name: 'Open fields' }, META));
  const gate = ok(createRoom(open.map, open.id, { title: 'The Gate' }, META));
  const harbor = ok(createArea(gate.map, continent.id, 'Harbor', META));
  const docks = ok(createSubzone(harbor.map, harbor.id, { name: 'Docks' }, META));
  const quay = ok(createRoom(docks.map, docks.id, { title: 'The Quay' }, META));
  const stub = ok(createLink(quay.map, { from: gate.id, dir: 'N', to: null }, META));
  return { map: stub.map, gate: gate.id, quay: quay.id };
}

const place = { continent: 'mainland', area: 'fields', subzone: 'open fields' };
const room = (id: string, over: Partial<SubmittedRoom> = {}): SubmittedRoom => ({ id, title: `Room ${id}`, place, exits: {}, ...over });
const submission = (over: Partial<MapSubmission>): MapSubmission => ({ format: SUBMISSION_FORMAT, world: 'dsl', rooms: [], portals: [], routes: [], ...over });
const apply = (map: MapFile, sent: MapSubmission, accept = submissionKeys(sent), routes: NamedRoute[] = []) => applySubmission(map, routes, sent, accept, META);
const titled = (map: MapFile, title: string) => [...buildIndex(map).rooms.values()].find((l) => l.room.title === title)!;
const why = (result: ReturnType<typeof apply>): string => (result.ok ? 'applied' : result.reason);

describe('applySubmission', () => {
  it('adds rooms where their place says, links them to published rooms and each other, and leaves the input alone', () => {
    const { map, gate } = published();
    const before = JSON.stringify(map);
    const sent = submission({
      rooms: [
        room('mine-mill', { title: 'The Mill', sector: 'inside', description: 'A quiet mill.', exits: { S: gate, E: 'mine-loft', W: null, U: 'mine-gone', D: 'mine-mill' } }),
        room('mine-loft', { title: 'The Loft', exits: { W: 'mine-mill' } }),
      ],
    });

    const result = ok(apply(map, sent));

    expect(JSON.stringify(map)).toBe(before);
    expect(validateMapFile(JSON.parse(JSON.stringify(result.map))).ok).toBe(true);
    const mill = titled(result.map, 'The Mill');
    const loft = titled(result.map, 'The Loft');
    expect(mill.areaId).toBe(buildIndex(map).rooms.get(gate)!.areaId);
    expect(mill.room).toMatchObject({ sector: 'inside', description: 'A quiet mill.' });
    const exits = (dir: 'S' | 'E' | 'W' | 'U' | 'D') => result.map.links.find((l) => l.id === mill.room.exits[dir]);
    expect(exits('S')).toMatchObject({ to: gate, state: 'confirmed' });
    expect(exits('E')).toMatchObject({ to: loft.room.id });
    expect(exits('W')).toMatchObject({ to: null, state: 'unknown-target' });
    expect(exits('U')).toMatchObject({ to: null, state: 'unknown-target' });
    expect(exits('D')).toBeUndefined();
  });

  it('creates a continent, area and subzone the map does not have, and finds them again by id', () => {
    const { map, gate } = published();
    const at = buildIndex(map).rooms.get(gate)!;
    const sent = submission({
      rooms: [
        room('a', { title: 'Far', place: { continent: 'Isle', area: 'Cove', subzone: 'Sand' } }),
        room('b', { title: 'Near', place: { continentId: at.continentId, continent: 'x', areaId: at.areaId, area: 'x', subzoneId: at.subzoneId, subzone: 'x' } }),
      ],
    });

    const result = ok(apply(map, sent));

    expect(result.map.continents.map((c) => c.name)).toEqual(['Mainland', 'Isle']);
    expect(titled(result.map, 'Near').subzoneId).toBe(at.subzoneId);
  });

  it('only fills an empty or unknown exit of a room that is already published', () => {
    const { map, gate, quay } = published();
    const sent = submission({ rooms: [room(gate, { title: 'Renamed', exits: { N: quay, E: quay } })] });
    const first = ok(apply(map, sent));
    const again = ok(apply(first.map, submission({ rooms: [room(gate, { exits: { N: gate, E: null } })] })));

    const exits = titled(first.map, 'The Gate').room.exits;
    expect(first.map.links.find((l) => l.id === exits.N)).toMatchObject({ to: quay, state: 'confirmed', offPage: true });
    expect(first.map.links.find((l) => l.id === exits.E)).toMatchObject({ to: quay });
    expect(again.map.links).toEqual(first.map.links);
  });

  it('adds a portal once, between published and accepted rooms', () => {
    const { map, gate, quay } = published();
    const sent = submission({ rooms: [room('mine')], portals: [{ from: 'mine', command: 'enter race', to: quay }, { from: gate, command: 'enter rift', to: quay }] });

    const result = ok(apply(map, sent));
    const again = ok(apply(result.map, submission({ portals: [{ from: gate, command: 'enter rift', to: quay }] })));

    expect(result.map.typedLinks).toHaveLength(2);
    expect(again.map.typedLinks).toHaveLength(2);
  });

  it('refuses everything when one accepted item cannot go in', () => {
    const { map, gate, quay } = published();
    const taken = ok(createTypedLink(map, { from: gate, command: 'enter rift', to: quay }, META)).map;

    expect(why(apply(map, submission({ rooms: [room('a')], portals: [{ from: 'a', command: 'enter x', to: 'nowhere' }] })))).toMatch(/neither published nor accepted/);
    expect(why(apply(map, submission({ rooms: [room('a')], portals: [{ from: 'a', command: 'enter x', to: quay }] }), [portalKey(0)]))).toMatch(/neither published nor accepted/);
    const other = ok(createRoom(taken, buildIndex(taken).rooms.get(gate)!.subzoneId, { title: 'Other' }, META));
    expect(why(apply(other.map, submission({ portals: [{ from: gate, command: 'enter rift', to: other.id }] })))).toMatch(/already has a portal/);
    expect(why(apply(map, submission({ rooms: [room('a')] }), ['room:else']))).toMatch(/no item room:else/);
    expect(why(apply(map, submission({ rooms: [room('a', { title: 'x'.repeat(201) })] })))).toMatch(/at most 200/);
  });

  it('adds a route with published ids and areas, replaces the one it corrects, and keeps both when the id is taken', () => {
    const { map, gate, quay } = published();
    const route: NamedRoute = { id: 'rt-1', name: 'To the quay', rooms: [gate, 'mine', quay], waypoints: ['mine'], areaIds: ['whatever'] };
    const first = ok(apply(map, submission({ rooms: [room('mine')], routes: [route] })));
    const mine = titled(first.map, 'Room mine').room.id;

    expect(first.routes).toEqual([{ id: 'rt-1', name: 'To the quay', rooms: [gate, mine, quay], waypoints: [mine], areaIds: [...new Set([buildIndex(map).rooms.get(gate)!.areaId, buildIndex(map).rooms.get(quay)!.areaId])] }]);
    const fixed = ok(apply(first.map, submission({ routes: [{ ...route, id: 'rt-2', publishedId: 'rt-1', rooms: [gate, quay], waypoints: [] }] }), undefined, first.routes));
    expect(fixed.routes.map((r) => [r.id, r.rooms.length])).toEqual([['rt-1', 2]]);
    const same = ok(apply(first.map, submission({ routes: [{ ...route, rooms: [gate, quay], waypoints: [] }] }), undefined, first.routes));
    expect(same.routes.map((r) => r.id)).toEqual(['rt-1', 's-rt-1']);
    // a correction of a route that is gone comes in as a new one
    const gone = ok(apply(map, submission({ routes: [{ ...route, id: 'rt-3', publishedId: 'rt-none', rooms: [gate, quay], waypoints: [] }] })));
    expect(gone.routes.map((r) => r.id)).toEqual(['rt-3']);
  });

  it('refuses a route that uses a room it cannot resolve', () => {
    const { map, gate } = published();
    expect(why(apply(map, submission({ routes: [{ id: 'rt', name: 'Bad', rooms: [gate, 'nowhere'], waypoints: [], areaIds: [] }] })))).toMatch(/neither published nor accepted/);
  });

  it('takes nothing that was not accepted', () => {
    const { map } = published();
    expect(ok(apply(map, submission({ rooms: [room('a')] }), [])).map).toEqual(map);
  });
});

describe('editSubmission', () => {
  const sent = submission({
    rooms: [room('a', { description: 'old', sector: 'inside' })],
    portals: [{ from: 'a', command: 'enter x', to: 'b' }],
    routes: [{ id: 'rt', name: 'Old', rooms: ['a', 'b'], waypoints: [], areaIds: [] }],
  });

  it('applies changes to the named items and drops an emptied optional text', () => {
    const edited = ok(editSubmission(sent, { [roomKey('a')]: { title: 'New', description: '', sector: '' }, [portalKey(0)]: { command: 'enter y', to: 'c' }, [routeKey('rt')]: { name: 'New' } }));
    expect(edited.value.rooms[0]).toEqual({ id: 'a', title: 'New', place, exits: {} });
    expect(edited.value.portals[0]).toEqual({ from: 'a', command: 'enter y', to: 'c' });
    expect(edited.value.routes[0]!.name).toBe('New');
    expect(sent.rooms[0]!.title).toBe('Room a');
  });

  it.each([
    ['an item that is not there', { 'room:zz': { title: 'x' } }, /no item/],
    ['a field a reviewer does not change', { [roomKey('a')]: { name: 'x' } }, /no field/],
    ['a value the format refuses', { [portalKey(0)]: { command: 'say;x' } }, /not a command/],
  ])('refuses %s', (_name, edits, reason) => {
    const result = editSubmission(sent, edits);
    expect(result.ok ? '' : result.reason).toMatch(reason);
  });
});

it('publishes only routes whose rooms the map still has', () => {
  const { map, gate, quay } = published();
  const route = (id: string, rooms: string[]): NamedRoute => ({ id, name: id, rooms, waypoints: [], areaIds: [] });
  expect(publishableRoutes(map, [route('keep', [gate, quay]), route('drop', [gate, 'gone'])]).map((r) => r.id)).toEqual(['keep']);
});
