import {
  validateMapFile,
  type Direction,
  type Link,
  type MapFile,
  type Room,
} from '@shatteredarchive/shattered-maps-core';
import type { ViewStep } from './memory';
import type { ParsedRoomView } from './parseRoom';
import { PathTracer } from './pathTrace';

/** Invented rooms only. */
const HALL = 'Dusty Hall';
const GATE = 'Iron Gate';
const YARD = 'Quiet Yard';
const FAR = 'Faraway Pass';

const EXIT_WORDS: Record<Direction, string> = {
  N: 'north',
  NE: 'northeast',
  E: 'east',
  SE: 'southeast',
  S: 'south',
  SW: 'southwest',
  W: 'west',
  NW: 'northwest',
  U: 'up',
  D: 'down',
};

function view(
  title: string,
  exits: Direction[],
  description: string | undefined = `${title} text.`,
  things: string[] = [],
  text: 'ok' | 'absent' = 'ok',
): ParsedRoomView {
  const parsed: ParsedRoomView = {
    at: 0,
    title,
    sector: 'desert',
    exits,
    unknownExits: [],
    text,
    contents: things.map((label) => ({ label, kind: 'unknown' as const })),
    unlisted: false,
  };
  if (description !== undefined) parsed.description = description;
  return parsed;
}

/** What the game prints for a room, as one step of a walk. */
function printed(title: string, exits: Direction[], description = `${title} text.`, things: string[] = []): string[] {
  return [title, description, `[Exits: ${exits.map((d) => EXIT_WORDS[d]).join(' ')}]`, ...things];
}

const step = (dir: Direction, lines: string[] = []): ViewStep => ({ dir, lines });

const roomsOf = (map: MapFile): Room[] =>
  map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms)));
const roomsTitled = (map: MapFile, title: string): Room[] => roomsOf(map).filter((r) => r.title === title);
const linkOf = (map: MapFile, room: Room, dir: Direction): Link =>
  map.links.find((l) => l.id === room.exits[dir]) as Link;

interface Arrival {
  view: ParsedRoomView;
  steps?: ViewStep[];
}

async function walk(
  tracer: PathTracer,
  arrivals: readonly Arrival[],
  options: { day?: string; session?: string } = {},
): Promise<void> {
  const day = options.day ?? '2026-12-01';
  const session = options.session ?? `${day}:Test-X`;
  for (const arrival of arrivals) {
    await tracer.apply(
      arrival.view,
      arrival.steps === undefined ? { day, session } : { day, session, steps: arrival.steps },
    );
  }
}

