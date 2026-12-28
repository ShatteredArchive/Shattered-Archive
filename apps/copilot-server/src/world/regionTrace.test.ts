import {
  validateMapFile,
  type Direction,
  type Link,
  type MapFile,
  type Room,
} from '@shatteredarchive/shattered-maps-core';
import { CONFLICT_MIN_COUNT, RegionTracer } from './regionTrace';
import type { ParsedRoomView } from './parseRoom';

/** Invented rooms only. */
const HOLLOW = 'Dusty Hollow';
const LEDGE = 'Windy Ledge';
const ROAD = 'Sandy Road';
const FAR = 'Faraway Pass';

function view(
  title: string,
  exits: Direction[],
  description: string | undefined = `${title} text.`,
  text: 'ok' | 'absent' = 'ok',
): ParsedRoomView {
  const parsed: ParsedRoomView = {
    at: 0,
    title,
    sector: 'desert',
    exits,
    unknownExits: [],
    text,
    contents: [],
    unlisted: false,
  };
  if (description !== undefined) parsed.description = description;
  return parsed;
}

const roomsOf = (map: MapFile): Room[] =>
  map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const roomTitled = (map: MapFile, title: string): Room[] => roomsOf(map).filter((r) => r.title === title);
const linkOf = (map: MapFile, room: Room, dir: Direction): Link =>
  map.links.find((l) => l.id === room.exits[dir]) as Link;

/** One walk: the views in order, each reached by the direction before it (the first has none). */
async function walk(
  tracer: RegionTracer,
  steps: readonly [ParsedRoomView, Direction?][],
  options: { day?: string; session?: string } = {},
): Promise<void> {
  const day = options.day ?? '2026-12-01';
  const session = options.session ?? `${day}:Test-X`;
  for (const [room, dir] of steps)
    await tracer.apply(room, dir === undefined ? { day, session } : { day, session, arrivalDir: dir });
}

