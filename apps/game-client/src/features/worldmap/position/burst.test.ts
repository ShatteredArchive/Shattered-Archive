/**
 * @jest-environment jsdom
 */
// C28: arrivals come faster than the finder thinks (a speedwalk, a lagging page). The real position service and the real session, over an area
// of 350 rooms that look alike (a maze: one title, a handful of exit sets). Nothing is faked but the site's api and the clock of the game.
jest.mock('../../auth/siteApi', () => ({ siteApiBase: () => 'https://site.test' }));

let capped = false;
jest.mock('@shatteredarchive/shattered-maps-core', () => {
  const actual = jest.requireActual('@shatteredarchive/shattered-maps-core');
  return {
    ...actual,
    // the caps of a hurried phone: one unit of work and a beam of one, so the trail can never finish
    locate: (...args: unknown[]) => {
      const [state, view, matches, lookups] = args as Parameters<typeof actual.locate>;
      return capped
        ? actual.locate(state, view, matches, lookups, { ...actual.DEFAULT_RULES, maxWork: 1, maxBeam: 1 })
        : actual.locate(state, view, matches, lookups);
    },
  };
});

import type { MapFile, Room } from '@shatteredarchive/shattered-maps-core';
import { DispatchEvent } from '../../event-emitter/event-dispatcher';
import { __resetForTests as resetRoomData } from '../../room/roomDataStore';
import type { ApiResult, LoadedArea, SearchResult, WorldMapApi, WorldMapIndex } from '../api';
import { createWorldMapSession, type Location, type ObserveOptions, type WorldMapSession } from '../session';
import { createPositionService } from './positionService';

const COLS = 14;
const ROWS = 25; // 350 rooms
const DIRS = [
  { name: 'north', dir: 'N', back: 'S', dx: 0, dy: -1 },
  { name: 'south', dir: 'S', back: 'N', dx: 0, dy: 1 },
  { name: 'east', dir: 'E', back: 'W', dx: 1, dy: 0 },
  { name: 'west', dir: 'W', back: 'E', dx: -1, dy: 0 },
] as const;

/** A small seeded generator, so every run walks the same maze the same way. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** A perfect maze (one path between any two rooms) over a grid: which neighbours each cell opens to. */
function carve(random: () => number): Map<number, Set<(typeof DIRS)[number]['dir']>> {
  const open = new Map<number, Set<(typeof DIRS)[number]['dir']>>();
  for (let i = 0; i < COLS * ROWS; i += 1) open.set(i, new Set());
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length > 0) {
    const at = stack[stack.length - 1];
    const x = at % COLS;
    const y = Math.floor(at / COLS);
    const next = DIRS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS && !seen.has(ny * COLS + nx);
    });
    if (next.length === 0) {
      stack.pop();
      continue;
    }
    const pick = next[Math.floor(random() * next.length)];
    const to = (y + pick.dy) * COLS + x + pick.dx;
    open.get(at)?.add(pick.dir);
    open.get(to)?.add(pick.back);
    seen.add(to);
    stack.push(to);
  }
  return open;
}

const id = (i: number): string => `m${i}`;

function mazeArea(open: Map<number, Set<string>>): LoadedArea {
  const rooms: Room[] = [];
  const links: unknown[] = [];
  for (const [i, exits] of open) {
    const slots: Record<string, string> = {};
    for (const d of DIRS) {
      if (!exits.has(d.dir)) continue;
      const to = (Math.floor(i / COLS) + d.dy) * COLS + (i % COLS) + d.dx;
      slots[d.dir] = `l-${i}-${d.dir}`;
      links.push({ id: `l-${i}-${d.dir}`, from: id(i), dir: d.dir, to: id(to), state: 'confirmed' });
    }
    rooms.push({ id: id(i), title: 'Winding Maze', exits: slots, sources: [] } as unknown as Room);
  }
  const map = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'C',
        areas: [
          {
            id: 'maze',
            name: 'The Maze',
            placement: null,
            subzones: [{ id: 'maze-main', name: 'Main', kind: 'consistent', rooms }],
          },
        ],
      },
    ],
    links,
  } as unknown as MapFile;
  return { id: 'maze', name: 'The Maze', continentId: 'c1', versionId: 'v1', credits: [], map };
}

const ok = <T>(value: T): ApiResult<T> => ({ ok: true, value });

function mazeApi(area: LoadedArea): WorldMapApi {
  const index: WorldMapIndex = {
    available: true,
    versionId: 'v1',
    credits: [],
    continents: [],
    areas: [{ id: 'maze', name: 'The Maze', continentId: 'c1', rooms: COLS * ROWS }],
  };
  const results = [...Array(COLS * ROWS).keys()].map((i) => ({
    roomId: id(i),
    title: 'Winding Maze',
    areaId: 'maze',
    areaName: 'The Maze',
    subzoneId: 'maze-main',
  }));
  return {
    checkFresh: async () => undefined,
    getIndex: async () => ok(index),
    search: async (q: string) => ok<SearchResult>({ versionId: 'v1', q, total: results.length, results }),
    getArea: async () => ok(area),
  } as unknown as WorldMapApi;
}

interface Walk {
  /** The room the player is really in after each arrival. */
  rooms: number[];
  arrivals: { room: { room: string; sector: string; exits: string[] }; move: string | null; changed: boolean }[];
}