describe('PathTracer: the rooms of a region from what was typed and what was seen', () => {
  it('counts each room of a corridor of look-alike rooms, though the game sent one room view for the lot', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    const hall = view(HALL, ['E', 'W']);
    // three moves east: two more rooms that look like the hall, then the gate
    await walk(tracer, [
      { view: hall },
      {
        view: view(GATE, ['W']),
        steps: [
          step('E', printed(HALL, ['E', 'W'], undefined, ['A grey wolf prowls here.'])),
          step('E', printed(HALL, ['E', 'W'])),
          step('E'),
        ],
      },
    ]);
    const { map, counters, detail } = tracer.result();
    expect(validateMapFile(map).ok).toBe(true);
    expect(roomsTitled(map, HALL)).toHaveLength(3);
    expect(roomsTitled(map, GATE)).toHaveLength(1);
    expect(counters).toMatchObject({ views: 2, regionViews: 2, steps: 3 });
    expect(detail).toMatchObject({ typed: 3, passedThrough: 2, refused: 0, unreadable: 0 });
    const [first, second, third] = roomsTitled(map, HALL).sort(
      (a, b) => Number(!!linkOf(map, a, 'E').to) - Number(!!linkOf(map, b, 'E').to),
    );
    // the chain leads from one room to the next, east each time, ending at the gate
    const next = (room: Room): string | null => linkOf(map, room, 'E').to;
    const ids = new Set([first.id, second.id, third.id]);
    expect([first, second, third].filter((r) => next(r) !== null && ids.has(next(r) as string))).toHaveLength(2);
  });

  it('does not count a refused move, which prints a sentence and no exits line', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [
      { view: view(HALL, ['E', 'N']) },
      { view: view(GATE, ['W']), steps: [step('N', ['Alas, you cannot go that way.']), step('E')] },
    ]);
    const { map, detail } = tracer.result();
    expect(roomsOf(map)).toHaveLength(2);
    const [hall] = roomsTitled(map, HALL);
    expect(linkOf(map, hall, 'E').to).toBe(roomsTitled(map, GATE)[0].id);
    expect(linkOf(map, hall, 'N').to).toBeNull();
    expect(detail).toMatchObject({ typed: 2, refused: 1, passedThrough: 0 });
  });

  it('breaks the walk where a move printed nothing readable, so no way is followed through it', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [{ view: view(HALL, ['E']) }, { view: view(GATE, ['W']), steps: [step('E', []), step('E')] }]);
    const { map, detail } = tracer.result();
    expect(detail).toMatchObject({ unreadable: 1 });
    expect(linkOf(map, roomsTitled(map, HALL)[0], 'E').to).toBeNull();
  });

  it('follows no way after a command that is not a compass move: a gate or a portal is a shortcut, not a path', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [{ view: view(HALL, ['E']) }, { view: view(GATE, ['W']) }]);
    const { map, counters } = tracer.result();
    expect(roomsOf(map)).toHaveLength(2);
    expect(map.links.every((l) => l.to === null)).toBe(true);
    expect(counters.steps).toBe(0);
  });

  it('keeps the old single-move context working, and does not follow a move into a new session', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await tracer.apply(view(HALL, ['E']), { day: '2026-12-01', session: 'a' });
    await tracer.apply(view(GATE, ['W']), { day: '2026-12-01', session: 'a', arrivalDir: 'E' });
    await tracer.apply(view(HALL, ['E']), { day: '2026-12-02', session: 'b', arrivalDir: 'W' });
    const { map, counters } = tracer.result();
    expect(counters.steps).toBe(1);
    expect(linkOf(map, roomsTitled(map, HALL)[0], 'E').to).toBe(roomsTitled(map, GATE)[0].id);
  });

  it('keeps only the rooms of the region and the one room beside it on each side of a stretch', async () => {
    const tracer = new PathTracer([HALL]);
    await walk(tracer, [
      { view: view('Lonely Road', ['E']) },
      { view: view(YARD, ['E', 'W']), steps: [step('E')] },
      { view: view(HALL, ['E', 'W']), steps: [step('E')] },
      { view: view(FAR, ['E', 'W']), steps: [step('E')] },
      { view: view('Distant Bend', ['E', 'W']), steps: [step('E')] },
    ]);
    const { map, nodes } = tracer.result();
    expect(
      roomsOf(map)
        .map((r) => r.title)
        .sort(),
    ).toEqual([FAR, HALL, YARD].sort());
    expect(nodes.find((n) => n.title === HALL)?.region).toBe(true);
    expect(nodes.find((n) => n.title === YARD)?.region).toBe(false);
  });

  it('starts a new stretch after a long way outside, and joins it to the first where the rooms agree', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    const hall = view(HALL, ['E', 'W']);
    const gate = view(GATE, ['W']);
    await walk(tracer, [
      { view: hall },
      { view: gate, steps: [step('E')] },
      { view: view(YARD, ['E']), steps: [step('W')] },
      { view: view(FAR, ['E']), steps: [step('E')] },
      { view: view('Other Road', ['E']), steps: [step('E')] },
      { view: hall, steps: [step('E')] },
      { view: gate, steps: [step('E')] },
    ]);
    const { map, detail } = tracer.result();
    expect(detail?.stretches).toBe(2);
    expect(roomsTitled(map, HALL)).toHaveLength(1);
    expect(roomsTitled(map, GATE)).toHaveLength(1);
  });
});

