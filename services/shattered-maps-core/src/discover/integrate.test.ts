import { isMaybeRoom } from '../maybe.js';
import { cloneJson, type MapFile, type Room } from '../schema.js';
import { validateMapFile } from '../validate.js';
import { CONTRIBUTION_FORMAT, FOUND_CONTINENT_ID, SANDBOX_STAMP, integrateDiscovery, validateContribution } from './integrate.js';
import { validateMapDiscovery, type MapDiscoveryRequest } from './submission.js';

const NOW = new Date('2026-12-11T12:00:00Z');

function request(world: 'dsl' | 'sandbox' = 'sandbox'): MapDiscoveryRequest {
  return {
    world,
    source: 'copilot',
    session: 's-1',
    day: '2026-12-11',
    anchor: { roomId: world === 'dsl' ? 'az11777' : 'mr24413', title: 'Low Mountain Paths' },
    rooms: [
      { key: 'r1', title: 'Beneath the Tempest', sector: 'mountain', seen: 2, exits: [{ dir: 'E', toTitle: 'Low Mountain Paths' }, { dir: 'W', toKey: 'r2' }] },
      { key: 'r2', title: 'Skirting the Devastation', seen: 1, descKey: 'abcdef0123456789', exits: [{ dir: 'E', toKey: 'r1' }, { dir: 'N', toTitle: 'Somewhere Unmapped' }, { dir: 'S' }] },
    ],
  };
}

function contribution(world: 'dsl' | 'sandbox' = 'sandbox', over: Record<string, unknown> = {}) {
  return {
    format: CONTRIBUTION_FORMAT,
    hash: 'a36a7bfe1c12ddba2cc1267f402ea2589381a137b0b65ad7f3d69e8d12213a4a',
    approvedAt: '2026-12-11T12:00:00Z',
    verify: world === 'sandbox' ? SANDBOX_STAMP : null,
    ...request(world),
    ...over,
  };
}

/** A made-up map of one world: an anchor room with an exit north, and a room it leads to. */
function mapOf(world: 'dsl' | 'sandbox', anchorExits: Room['exits'] = { N: 'l1' }): MapFile {
  const prefix = world === 'dsl' ? 'az' : 'mr';
  const anchorId = world === 'dsl' ? 'az11777' : 'mr24413';
  return {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'Mainland',
        areas: [
          {
            id: world === 'dsl' ? 'az-a1' : 'ma-a1',
            name: 'Foothills',
            placement: null,
            subzones: [
              {
                id: 's1',
                name: 'Paths',
                kind: 'consistent',
                rooms: [
                  { id: anchorId, title: 'Low Mountain Paths', exits: anchorExits, sources: [{ kind: world === 'dsl' ? 'azah' : 'builder' }] },
                  { id: `${prefix}2`, title: 'Southern Foothills', exits: { S: 'l2' }, sources: [{ kind: world === 'dsl' ? 'azah' : 'builder' }] },
                ],
              },
            ],
          },
        ],
      },
    ],
    links: [
      { id: 'l1', from: anchorId, dir: 'N', to: `${prefix}2`, state: 'confirmed', confidence: 1, offPage: false, traversals: 0, reverse: false },
      { id: 'l2', from: `${prefix}2`, dir: 'S', to: anchorId, state: 'confirmed', confidence: 1, offPage: false, traversals: 0, reverse: false },
    ],
  };
}

const allRooms = (map: MapFile): Room[] => map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));