describe('RegionTracer: moves between the rooms of a region, by title, exits and description', () => {
  it('writes a room per distinct title, exits and description, and a link per exit that holds how often it was walked', async () => {
    const tracer = new RegionTracer([HOLLOW, LEDGE]);
    const hollow = view(HOLLOW, ['E', 'S']);
    const ledge = view(LEDGE, ['W', 'N']);
    await walk(tracer, [[hollow], [ledge, 'E'], [hollow, 'W'], [ledge, 'E']]);
    const { map, counters } = tracer.result();
    expect(validateMapFile(map).ok).toBe(true);
    expect(roomsOf(map).map((r) => r.title)).toEqual([HOLLOW, LEDGE]);
    const [hollowRoom] = roomTitled(map, HOLLOW);
    const [ledgeRoom] = roomTitled(map, LEDGE);
    const east = linkOf(map, hollowRoom, 'E');
    expect(east).toMatchObject({
      to: ledgeRoom.id,
      traversals: 2,
      reverse: true,
      state: 'confirmed',
      confidence: 0.95,
      lastWalked: '2026-12-01',
    });
    // the way back was walked once, and the east way was walked after it: both are confirmed by each other
    expect(linkOf(map, ledgeRoom, 'W')).toMatchObject({
      to: hollowRoom.id,
      traversals: 1,
      reverse: true,
      state: 'confirmed',
    });
    // exits nobody walked are exits with no destination
    expect(linkOf(map, hollowRoom, 'S')).toMatchObject({
      to: null,
      state: 'unknown-target',
      confidence: 0,
      traversals: 0,
    });
    expect(counters).toEqual({ views: 4, regionViews: 4, steps: 3 });
  });

  it('calls a way walked only one way a candidate, with the single-walk confidence', async () => {
    const tracer = new RegionTracer([HOLLOW, LEDGE]);
    await walk(tracer, [[view(HOLLOW, ['E'])], [view(LEDGE, ['W']), 'E']]);
    const { map } = tracer.result();
    expect(linkOf(map, roomTitled(map, HOLLOW)[0], 'E')).toMatchObject({
      state: 'candidate',
      confidence: 0.6,
      reverse: false,
    });
  });

  it('counts look-alike rooms as one node, so a walk through a corridor of them is a loop on that node', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    const hollow = view(HOLLOW, ['E', 'W']);
    await walk(tracer, [[hollow], [hollow, 'E'], [hollow, 'E'], [hollow, 'W']]);
    const { map, nodes } = tracer.result();
    expect(validateMapFile(map).ok).toBe(true);
    expect(roomsOf(map)).toHaveLength(1);
    const [room] = roomsOf(map);
    expect(linkOf(map, room, 'E')).toMatchObject({ to: room.id, traversals: 2 });
    expect(linkOf(map, room, 'W')).toMatchObject({ to: room.id, traversals: 1 });
    expect(nodes[0]).toMatchObject({ views: 4, days: 1, region: true, hasDescription: true });
  });

  it('keeps a neighbour a move joins to the region, in and out, and nothing else', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    const road = view(ROAD, ['E']);
    // far is only ever joined to the road, which is outside the region too: neither move touches the region
    await walk(tracer, [[view(FAR, ['S'])], [road, 'S'], [road, 'E']]);
    expect(tracer.result().nodes).toEqual([]);
    await walk(tracer, [[road], [view(HOLLOW, ['W']), 'E'], [road, 'W']]);
    const { map, nodes } = tracer.result();
    expect(nodes.map((n) => [n.title, n.region])).toEqual([
      [HOLLOW, true],
      [ROAD, false],
    ]);
    const [roadRoom] = roomTitled(map, ROAD);
    const [hollowRoom] = roomTitled(map, HOLLOW);
    expect(linkOf(map, roadRoom, 'E')).toMatchObject({ to: hollowRoom.id, traversals: 1 });
    expect(linkOf(map, hollowRoom, 'W')).toMatchObject({ to: roadRoom.id, traversals: 1 });
  });

  it('joins nothing when the way here is not known: no move, another session, a session ended, or a view that was refused', async () => {
    const tracer = new RegionTracer([HOLLOW, LEDGE]);
    const hollow = view(HOLLOW, ['E']);
    const ledge = view(LEDGE, ['W']);
    await walk(tracer, [[hollow], [ledge]]);
    await tracer.apply(hollow, { day: '2026-12-01', session: 'a' });
    await tracer.apply(ledge, { day: '2026-12-02', session: 'b', arrivalDir: 'E' });
    await tracer.apply(hollow, { day: '2026-12-02', session: 'b' });
    tracer.endSession();
    await tracer.apply(ledge, { day: '2026-12-02', session: 'b', arrivalDir: 'E' });
    tracer.noteRefused();
    await tracer.apply(hollow, { day: '2026-12-02', session: 'b', arrivalDir: 'W' });
    const { counters, edges } = tracer.result();
    expect(counters.steps).toBe(0);
    expect(edges).toEqual([]);
  });

  it('tells a way that leads to two places a conflict only when the second is walked often enough, and lists both in the report', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    const hollow = view(HOLLOW, ['E']);
    const near = view(LEDGE, ['W']);
    const odd = view(ROAD, ['W']);
    const other = view('Cold Gully', ['W']);
    for (let i = 0; i < 6; i += 1) await walk(tracer, [[hollow], [near, 'E']]);
    for (let i = 0; i < CONFLICT_MIN_COUNT; i += 1) await walk(tracer, [[hollow], [other, 'E']]);
    await walk(tracer, [[hollow], [odd, 'E']]);
    const { map, edges } = tracer.result();
    expect(validateMapFile(map).ok).toBe(true);
    const [hollowRoom] = roomTitled(map, HOLLOW);
    const east = linkOf(map, hollowRoom, 'E');
    expect(east).toMatchObject({ to: roomTitled(map, LEDGE)[0].id, state: 'conflict', confidence: 0, traversals: 6 });
    // the one odd arrival is noise: only the second place walked twice is named
    expect(east.conflictTo).toEqual([roomTitled(map, 'Cold Gully')[0].id]);
    const report = edges.find((e) => e.from === hollowRoom.id && e.dir === 'E');
    expect(report?.targets.map((t) => t.count)).toEqual([6, 2, 1]);
  });

  it('keeps one target as a plain walk when the others are too rare to call a conflict', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    const hollow = view(HOLLOW, ['E']);
    for (let i = 0; i < 20; i += 1) await walk(tracer, [[hollow], [view(LEDGE, ['W']), 'E']]);
    await walk(tracer, [[hollow], [view(ROAD, ['W']), 'E']]);
    const { map } = tracer.result();
    expect(linkOf(map, roomTitled(map, HOLLOW)[0], 'E')).toMatchObject({ state: 'candidate', traversals: 20 });
    expect(linkOf(map, roomTitled(map, HOLLOW)[0], 'E').conflictTo).toBeUndefined();
  });

  it('folds a view with no description into the one described room with its title and exits, walks included', async () => {
    const tracer = new RegionTracer([HOLLOW, LEDGE]);
    const described = view(HOLLOW, ['E']);
    const bare = view(HOLLOW, ['E'], undefined, 'absent');
    const ledge = view(LEDGE, ['W']);
    await walk(tracer, [[described], [ledge, 'E']], { day: '2026-12-01' });
    await walk(tracer, [[bare], [ledge, 'E']], { day: '2026-12-05' });
    const { map, nodes } = tracer.result();
    const hollows = roomTitled(map, HOLLOW);
    expect(hollows).toHaveLength(1);
    expect(linkOf(map, hollows[0], 'E')).toMatchObject({ traversals: 2, lastWalked: '2026-12-05' });
    expect(nodes.find((n) => n.title === HOLLOW)).toMatchObject({
      views: 2,
      days: 2,
      firstDay: '2026-12-01',
      lastDay: '2026-12-05',
      hasDescription: true,
    });
  });

  it('folds a view with no description seen before its described room, and orders equally walked targets by room', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    await walk(tracer, [[view(HOLLOW, ['E'], undefined, 'absent')]], { day: '2026-12-01' });
    await walk(tracer, [[view(HOLLOW, ['E'])]], { day: '2026-12-05' });
    expect(tracer.result().nodes).toEqual([
      expect.objectContaining({ title: HOLLOW, views: 2, firstDay: '2026-12-01', lastDay: '2026-12-05' }),
    ]);
    const east = view(HOLLOW, ['E']);
    for (const target of [view(LEDGE, ['W']), view(ROAD, ['W'])]) {
      await walk(tracer, [[east], [target, 'E']]);
      await walk(tracer, [[east], [target, 'E']]);
    }
    const { edges } = tracer.result();
    const targets = edges[0].targets;
    expect(targets.map((t) => t.count)).toEqual([2, 2]);
    expect(targets.map((t) => t.to)).toEqual([...targets.map((t) => t.to)].sort());
  });

  it('keeps a view with no description apart when no room, or two rooms, could be the one it is', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    const bare = view(HOLLOW, ['E'], undefined, 'absent');
    await walk(tracer, [[bare]]);
    expect(roomTitled(tracer.result().map, HOLLOW)).toHaveLength(1);
    expect(roomTitled(tracer.result().map, HOLLOW)[0].description).toBeUndefined();
    await walk(tracer, [[view(HOLLOW, ['E'], 'first text')], [view(HOLLOW, ['E'], 'second text')]]);
    const rooms = roomTitled(tracer.result().map, HOLLOW);
    expect(rooms).toHaveLength(3);
    expect(rooms.filter((r) => r.description === undefined)).toHaveLength(1);
  });

  it('gives a walked direction a slot even when the game did not list it, and matches the title without case or spacing', async () => {
    const tracer = new RegionTracer(['  dusty   HOLLOW ', '']);
    await walk(tracer, [[view(HOLLOW, ['E'])], [view(LEDGE, ['W']), 'S']]);
    const { map } = tracer.result();
    const [hollowRoom] = roomTitled(map, HOLLOW);
    expect(Object.keys(hollowRoom.exits).sort()).toEqual(['E', 'S']);
    expect(linkOf(map, hollowRoom, 'S')).toMatchObject({ to: roomTitled(map, LEDGE)[0].id });
    expect(validateMapFile(map).ok).toBe(true);
  });

  it('gives the same file for the same walks, whatever order the days came in', async () => {
    const make = async (order: string[]): Promise<string> => {
      const tracer = new RegionTracer([HOLLOW, LEDGE]);
      for (const day of order) await walk(tracer, [[view(HOLLOW, ['E'])], [view(LEDGE, ['W']), 'E']], { day });
      return JSON.stringify(tracer.result().map);
    };
    const forward = await make(['2026-12-01', '2026-12-02']);
    expect(await make(['2026-12-01', '2026-12-02'])).toBe(forward);
    expect(await make(['2026-12-02', '2026-12-01'])).toBe(forward);
  });

  it('records the first and last day, the days seen and the walk counts of a room', async () => {
    const tracer = new RegionTracer([HOLLOW]);
    await walk(tracer, [[view(HOLLOW, ['E'])]], { day: '2026-12-09' });
    await walk(tracer, [[view(HOLLOW, ['E'])]], { day: '2026-12-03' });
    await walk(tracer, [[view(HOLLOW, ['E'])]], { day: '2026-12-03' });
    const [node] = tracer.result().nodes;
    expect(node).toMatchObject({ views: 3, days: 2, firstDay: '2026-12-03', lastDay: '2026-12-09' });
    const [room] = roomsOf(tracer.result().map);
    expect(room.sources).toEqual([{ kind: 'walked', date: '2026-12-09' }]);
    expect(room.history).toEqual([{ at: '2026-12-03', op: 'create' }]);
  });
});