describe('PathTracer: which rooms are one room', () => {
  const along = (titles: [string, Direction[], string[]?][], dirs: Direction[]): Arrival[] =>
    titles.map(([title, exits, things], i) => ({
      view: view(title, exits, undefined, things ?? []),
      ...(i === 0 ? {} : { steps: [step(dirs[i - 1])] }),
    }));

  it('joins two walks that cross at two different rooms into one picture, so the shared rooms are one room each', async () => {
    const tracer = new PathTracer([HALL, GATE, YARD, FAR]);
    await walk(
      tracer,
      along(
        [
          [HALL, ['E']],
          [GATE, ['E', 'W']],
          [YARD, ['E', 'W']],
        ],
        ['E', 'E'],
      ),
      { session: 'a:X' },
    );
    await walk(
      tracer,
      along(
        [
          [GATE, ['E', 'W']],
          [YARD, ['E', 'W']],
          [FAR, ['W']],
        ],
        ['E', 'E'],
      ),
      { session: 'b:X', day: '2026-12-02' },
    );
    const { map, detail } = tracer.result();
    expect(detail?.pictures).toBe(1);
    expect(
      roomsOf(map)
        .map((r) => r.title)
        .sort(),
    ).toEqual([FAR, GATE, HALL, YARD].sort());
  });

  it('does not join walks that share only one look that lies in two places, so the look-alike rooms stay apart', async () => {
    const tracer = new PathTracer([HALL, GATE, YARD, FAR]);
    // first walk: hall, gate, hall again two steps on (the look repeats), then the yard
    await walk(
      tracer,
      along(
        [
          [HALL, ['E', 'W']],
          [GATE, ['E', 'W']],
          [HALL, ['E', 'W']],
          [YARD, ['W']],
        ],
        ['E', 'E', 'E'],
      ),
      { session: 'a:X' },
    );
    await walk(
      tracer,
      along(
        [
          [FAR, ['E']],
          [HALL, ['E', 'W']],
          [FAR, ['W']],
        ],
        ['E', 'E'],
      ),
      { session: 'b:X', day: '2026-12-02' },
    );
    const { detail } = tracer.result();
    expect(detail?.pictures).toBe(2);
  });

  it('joins walks on a single look when it is the only room of that look on both sides', async () => {
    const tracer = new PathTracer([HALL, GATE, YARD]);
    await walk(
      tracer,
      along(
        [
          [HALL, ['E']],
          [GATE, ['W']],
        ],
        ['E'],
      ),
      { session: 'a:X' },
    );
    await walk(
      tracer,
      along(
        [
          [YARD, ['E']],
          [HALL, ['E']],
        ],
        ['E'],
      ),
      { session: 'b:X', day: '2026-12-02' },
    );
    const { map, detail } = tracer.result();
    expect(detail?.pictures).toBe(1);
    expect(roomsTitled(map, HALL)).toHaveLength(1);
  });

  describe('an altar fixed in a room of a maze of look-alike rooms', () => {
    const ALTAR = 'The vernal altar of Spring floats here, causing the rain to pour down ever harder.';
    const corridor = (altar: boolean): Arrival[] => [
      { view: view(HALL, ['E', 'W'], undefined, altar ? [ALTAR] : []) },
      {
        view: view(HALL, ['E', 'W']),
        steps: [step('E', printed(HALL, ['E', 'W'])), step('E', printed(HALL, ['E', 'W']))],
      },
    ];

    it('lets two walks through the same altar be laid against each other, so the look-alike rooms beside it are the same rooms', async () => {
      const tracer = new PathTracer([HALL]);
      await walk(tracer, corridor(true), { session: 'a:X' });
      await walk(tracer, corridor(true), { session: 'b:X', day: '2026-12-02' });
      const { map, detail } = tracer.result();
      expect(detail?.pictures).toBe(1);
      expect(roomsTitled(map, HALL)).toHaveLength(3);
    });

    it('cannot tell the same two walks apart without the altar: look-alike rooms in a line fit anywhere', async () => {
      const tracer = new PathTracer([HALL]);
      await walk(tracer, corridor(false), { session: 'a:X' });
      await walk(tracer, corridor(false), { session: 'b:X', day: '2026-12-02' });
      expect(tracer.result().detail?.pictures).toBe(2);
    });
  });

  it('keeps walks apart when the things in the rooms are completely different, even if title, text and exits match', async () => {
    const same = async (things: [string[], string[], string[], string[]]): Promise<number> => {
      const tracer = new PathTracer([HALL, GATE]);
      await walk(
        tracer,
        along(
          [
            [HALL, ['E'], things[0]],
            [GATE, ['E', 'W'], things[1]],
            [YARD, ['W'], []],
          ],
          ['E', 'E'],
        ),
        { session: 'a:X' },
      );
      await walk(
        tracer,
        along(
          [
            [HALL, ['E'], things[2]],
            [GATE, ['E', 'W'], things[3]],
            [YARD, ['W'], []],
          ],
          ['E', 'E'],
        ),
        { session: 'b:X', day: '2026-12-02' },
      );
      return tracer.result().detail?.pictures as number;
    };
    expect(await same([['A pale wolf'], ['A brass lamp'], ['A grey fox'], ['A clay pot']])).toBe(2);
    // a wanderer in one room, or the same thing in either, does not disagree
    expect(await same([['A pale wolf'], [], [], ['A clay pot']])).toBe(1);
    expect(await same([['A pale wolf'], ['A brass lamp'], ['A pale wolf', 'A grey fox'], ['A brass lamp']])).toBe(1);
  });

  it('does not count a person as a thing in the room', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    const a = view(HALL, ['E'], undefined, []);
    a.contents.push({ label: 'Someone Else is here', kind: 'player' });
    const b = view(HALL, ['E'], undefined, []);
    b.contents.push({ label: 'Another Person is here', kind: 'player' });
    await walk(tracer, [{ view: a }, { view: view(GATE, ['W']), steps: [step('E')] }], { session: 'a:X' });
    await walk(tracer, [{ view: b }, { view: view(GATE, ['W']), steps: [step('E')] }], {
      session: 'b:X',
      day: '2026-12-02',
    });
    expect(tracer.result().detail?.pictures).toBe(1);
  });

  it('says how many places hold two different looks, where walks that should agree do not', async () => {
    const tracer = new PathTracer([HALL, GATE, YARD, FAR]);
    await walk(
      tracer,
      along(
        [
          [HALL, ['E']],
          [GATE, ['E', 'W']],
          [YARD, ['E', 'W']],
          [FAR, ['W']],
        ],
        ['E', 'E', 'E'],
      ),
      { session: 'a:X' },
    );
    // the second walk agrees on two rooms but puts a different room where the first has the far pass
    await walk(
      tracer,
      along(
        [
          [GATE, ['E', 'W']],
          [YARD, ['E', 'W']],
          [HALL, ['W']],
        ],
        ['E', 'E'],
      ),
      { session: 'b:X', day: '2026-12-02' },
    );
    const { detail } = tracer.result();
    expect(detail?.pictures).toBe(1);
    expect(detail?.placesWithTwoLooks).toBe(1);
  });

  it('joins pictures made apart once a later walk shows they overlap', async () => {
    const tracer = new PathTracer([HALL, GATE, YARD, FAR, 'Hidden Nook']);
    await walk(
      tracer,
      along(
        [
          [HALL, ['E']],
          [GATE, ['E', 'W']],
          [YARD, ['E', 'W']],
        ],
        ['E', 'E'],
      ),
      { session: 'a:X' },
    );
    await walk(
      tracer,
      along(
        [
          ['Hidden Nook', ['E']],
          [FAR, ['W']],
        ],
        ['E'],
      ),
      { session: 'b:X', day: '2026-12-02' },
    );
    expect(tracer.result().detail?.pictures).toBe(2);
    // a walk from the yard to the nook ties the two pictures together
    await walk(
      tracer,
      along(
        [
          [YARD, ['E', 'W']],
          ['Hidden Nook', ['E']],
        ],
        ['E'],
      ),
      { session: 'c:X', day: '2026-12-03' },
    );
    const { map, detail } = tracer.result();
    expect(detail?.pictures).toBe(1);
    expect(roomsOf(map)).toHaveLength(5);
  });
});