describe('validateMapDiscovery', () => {
  it('accepts a well-formed request in its own world, and returns it as is', () => {
    const checked = validateMapDiscovery(request('sandbox'), 'sandbox', NOW);
    expect(checked).toEqual({ ok: true, request: request('sandbox') });
    expect(validateMapDiscovery(request('dsl'), 'dsl', NOW).ok).toBe(true);
  });

  it('refuses the other world, whichever way round, and an anchor of the other world\'s map (ED1)', () => {
    expect(validateMapDiscovery(request('dsl'), 'sandbox', NOW)).toMatchObject({ ok: false, errors: expect.arrayContaining(['world must be "sandbox" (the world of the connection).']) });
    expect(validateMapDiscovery(request('sandbox'), 'dsl', NOW)).toMatchObject({ ok: false });
    const mixed = { ...request('dsl'), anchor: { roomId: 'mr24413', title: 'Low Mountain Paths' } };
    expect(validateMapDiscovery(mixed, 'dsl', NOW)).toMatchObject({ ok: false, errors: ['anchor.roomId is not a room of the dsl map.'] });
  });

  it('takes a discovery from a player as well as from Copilot, and still refuses any other source', () => {
    expect(validateMapDiscovery({ ...request('dsl'), source: 'player' }, 'dsl', NOW)).toMatchObject({ ok: true });
    expect(validateMapDiscovery({ ...request('dsl'), source: 'copilot' }, 'dsl', NOW)).toMatchObject({ ok: true });
    expect(validateMapDiscovery({ ...request('dsl'), source: 'bot' }, 'dsl', NOW)).toMatchObject({ ok: false, errors: ['source must be "copilot" or "player".'] });
  });

  it('lists every problem at once, not the first only', () => {
    const bad = { ...request(), source: 'mirror', session: 'has space', day: '2026-02-30', rooms: [] };
    const checked = validateMapDiscovery(bad, 'sandbox', NOW);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errors).toEqual(expect.arrayContaining([expect.stringContaining('source'), expect.stringContaining('session'), expect.stringContaining('day'), expect.stringContaining('at least one room')]));
  });

  it.each([
    ['not an object', 'text'],
    ['an array', []],
    ['null', null],
  ])('refuses %s', (_name, input) => {
    expect(validateMapDiscovery(input, 'dsl', NOW)).toEqual({ ok: false, errors: ['The request must be an object.'] });
  });

  it.each([
    ['an unknown top-level field', (r: Record<string, unknown>) => { r.characterName = 'Someone'; }, 'unknown field "characterName"'],
    ['an unknown room field', (r: Record<string, any>) => { r.rooms[0].description = 'text'; }, 'unknown field "description"'],
    ['an unknown exit field', (r: Record<string, any>) => { r.rooms[0].exits[0].note = 'x'; }, 'unknown field "note"'],
    ['an unknown anchor field', (r: Record<string, any>) => { r.anchor.extra = 1; }, 'unknown field "extra"'],
    ['a missing anchor', (r: Record<string, any>) => { delete r.anchor; }, 'anchor is missing'],
    ['a bad anchor id', (r: Record<string, any>) => { r.anchor.roomId = 'AZ 1'; }, 'anchor.roomId must be a room id'],
    ['an empty anchor title', (r: Record<string, any>) => { r.anchor.title = ' '; }, 'anchor.title is missing'],
    ['a colour code in a title', (r: Record<string, any>) => { r.rooms[0].title = '\u001b[31mRed'; }, 'invalid characters'],
    ['a long title', (r: Record<string, any>) => { r.rooms[0].title = 'x'.repeat(121); }, 'too long'],
    ['a future day', (r: Record<string, any>) => { r.day = '2027-01-01'; }, 'day must be a real date'],
    ['a day before 2000', (r: Record<string, any>) => { r.day = '1999-12-31'; }, 'day must be a real date'],
    ['a bad sector', (r: Record<string, any>) => { r.rooms[0].sector = 'Not A Sector'; }, 'sector is not a sector name'],
    ['a bad descKey', (r: Record<string, any>) => { r.rooms[1].descKey = 'XYZ'; }, 'descKey must be a hex hash'],
    ['seen of zero', (r: Record<string, any>) => { r.rooms[0].seen = 0; }, 'seen must be 1 to'],
    ['a fractional seen', (r: Record<string, any>) => { r.rooms[0].seen = 1.5; }, 'seen must be 1 to'],
    ['a bad key', (r: Record<string, any>) => { r.rooms[0].key = 'Bad Key'; }, 'room.key must be'],
    ['a repeated key', (r: Record<string, any>) => { r.rooms[1].key = 'r1'; }, 'used twice'],
    ['a bad exit direction', (r: Record<string, any>) => { r.rooms[0].exits[0].dir = 'UP'; }, 'no direction of the game'],
    ['two exits the same way', (r: Record<string, any>) => { r.rooms[0].exits[1].dir = 'E'; }, 'two exits E'],
    ['an exit to a room not in the payload', (r: Record<string, any>) => { r.rooms[0].exits[1].toKey = 'nowhere'; }, 'not in the payload'],
    ['an empty toTitle', (r: Record<string, any>) => { r.rooms[0].exits[0].toTitle = ''; }, 'toTitle is missing'],
    ['a room that is not an object', (r: Record<string, any>) => { r.rooms[1] = 'text'; }, 'a room must be an object'],
    ['exits that are not a list', (r: Record<string, any>) => { r.rooms[0].exits = 'N'; }, 'must have a list of at most'],
    ['too many exits', (r: Record<string, any>) => { r.rooms[0].exits = Array.from({ length: 11 }, () => ({ dir: 'N' })); }, 'must have a list of at most'],
    ['too many rooms', (r: Record<string, any>) => { r.rooms = Array.from({ length: 61 }, (_x, i) => ({ key: `k${i}`, title: `Room ${i}`, seen: 1, exits: [] })); }, 'more than 60 rooms'],
  ])('refuses %s', (_name, change, message) => {
    const r = cloneJson(request('sandbox')) as unknown as Record<string, unknown>;
    change(r);
    const checked = validateMapDiscovery(r, 'sandbox', NOW);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errors.join('\n')).toContain(message);
  });
});