function walkOf(open: Map<number, Set<string>>, length: number, random: () => number): Walk {
  let at = Math.floor(random() * COLS * ROWS);
  const walk: Walk = { rooms: [], arrivals: [] };
  const show = (room: number, move: string | null) => {
    const exits = DIRS.filter((d) => open.get(room)?.has(d.dir)).map((d) => d.name);
    walk.rooms.push(room);
    walk.arrivals.push({ room: { room: 'Winding Maze', sector: 'inside', exits }, move, changed: true });
  };
  show(at, null);
  while (walk.rooms.length < length) {
    const ways = DIRS.filter((d) => open.get(at)?.has(d.dir));
    const way = ways[Math.floor(random() * ways.length)];
    at = (Math.floor(at / COLS) + way.dy) * COLS + (at % COLS) + way.dx;
    show(at, way.dir);
  }
  return walk;
}

const settle = async (until: () => boolean): Promise<void> => {
  for (let i = 0; i < 5000 && !until(); i += 1) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  if (!until()) throw new Error('the arrivals were not all answered');
};

interface Run {
  /** What the session answered for each arrival, in the order it was asked; null where it could not tell yet. */
  answers: (Location | null)[];
  /** Whether each observation was told it was hurried (others were waiting), in the same order. */
  hurried: boolean[];
  /** Milliseconds the session spent answering, all of them (the api is instant here, so this is the finder's own work). */
  ms: number;
}

/** Plays the walk through the real service in bursts of `burst` arrivals sent at once. */
async function play(walk: Walk, burst: number, area: LoadedArea): Promise<Run> {
  const real = createWorldMapSession(mazeApi(area));
  const run: Run = { answers: [], hurried: [], ms: 0 };
  const session: WorldMapSession = {
    ...real,
    observe: async (observation, signal, options?: ObserveOptions) => {
      const started = performance.now();
      try {
        const location = await real.observe(observation, signal, options);
        run.answers.push(location);
        // nothing is sent while an arrival is answered, so who waits now is who waited when it was
        run.hurried.push(options?.hurried?.() === true);
        return location;
      } finally {
        run.ms += performance.now() - started;
      }
    },
  };
  const stop = createPositionService({ session: () => session }).bind();
  try {
    for (let from = 0; from < walk.arrivals.length; from += burst) {
      const batch = walk.arrivals.slice(from, from + burst);
      for (const arrival of batch) DispatchEvent('shatteredarchive:room-arrival', arrival);
      await settle(() => run.answers.length >= from + batch.length);
    }
  } finally {
    stop();
  }
  return run;
}

const ARRIVALS = 300;
const BURST = 15;
/** The budget this test holds the finder to: the time it spends answering the whole walk, divided by its arrivals. */
const BUDGET_MS_PER_ARRIVAL = 5;

const sureCount = (answers: (Location | null)[]): number =>
  answers.filter((a) => a !== null && a.status === 'located' && a.sure).length;

/** Every answer given holds the room the player really is in. */
function expectNoneLost(run: Run, walk: Walk): void {
  run.answers.forEach((answer, i) => {
    if (answer === null) return;
    expect(answer.status).toBe('located');
    if (answer.status === 'located') expect(answer.roomIds).toContain(id(walk.rooms[i]));
  });
}

describe('arrivals faster than the finder (C28)', () => {
  const open = carve(seeded(7));
  const area = mazeArea(open);
  const walk = walkOf(open, ARRIVALS, seeded(11));

  beforeEach(() => {
    capped = false;
    resetRoomData();
  });

  it('has the look-alikes the test is about: 350 rooms, one title, few exit sets', () => {
    expect(open.size).toBe(350);
    const sets = new Set([...open.values()].map((exits) => [...exits].sort().join('')));
    expect(sets.size).toBeLessThanOrEqual(15);
  });

  it('answers every arrival in order, never loses the room the player is in, and refines only when nothing waits', async () => {
    const run = await play(walk, BURST, area);
    expect(run.answers).toHaveLength(ARRIVALS);
    expectNoneLost(run, walk);
    // each burst: the first arrival runs while the rest wait, so all but the last of a burst are hurried
    expect(run.hurried).toEqual(Array.from({ length: ARRIVALS }, (_, i) => i % BURST !== BURST - 1));
    // the area is not known until an arrival that nothing waits behind may ask the site: only the first burst can lack an answer
    expect(run.answers.slice(BURST).every((a) => a !== null)).toBe(true);
    expect(run.answers[BURST - 1]).not.toBeNull();
    expect(run.ms / ARRIVALS).toBeLessThan(BUDGET_MS_PER_ARRIVAL);
    console.info(`burst: ${ARRIVALS} arrivals in ${run.ms.toFixed(0)} ms (${(run.ms / ARRIVALS).toFixed(2)} ms each)`);
  }, 120_000);

  it('is at least as sure when each arrival is given time, and the trail runs for every one', async () => {
    const paced = await play(walk, 1, area);
    expect(paced.answers).toHaveLength(ARRIVALS);
    expect(paced.hurried.every((value) => !value)).toBe(true);
    expectNoneLost(paced, walk);
    const hurriedRun = await play(walk, BURST, area);
    expect(sureCount(paced.answers)).toBeGreaterThanOrEqual(sureCount(hurriedRun.answers));
    expect(paced.ms / ARRIVALS).toBeLessThan(BUDGET_MS_PER_ARRIVAL);
    console.info(
      `paced: ${(paced.ms / ARRIVALS).toFixed(2)} ms each, ${sureCount(paced.answers)} sure; burst: ${sureCount(hurriedRun.answers)} sure`,
    );
  }, 120_000);

  it('keeps the quick answer when the caps stop the trail, with nothing lost and nothing slower', async () => {
    const free = await play(walk, 1, area);
    capped = true;
    const held = await play(walk, 1, area);
    expect(held.answers).toHaveLength(ARRIVALS);
    expectNoneLost(held, walk);
    expect(sureCount(held.answers)).toBeLessThan(sureCount(free.answers));
    expect(held.ms / ARRIVALS).toBeLessThan(BUDGET_MS_PER_ARRIVAL);
  }, 120_000);
});