describe('PathTracer: rooms whose text could not be read, sessions and refused views', () => {
  it('gives a room seen without its text the description of the one room that looks like it', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [
      { view: view(HALL, ['E']) },
      { view: view(GATE, ['W']), steps: [step('E')] },
      { view: view(HALL, ['E'], undefined, [], 'absent'), steps: [step('W')] },
    ]);
    expect(roomsTitled(tracer.result().map, HALL)).toHaveLength(1);
  });

  it('keeps a room with no description when more than one described room looks like it', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [
      { view: view(HALL, ['E'], 'First text.') },
      { view: view(GATE, ['W']), steps: [step('E')] },
      { view: view(HALL, ['E'], 'Second text.'), steps: [step('W')] },
      { view: view(HALL, ['E'], undefined, [], 'absent'), steps: [step('N')] },
    ]);
    const hallRooms = roomsTitled(tracer.result().map, HALL);
    expect(hallRooms.filter((r) => r.description === undefined)).toHaveLength(1);
  });

  it('ends a stretch at the end of a session and at a view that could not be read, so no move is joined across them', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await tracer.apply(view(HALL, ['E']), { day: '2026-12-01', session: 'a' });
    tracer.endSession();
    await tracer.apply(view(GATE, ['W']), { day: '2026-12-01', session: 'a', steps: [step('E')] });
    tracer.noteRefused();
    await tracer.apply(view(HALL, ['E']), { day: '2026-12-01', session: 'a', steps: [step('W')] });
    expect(tracer.result().counters.steps).toBe(0);
  });

  it('writes a map that validates and whose rooms carry the day they were last seen', async () => {
    const tracer = new PathTracer([HALL, GATE]);
    await walk(tracer, [{ view: view(HALL, ['E']) }, { view: view(GATE, ['W']), steps: [step('E')] }], {
      day: '2026-12-05',
    });
    const { map } = tracer.result();
    expect(validateMapFile(map).ok).toBe(true);
    expect(roomsOf(map).every((r) => r.sources?.[0].date === '2026-12-05')).toBe(true);
  });
});