describe('validateContribution', () => {
  it('accepts the file of a Simulacrum finding with its stamp, and of a DSL finding without one', () => {
    expect(validateContribution(contribution('sandbox'), 'sandbox').ok).toBe(true);
    expect(validateContribution(contribution('dsl'), 'dsl').ok).toBe(true);
  });

  it('refuses a stamped (Simulacrum) file as DSL data and an unstamped file as a Simulacrum finding (ED2)', () => {
    expect(validateContribution(contribution('dsl', { verify: SANDBOX_STAMP }), 'dsl')).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining('never DSL data')]) });
    expect(validateContribution(contribution('sandbox', { verify: null }), 'sandbox')).toMatchObject({ ok: false, errors: expect.arrayContaining([expect.stringContaining('stamp')]) });
  });

  it('refuses a file of the other world, a wrong format, a bad hash, a bad date, and a non-object', () => {
    expect(validateContribution(contribution('sandbox'), 'dsl').ok).toBe(false);
    const checked = validateContribution(contribution('sandbox', { format: 'x', hash: 'zz', approvedAt: 'never', verify: 5 }), 'sandbox');
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.errors.join('\n')).toEqual(expect.stringMatching(/format[\s\S]*hash[\s\S]*approvedAt[\s\S]*verify/));
    expect(validateContribution(null, 'dsl')).toEqual({ ok: false, errors: ['The contribution must be an object.'] });
    expect(validateContribution([], 'dsl').ok).toBe(false);
  });
});

describe('integrateDiscovery', () => {
  it('adds the rooms as a new area of maybe rooms under the continent of findings, joined to the anchor, and changes nothing else', () => {
    const map = mapOf('sandbox');
    const before = cloneJson(map);
    const { map: out, report } = integrateDiscovery(map, contribution('sandbox'), 'sandbox');
    expect(map).toEqual(before); // the input is never changed
    expect(report).toMatchObject({ integrated: true, areaId: 'ma-found-a36a7bfe1c12' });
    expect(report.roomIds).toEqual(['mrfa36a7bfe1c12-r1', 'mrfa36a7bfe1c12-r2']);

    const found = out.continents.find((c) => c.id === FOUND_CONTINENT_ID)!;
    expect(found.areas).toHaveLength(1);
    expect(found.areas[0]).toMatchObject({ id: 'ma-found-a36a7bfe1c12', name: 'Found by Copilot: Beneath the Tempest', placement: null });
    const r1 = allRooms(out).find((r) => r.id === 'mrfa36a7bfe1c12-r1')!;
    expect(r1.sector).toBe('mountain');
    expect(isMaybeRoom(r1)).toBe(true); // drawn hatched, never mistaken for a confirmed room (ED12)

    // the way in: the anchor's free west exit leads to the found room, whose east exit comes back
    const anchor = allRooms(out).find((r) => r.id === 'mr24413')!;
    expect(anchor.exits.N).toBe('l1'); // an audited exit is untouched
    const back = out.links.find((l) => l.id === anchor.exits.W)!;
    expect(back).toMatchObject({ from: 'mr24413', dir: 'W', to: 'mrfa36a7bfe1c12-r1', state: 'candidate', confidence: 0.3, offPage: true });
    expect(out.links.find((l) => l.id === r1.exits.E)).toMatchObject({ to: 'mr24413', offPage: true });
    expect(out.links.find((l) => l.id === r1.exits.W)).toMatchObject({ to: 'mrfa36a7bfe1c12-r2', offPage: false });
    // an exit whose target the finding cannot name is an unknown target, not a guess
    const r2 = allRooms(out).find((r) => r.id === 'mrfa36a7bfe1c12-r2')!;
    expect(out.links.find((l) => l.id === r2.exits.N)).toMatchObject({ to: null, state: 'unknown-target', confidence: 0 });
    expect(out.links.find((l) => l.id === r2.exits.S)).toMatchObject({ to: null, state: 'unknown-target' });
    expect(validateMapFile(out).ok).toBe(true);
  });

  it('keeps the Simulacrum stamp on the area, every room and every link for good (ED2)', () => {
    const { map: out } = integrateDiscovery(mapOf('sandbox'), contribution('sandbox'), 'sandbox');
    const area = out.continents.find((c) => c.id === FOUND_CONTINENT_ID)!.areas[0];
    expect(area.sources?.[0]).toMatchObject({ kind: 'copilot', credit: SANDBOX_STAMP, date: '2026-12-11' });
    for (const room of area.subzones[0].rooms) expect(room.sources[0]).toMatchObject({ kind: 'copilot', credit: SANDBOX_STAMP });
    for (const link of out.links.filter((l) => l.id.startsWith('mrfl'))) expect(link.sources?.[0]).toMatchObject({ kind: 'copilot', credit: SANDBOX_STAMP });
  });

  it('a DSL finding gets a DSL id and no stamp, and refuses a Simulacrum file or map (ED1)', () => {
    const { map: out, report } = integrateDiscovery(mapOf('dsl'), contribution('dsl'), 'dsl');
    expect(report).toMatchObject({ integrated: true, areaId: 'az-found-a36a7bfe1c12' });
    expect(allRooms(out).some((r) => r.id === 'azfa36a7bfe1c12-r1')).toBe(true);
    expect(out.continents.find((c) => c.id === FOUND_CONTINENT_ID)!.areas[0].sources?.[0]?.credit).toBeUndefined();
    expect(validateMapFile(out).ok).toBe(true);

    const dslMap = mapOf('dsl');
    expect(integrateDiscovery(dslMap, contribution('sandbox'), 'dsl')).toMatchObject({ map: dslMap, report: { integrated: false } });
    const sandboxMap = mapOf('sandbox');
    expect(integrateDiscovery(sandboxMap, contribution('dsl'), 'sandbox')).toMatchObject({ map: sandboxMap, report: { integrated: false } });
  });

  it('refuses an anchor the map does not hold, in either world (the id says which world it is)', () => {
    const map = mapOf('sandbox');
    const result = integrateDiscovery(map, contribution('sandbox', { anchor: { roomId: 'mr99999', title: 'Low Mountain Paths' } }), 'sandbox');
    expect(result.report).toEqual({ integrated: false, notes: ['the anchor room "mr99999" is not in this map.'] });
    expect(result.map).toBe(map);
    const crossed = integrateDiscovery(mapOf('dsl'), contribution('sandbox'), 'dsl');
    expect(crossed.report.integrated).toBe(false);
  });

  it('integrating the same file twice changes nothing the second time', () => {
    const once = integrateDiscovery(mapOf('sandbox'), contribution('sandbox'), 'sandbox').map;
    const twice = integrateDiscovery(once, contribution('sandbox'), 'sandbox');
    expect(twice.report).toEqual({ integrated: false, areaId: 'ma-found-a36a7bfe1c12', notes: ['already integrated.'] });
    expect(twice.map).toBe(once);
  });

  it('leaves an audited exit of the anchor as it is when the way back has no free slot, and says so', () => {
    const { map: out, report } = integrateDiscovery(mapOf('sandbox', { N: 'l1', W: 'l-audited' }), contribution('sandbox'), 'sandbox');
    expect(report.integrated).toBe(true);
    expect(report.notes.join('\n')).toContain('already has an exit W');
    expect(allRooms(out).find((r) => r.id === 'mr24413')!.exits.W).toBe('l-audited');
  });

  it('notes a title that differs from the anchor\'s in the map, and still integrates', () => {
    const { report } = integrateDiscovery(mapOf('sandbox'), contribution('sandbox', { anchor: { roomId: 'mr24413', title: 'Another Name' } }), 'sandbox');
    expect(report.integrated).toBe(true);
    expect(report.notes.join('\n')).toContain('the anchor\'s title in the map is "Low Mountain Paths"');
  });

  it('refuses when an id would collide, and when the map is full', () => {
    const colliding = mapOf('sandbox');
    colliding.continents[0].areas[0].subzones[0].rooms.push({ id: 'mrfa36a7bfe1c12-r1', title: 'Taken', exits: {}, sources: [{ kind: 'builder' }] });
    expect(integrateDiscovery(colliding, contribution('sandbox'), 'sandbox').report.notes.join('\n')).toContain('would collide');
    const huge = mapOf('sandbox');
    huge.continents[0].areas[0].subzones[0].rooms.push(...Array.from({ length: 60_000 }, (_x, i) => ({ id: `mrx${i}`, title: 'x', exits: {}, sources: [{ kind: 'builder' as const }] })));
    expect(integrateDiscovery(huge, contribution('sandbox'), 'sandbox').report.notes).toEqual(['the map is full.']);
  });

  it('adds the second finding to the same continent of findings', () => {
    const first = integrateDiscovery(mapOf('sandbox'), contribution('sandbox'), 'sandbox').map;
    const other = contribution('sandbox', { hash: 'b'.repeat(40), anchor: { roomId: 'mr2', title: 'Southern Foothills' }, rooms: [{ key: 'q1', title: 'Elsewhere', seen: 1, exits: [{ dir: 'N', toTitle: 'Southern Foothills' }] }] });
    const second = integrateDiscovery(first, other, 'sandbox').map;
    expect(second.continents.filter((c) => c.id === FOUND_CONTINENT_ID)).toHaveLength(1);
    expect(second.continents.find((c) => c.id === FOUND_CONTINENT_ID)!.areas.map((a) => a.id)).toEqual(['ma-found-a36a7bfe1c12', 'ma-found-bbbbbbbbbbbb']);
    expect(allRooms(second).find((r) => r.id === 'mr2')!.exits.S).toBe('l2'); // the audited exit stays
  });
});
