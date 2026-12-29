// The route service: states, tentative starts, avoid options named when they block, moving along and off a route, newer searches winning.
import {
  findRoute,
  type AreaLink,
  type Direction,
  type Link,
  type MapFile,
  type TypedLink,
} from '@shatteredarchive/shattered-maps-core';
import type {
  AgentArea,
  ApiResult,
  Approaches,
  ApproachesQuery,
  LoadedArea,
  RoomArea,
  WorldMapApi,
  WorldMapIndex,
  RouteAreas,
  RouteAreasQuery,
} from '../api';
import type { ObservedRoom } from '../position/positionService';
import type { Location } from '../session';
import { memoryKvStore } from '../../autoleveling/autoleveling-idb';
import { createPortalStore, type PortalStore } from '../mine/portalStore';
import { createDestinationStore, type Destination, type DestinationStore } from './destination';
import type { GateRecord } from './gateRecords';
import { createRouteService, FACTS_MAX_AGE_MS, type RouteService, type RouteState } from './routeService';
import { createRouteSettingsStore, type RouteSettingsStore } from './routeSettings';

interface RoomSpec {
  id: string;
  sector?: string;
}

const lnk = (from: string, dir: Direction, to: string, extra: Partial<Link> = {}): Link => ({
  id: `${from}-${dir}`,
  from,
  dir,
  to,
  state: 'confirmed',
  confidence: 1,
  offPage: false,
  traversals: 0,
  reverse: false,
  ...extra,
});

function areaPage(
  id: string,
  rooms: RoomSpec[],
  links: Link[],
  kind: 'consistent' | 'maze' = 'consistent',
): LoadedArea {
  const map: MapFile = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'Mainland',
        areas: [
          {
            id,
            name: `Area ${id}`,
            placement: null,
            subzones: [
              {
                id: `${id}-main`,
                name: 'Main',
                kind,
                rooms: rooms.map((r) => ({
                  id: r.id,
                  title: r.id,
                  exits: {},
                  sources: [{ kind: 'walked' as const }],
                  ...(r.sector ? { sector: r.sector } : {}),
                })),
              },
            ],
          },
        ],
      },
    ],
    links,
  };
  return { id, name: `Area ${id}`, continentId: 'c1', versionId: 'v1', credits: [], map };
}

// a (a1 a2 k1) east to b (b1 b2) east to c (c1); a south to d (d1 d2, swimming); a north to m (m1 m2, a maze); z stands alone
function world(): Record<string, LoadedArea> {
  return {
    a: areaPage(
      'a',
      [{ id: 'a1' }, { id: 'a2' }, { id: 'k1' }],
      [
        lnk('a1', 'E', 'a2'),
        lnk('a2', 'W', 'a1'),
        lnk('a2', 'E', 'b1', { offPage: true }),
        lnk('a2', 'S', 'd1', { offPage: true }),
        lnk('a2', 'N', 'm1', { offPage: true }),
        lnk('a1', 'W', 'k1', { door: 'locked' }),
        lnk('k1', 'E', 'a1'),
      ],
    ),
    b: areaPage('b', [{ id: 'b1' }, { id: 'b2' }], [lnk('b1', 'E', 'b2'), lnk('b2', 'E', 'c1', { offPage: true })]),
    c: areaPage('c', [{ id: 'c1' }], []),
    d: areaPage(
      'd',
      [
        { id: 'd1', sector: 'swim' },
        { id: 'd2', sector: 'swim' },
      ],
      [lnk('d1', 'S', 'd2')],
    ),
    m: areaPage('m', [{ id: 'm1' }, { id: 'm2' }], [lnk('m1', 'N', 'm2')], 'maze'),
    z: areaPage('z', [{ id: 'z1' }], []),
  };
}

// a2 south into d: d1 swims, d2 is the ocean, d3 is the goal. Water and the ocean are both in the way.
function twoBarriers(): Record<string, LoadedArea> {
  return {
    ...world(),
    d: areaPage(
      'd',
      [{ id: 'd1', sector: 'swim' }, { id: 'd2', sector: 'ocean' }, { id: 'd3' }],
      [lnk('d1', 'S', 'd2'), lnk('d2', 'S', 'd3')],
    ),
  };
}

const areaLinks: AreaLink[] = [
  { from: 'a', to: 'b', dir: 'E', count: 1 },
  { from: 'b', to: 'c', dir: 'E', count: 1 },
  { from: 'a', to: 'd', dir: 'S', count: 1 },
  { from: 'a', to: 'm', dir: 'N', count: 1 },
];

const HTTP_404: ApiResult<never> = { ok: false, error: { kind: 'http', status: 404, message: 'none' } };

function indexOf(
  versionId = 'v1',
  continentOf: Record<string, string> = {},
  links: AreaLink[] = areaLinks,
  areaIds: string[] = ['a', 'b', 'c', 'd', 'm', 'z'],
): WorldMapIndex {
  return {
    available: true,
    versionId,
    credits: [],
    continents: [
      { id: 'c1', name: 'Mainland', areas: 6, rooms: 12 },
      ...(Object.values(continentOf).includes('c2') ? [{ id: 'c2', name: 'Far Land', areas: 2, rooms: 2 }] : []),
    ],
    areas: areaIds.map((id) => ({ id, name: `Area ${id}`, continentId: continentOf[id] ?? 'c1', rooms: 1 })),
    areaLinks: links,
  };
}

interface FakeOptions {
  /** The area links of the index, when a test needs a map of its own. */
  areaLinks?: AreaLink[];
  /** The areas the index lists, when a test needs a map of its own (the usual six otherwise). */
  areaIds?: string[];
  /** Without the two area-fact calls, as a site or client that has none. */
  noFacts?: boolean;
  areas?: Record<string, LoadedArea>;
  /** A site that has GET /route-areas, answering this. */
  routeAreas?: (query: RouteAreasQuery) => ApiResult<RouteAreas> | Promise<ApiResult<RouteAreas>>;
  /** A site that has GET /approaches, answering this. */
  approaches?: (query: ApproachesQuery) => ApiResult<Approaches> | Promise<ApiResult<Approaches>>;
  /** The site holds gate sightings for the areas kb (map area b) and dd (map area d). */
  gateRules?: boolean;
  /** Areas on a continent other than c1: area id to continent id. */
  continents?: Record<string, string>;
}

function fakeApi(options: FakeOptions = {}) {
  const continentOf = options.continents ?? {};
  const areas = Object.fromEntries(
    Object.entries(options.areas ?? world()).map(([id, area]) => [id, { ...area, continentId: continentOf[id] ?? 'c1' }]),
  );
  const state = {
    version: 'v1',
    gate: null as Promise<void> | null,
    indexFails: false,
    roomsGone: false,
    getArea: [] as string[],
    /** The areas asked for with keep: false (the skeleton warming the map). */
    notKept: [] as string[],
    checkFresh: 0,
    getIndex: 0,
    roomAreaOffline: false,
    failArea: null as string | null,
    failRoomArea: null as string | null,
    factsFail: false,
    indexGate: null as Promise<void> | null,
    roomGate: null as { room: string; nth: number; promise: Promise<void> } | null,
    roomCalls: {} as Record<string, number>,
    asked: [] as RouteAreasQuery[],
    askedApproaches: [] as ApproachesQuery[],
  };
  const where = (roomId: string): string | undefined =>
    Object.keys(areas).find((id) =>
      areas[id].map.continents[0].areas[0].subzones[0].rooms.some((r) => r.id === roomId),
    );
  const agentAreas: AgentArea[] = [
    {
      id: 'kb',
      name: 'Kingdom of B',
      flags: ['IsKingdom'],
      gateposts: [],
      ...(options.gateRules ? { gateRules: { attempts: 5, successes: 4, castSectors: { ocean: 4 } } } : {}),
    },
    {
      id: 'dd',
      name: 'Danger D',
      flags: ['IsDangerous'],
      gateposts: [],
      ...(options.gateRules ? { gateRules: { attempts: 1, successes: 1, castSectors: { forest: 1 } } } : {}),
    },
  ];
  const api = {
    checkFresh: async () => {
      state.checkFresh += 1;
    },
    getIndex: async (): Promise<ApiResult<WorldMapIndex>> => {
      state.getIndex += 1;
      if (state.indexGate) await state.indexGate;
      return state.indexFails ? { ok: false, error: { kind: 'offline' } } : { ok: true, value: indexOf(state.version, continentOf, options.areaLinks, options.areaIds) };
    },
    getArea: async (id: string, _signal?: AbortSignal, o?: { keep?: boolean }): Promise<ApiResult<LoadedArea>> => {
      state.getArea.push(id);
      if (o?.keep === false) state.notKept.push(id);
      if (state.gate) await state.gate;
      if (id === state.failArea) return { ok: false, error: { kind: 'http', status: 500, message: 'boom' } };
      return areas[id] ? { ok: true, value: areas[id] } : HTTP_404;
    },
    getRoomArea: async (roomId: string): Promise<ApiResult<RoomArea>> => {
      state.roomCalls[roomId] = (state.roomCalls[roomId] ?? 0) + 1;
      if (state.roomGate?.room === roomId && state.roomGate.nth === state.roomCalls[roomId])
        await state.roomGate.promise;
      if (state.roomAreaOffline || roomId === state.failRoomArea) return { ok: false, error: { kind: 'offline' } };
      const id = state.roomsGone ? undefined : where(roomId);
      return id ? { ok: true, value: { roomId, areaId: id, areaName: `Area ${id}` } } : HTTP_404;
    },
    ...(options.noFacts
      ? {}
      : {
          getAreaLinks: async () => ({
            ok: true as const,
            value: [
              { areaId: 'kb', mapAreaId: 'b' },
              { areaId: 'dd', mapAreaId: 'd' },
            ],
          }),
          getAreaMeta: async (): Promise<ApiResult<{ total: number; areas: AgentArea[] }>> =>
            state.factsFail
              ? { ok: false, error: { kind: 'http', status: 500, message: 'boom' } }
              : { ok: true, value: { total: 2, areas: agentAreas } },
        }),
    ...(options.routeAreas
      ? {
          getRouteAreas: async (query: RouteAreasQuery) => {
            state.asked.push(query);
            return options.routeAreas!(query);
          },
        }
      : {}),
    ...(options.approaches
      ? {
          getApproaches: async (query: ApproachesQuery) => {
            state.askedApproaches.push(query);
            return options.approaches!(query);
          },
        }
      : {}),
  } as unknown as WorldMapApi;
  return { api, state, areas };
}

function fakePosition(initial: Location | null = null) {
  const listeners = new Set<(location: Location, scope: undefined, observed?: ObservedRoom) => void>();
  let location = initial;
  return {
    get: () => (location ? ({ phase: 'done', title: 't', location } as const) : ({ phase: 'idle' } as const)),
    onPlaced: (listener: (location: Location, scope: undefined, observed?: ObservedRoom) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    arrive(next: Location, observed?: ObservedRoom) {
      location = next;
      listeners.forEach((l) => l(next, undefined, observed));
    },
    listeners: () => listeners.size,
  };
}

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

function at(areas: Record<string, LoadedArea>, areaId: string, roomIds: string[], sure = true): Location {
  return {
    status: 'located',
    area: areas[areaId],
    roomIds,
    rooms: roomIds.map((id) => ({ id, confidence: sure ? 1 : 0.5 })),
    z: 0,
    exact: true,
    sure,
  };
}

const goal = (roomIds: string[], extra: Partial<Destination> = {}): Destination => ({
  roomIds,
  label: 'Goal',
  source: 'map',
  ...extra,
});

interface Setup {
  api: ReturnType<typeof fakeApi>;
  position: ReturnType<typeof fakePosition>;
  destination: DestinationStore;
  settings: RouteSettingsStore;
  service: RouteService;
  searches: number;
  release: () => void;
  options: Parameters<typeof findRoute>[3][];
}

function setup(
  extra: {
    apiOptions?: FakeOptions;
    start?: (areas: Record<string, LoadedArea>) => Location | null;
    now?: () => number;
    active?: () => boolean;
    watchWorld?: (l: () => void) => () => void;
    search?: typeof findRoute;
    bind?: boolean;
    gates?: Parameters<typeof createRouteService>[0]['gates'];
    level?: () => number | null;
    skeleton?: Parameters<typeof createRouteService>[0]['skeleton'];
    metered?: () => boolean;
    learned?: Parameters<typeof createRouteService>[0]['learned'];
    findings?: Parameters<typeof createRouteService>[0]['findings'];
    portals?: Parameters<typeof createRouteService>[0]['portals'];
    layer?: Parameters<typeof createRouteService>[0]['layer'];
  } = {},
): Setup {
  const api = fakeApi(extra.apiOptions);
  const position = fakePosition(extra.start ? extra.start(api.areas) : at(api.areas, 'a', ['a1']));
  const destination = createDestinationStore();
  const settings = createRouteSettingsStore('dsl', memory());
  const s: Setup = {
    api,
    position,
    destination,
    settings,
    service: undefined as unknown as RouteService,
    searches: 0,
    release: () => undefined,
    options: [],
  };
  const inner = extra.search ?? findRoute;
  s.service = createRouteService({
    world: 'dsl',
    position,
    destination,
    settings,
    api: () => api.api,
    now: extra.now,
    active: extra.active,
    watchWorld: extra.watchWorld,
    gates: extra.gates,
    level: extra.level,
    skeleton: extra.skeleton,
    metered: extra.metered,
    learned: extra.learned,
    findings: extra.findings,
    portals: extra.portals,
    layer: extra.layer,
    search: (graph, starts, goals, options, signal) => {
      s.searches += 1;
      s.options.push(options);
      return inner(graph, starts, goals, options, signal);
    },
  });
  if (extra.bind !== false) s.release = s.service.bind();
  return s;
}

async function settle(s: Setup): Promise<RouteState> {
  await s.service.whenSettled();
  return s.service.get();
}

describe('the continents a route crosses', () => {
  it('lists them in order, each once in a row, so a caller can tell a route over the sea from a walk', async () => {
    const s = setup({ apiOptions: { continents: { b: 'c2', c: 'c2' } } });
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.areaIds).toEqual(['a', 'b', 'c']);
    expect(state.phase === 'route' && state.route.continentNames).toEqual(['Mainland', 'Far Land']);
  });
});

describe('a route from where the player is', () => {
  it('gives the steps, the rooms and the areas crossed, from a room the locator is sure of', async () => {
    const s = setup();
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state.phase).toBe('route');
    if (state.phase !== 'route') return;
    expect(state.route.rooms).toEqual(['a1', 'a2', 'b1', 'b2', 'c1']);
    expect(state.route.steps.map((st) => st.command)).toEqual(['e', 'e', 'e', 'e']);
    expect(state.route.areaIds).toEqual(['a', 'b', 'c']);
    // the rooms the search loaded have titles; the goal is never expanded, so its area is the only thing known of it
    expect(state.route.titles).toEqual({ a1: 'a1', a2: 'a2', b1: 'b1', b2: 'b2' });
    expect(state.route.areaNames).toEqual({ a: 'Area a', b: 'Area b', c: 'Area c' });
    expect(state.route.continentNames).toEqual(['Mainland']);
    expect(state.route.start).toBe('a1');
    expect(state.route.goal).toBe('c1');
    expect(state.at).toBe(0);
    expect(state.ignored).toEqual([]);
  });

  it('marks a route from a guess tentative, from the likeliest room, and counts the rooms the player may be in', async () => {
    const s = setup({ start: (areas) => at(areas, 'a', ['a2', 'a1'], false) });
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state).toMatchObject({ phase: 'tentative', candidates: 2 });
    expect(state.phase === 'tentative' && state.route.start).toBe('a2');
  });

  it('routes to an area through any of its rooms and uses the area the player chose', async () => {
    const s = setup();
    s.destination.set(goal(['b1', 'b2'], { areaId: 'b', source: 'area' }));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.goal).toBe('b1');
    // asked for the area, not for the rooms of it one by one
    expect(s.api.state.getArea).not.toContain('z');
  });

  it('reads where the player already is when the destination is set after they arrived', async () => {
    const s = setup({ bind: true });
    expect(s.position.listeners()).toBe(1);
    s.destination.set(goal(['b2']));
    expect((await settle(s)).phase).toBe('route');
  });

  it('shows searching only when no route is on screen yet, and keeps the old route while it searches again', async () => {
    const s = setup();
    const phases: string[] = [];
    s.service.subscribe(() => phases.push(s.service.get().phase));
    s.destination.set(goal(['b2']));
    await settle(s);
    phases.length = 0;
    s.position.arrive(at(s.api.areas, 'a', ['a2'])); // on the route: no search
    expect(phases).toEqual(['route']);
    s.position.arrive(at(s.api.areas, 'b', ['b1'])); // on it too
    phases.length = 0;
    s.destination.set(goal(['c1']));
    await settle(s);
    expect(phases).not.toContain('searching');
  });
});

describe('an exit by a typed command', () => {
  const typed = (to: string | null, extra: Partial<TypedLink> = {}): TypedLink => ({
    id: 'typed-1',
    from: 'a2',
    command: 'enter tempest',
    to,
    state: to === null ? 'unknown-target' : 'confirmed',
    confidence: 0.9,
    offPage: true,
    traversals: 5,
    ...extra,
  });
  /** the world of the other tests, with a typed exit from a2 (z stands alone: no compass exit and no area link reach it) */
  const withTyped = (link: TypedLink): Record<string, LoadedArea> => {
    const areas = world();
    areas.a.map.typedLinks = [link];
    return areas;
  };

  it('carries the player over it into an area that no compass exit reaches, and the step sends the typed words (MAPID-13)', async () => {
    const s = setup({ apiOptions: { areas: withTyped(typed('z1')) } });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(state.phase).toBe('route');
    if (state.phase !== 'route') return;
    expect(state.route.rooms).toEqual(['a1', 'a2', 'z1']);
    expect(state.route.steps.map((st) => st.command)).toEqual(['e', 'enter tempest']);
    expect(state.route.steps[1]).toMatchObject({ dir: null, shortcut: null });
    expect(state.route.areaIds).toEqual(['a', 'z']);
  });

  it('hands the evidence of a candidate typed link to its step, and none for a confirmed one or a compass step (E8)', async () => {
    const thin = setup({ apiOptions: { areas: withTyped(typed('z1', { state: 'candidate', traversals: 3 })) } });
    thin.destination.set(goal(['z1']));
    const state = await settle(thin);
    if (state.phase !== 'route') throw new Error(`expected a route, got ${state.phase}`);
    expect(state.route.steps.map((st) => st.typedState)).toEqual([undefined, 'candidate']);
    const sure = setup({ apiOptions: { areas: withTyped(typed('z1')) } });
    sure.destination.set(goal(['z1']));
    const sureState = await settle(sure);
    if (sureState.phase !== 'route') throw new Error(`expected a route, got ${sureState.phase}`);
    expect(sureState.route.steps.map((st) => st.typedState)).toEqual([undefined, 'confirmed']);
  });

  it('does not use one whose target is unknown or in conflict (MAPID-06), and names nothing to allow', async () => {
    for (const link of [typed(null), typed('z1', { state: 'conflict' })]) {
      const s = setup({ apiOptions: { areas: withTyped(link) } });
      s.destination.set(goal(['z1']));
      expect(await settle(s)).toMatchObject({ phase: 'no-route', blockedBy: null, nothingHelps: true });
    }
  });

  it('reaches the first room of an avoided maze by it, but not a room deeper in (E16: the avoid rule still judges the way)', async () => {
    const first = setup({ apiOptions: { areas: withTyped(typed('m1')) } });
    first.destination.set(goal(['m1']));
    expect((await settle(first)).phase).toBe('route');

    const deeper = setup({ apiOptions: { areas: withTyped(typed('m1')) } });
    deeper.destination.set(goal(['m2']));
    expect(await settle(deeper)).toMatchObject({ phase: 'no-route', blockedBy: 'mazes' });

    deeper.settings.set({ avoidMazes: false });
    const allowed = await settle(deeper);
    expect(allowed.phase === 'route' && allowed.route.rooms).toEqual(['a1', 'a2', 'm1', 'm2']);
  });
});

describe('when there is no position or no way', () => {
  it.each([
    ['no position yet', null, 'no-position'],
    ['offline', { status: 'unavailable', reason: 'offline', message: 'No connection.' } as Location, 'offline'],
    [
      'the map not published',
      { status: 'unavailable', reason: 'not-published', message: 'No map.' } as Location,
      'not-published',
    ],
    ['a room that is not mapped', { status: 'unmapped' } as Location, 'unmapped'],
    ['several areas to choose from', { status: 'ambiguous', areas: [] } as Location, 'ambiguous-area'],
  ])('names the state for %s, and keeps the destination', async (_what, location, reason) => {
    const s = setup({ start: () => location });
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state).toMatchObject({ phase: 'unavailable', reason });
    expect(state.phase === 'unavailable' && state.message.length).toBeGreaterThan(0);
    expect(s.destination.get()).not.toBeNull();
    expect(s.searches).toBe(0);
  });

  it('says You are here and lets the destination go when the player stands on it', async () => {
    const s = setup();
    s.destination.set(goal(['a1', 'a2']));
    expect(await settle(s)).toMatchObject({ phase: 'arrived', sure: true });
    expect(s.destination.get()).toBeNull();
    expect(s.searches).toBe(0);
  });

  it('says You are here but keeps the destination when the player may be on it', async () => {
    const s = setup({ start: (areas) => at(areas, 'a', ['a2', 'a1'], false) });
    s.destination.set(goal(['a1']));
    expect(await settle(s)).toMatchObject({ phase: 'arrived', sure: false });
    expect(s.destination.get()).not.toBeNull();
  });

  it('names the avoid option that blocks the only way: water, a maze, a kingdom and a locked door', async () => {
    const water = setup();
    water.settings.set({ avoidWater: true });
    water.destination.set(goal(['d2']));
    // d1 swims, d2 is the goal: the way through d1 is blocked by water
    expect(await settle(water)).toMatchObject({
      phase: 'no-route',
      blockedBy: 'water',
      blockedByMany: [],
      nothingHelps: false,
    });

    const maze = setup();
    maze.destination.set(goal(['m2'])); // mazes are avoided by default; the goal is inside, the way crosses m1
    expect(await settle(maze)).toMatchObject({ phase: 'no-route', blockedBy: 'mazes' });

    const kingdom = setup();
    kingdom.settings.set({ avoidKingdoms: ['b'] });
    kingdom.destination.set(goal(['c1']));
    expect(await settle(kingdom)).toMatchObject({ phase: 'no-route', blockedBy: 'kingdoms' });

    const locked = setup();
    locked.destination.set(goal(['k1']));
    expect(await settle(locked)).toMatchObject({ phase: 'no-route', blockedBy: 'locked' });
  });

  it('names the dangerous areas, the oceans and the air as the cause when they are the ones on', async () => {
    const dangerous = setup();
    dangerous.settings.set({ avoidDangerous: true });
    dangerous.destination.set(goal(['d2'])); // d is dangerous, but a goal's own area is never avoided
    expect((await settle(dangerous)).phase).toBe('route');

    const air = setup({
      apiOptions: {
        areas: { ...world(), d: areaPage('d', [{ id: 'd1', sector: 'air' }, { id: 'd2' }], [lnk('d1', 'S', 'd2')]) },
      },
    });
    air.settings.set({ avoidAir: true });
    air.destination.set(goal(['d2']));
    expect(await settle(air)).toMatchObject({ phase: 'no-route', blockedBy: 'air' });

    const ocean = setup({
      apiOptions: {
        areas: { ...world(), d: areaPage('d', [{ id: 'd1', sector: 'ocean' }, { id: 'd2' }], [lnk('d1', 'S', 'd2')]) },
      },
    });
    ocean.settings.set({ avoidOceans: true });
    ocean.destination.set(goal(['d2']));
    expect(await settle(ocean)).toMatchObject({ phase: 'no-route', blockedBy: 'oceans' });
  });

  it('sends the dangerous areas to the search and still finds a way that keeps out of them', async () => {
    const s = setup();
    s.settings.set({ avoidDangerous: true });
    s.destination.set(goal(['c1']));
    expect((await settle(s)).phase).toBe('route');
    expect(s.options[0]?.avoidAreas).toEqual(['d']);
  });

  it('says no route and no option when lifting every option on still gives none', async () => {
    const s = setup();
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: [],
      nothingHelps: true,
    });
  });

  it('names two options that together block the only way, and not the ones the way does not need', async () => {
    const s = setup({ apiOptions: { areas: twoBarriers() } });
    s.settings.set({ avoidWater: true, avoidOceans: true });
    s.destination.set(goal(['d3']));
    // d1 swims and d2 is the ocean: lifting either alone leaves the other in the way; mazes and locked doors are on but not needed
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: ['water', 'oceans'],
      via: ['Area a', 'Area d'],
      nothingHelps: false,
    });
  });

  it('names the one option that is enough when the other barrier is not avoided', async () => {
    const s = setup({ apiOptions: { areas: twoBarriers() } });
    s.settings.set({ avoidWater: true });
    s.destination.set(goal(['d3']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: 'water',
      blockedByMany: [],
      nothingHelps: false,
    });
  });

  it('says no option helps when two are on and the way stays shut with both lifted', async () => {
    const s = setup();
    s.settings.set({ avoidWater: true, avoidOceans: true });
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: [],
      nothingHelps: true,
      via: [],
    });
  });

  it('says no option helps, without trying a combination, when one option or none is on', async () => {
    const one = setup();
    one.settings.set({ avoidMazes: false }); // locked doors are still avoided: the one option on
    one.destination.set(goal(['z1']));
    expect(await settle(one)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: [],
      nothingHelps: true,
    });
    const searchesWithOne = one.searches;

    const none = setup();
    none.settings.set({ avoidMazes: false, allowLocked: true });
    none.destination.set(goal(['z1']));
    expect(await settle(none)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: [],
      nothingHelps: true,
    });
    // the search, then one lift per option on: no option on means no second search
    expect(none.searches).toBe(1);
    expect(searchesWithOne).toBe(2);
  });

  it('counts what the search skipped, so the panel can say why', async () => {
    const s = setup();
    s.destination.set(goal(['m2']));
    const state = await settle(s);
    expect(state.phase === 'no-route' && state.skips.subzone).toBeGreaterThan(0);
  });
});

describe('moving', () => {
  it('moves the marker along the route without searching again, and finishes at the goal', async () => {
    const s = setup();
    s.destination.set(goal(['b1']));
    await settle(s);
    expect(s.searches).toBe(1);
    s.position.arrive(at(s.api.areas, 'a', ['a2']));
    expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
    expect(s.searches).toBe(1);
    s.position.arrive(at(s.api.areas, 'b', ['b1']));
    expect(s.service.get()).toMatchObject({ phase: 'arrived', sure: true });
    expect(s.destination.get()).toBeNull();
    expect(s.searches).toBe(1);
  });

  it('searches again, once, from the new room when an arrival is off the route', async () => {
    const s = setup();
    s.destination.set(goal(['c1']));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['k1']));
    const state = await settle(s);
    expect(s.searches).toBe(2); // one arrival, one search (EVENTBUS-02)
    expect(state.phase === 'route' && state.route.start).toBe('k1');
  });

  it('searches again when the player is no longer sure where they are', async () => {
    const s = setup();
    s.destination.set(goal(['c1']));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['a2', 'a1'], false));
    expect((await settle(s)).phase).toBe('tentative');
    expect(s.searches).toBe(2);
  });

  describe('in rooms that look alike (the position is not sure, the route is)', () => {
    const moved = (move: Direction | null): ObservedRoom => ({ title: 't', exits: [], move });

    it('follows the route when the room that came fits the view and the move was the next step, and finishes at the goal', async () => {
      const s = setup();
      s.destination.set(goal(['c1']));
      await settle(s); // a1 E a2 E b1 E b2 E c1
      s.position.arrive(at(s.api.areas, 'a', ['a2', 'k1'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
      s.position.arrive(at(s.api.areas, 'b', ['b1', 'b2'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 2 });
      s.position.arrive(at(s.api.areas, 'b', ['b2', 'b1'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 3 });
      s.position.arrive(at(s.api.areas, 'c', ['c1'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'arrived', sure: true });
      expect(s.searches).toBe(1); // never searched again
    });

    it('says which room the route led to when it arrives there, and starts the next search from that room', async () => {
      const s = setup();
      s.destination.set(goal(['b1']));
      await settle(s); // a1 E a2 E b1
      s.position.arrive(at(s.api.areas, 'a', ['a2', 'k1'], false), moved('E'));
      s.position.arrive(at(s.api.areas, 'b', ['b1', 'b2'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'arrived', sure: true, room: 'b1' });
      // the player is still not sure of the room: the way on starts at the room the route led to, so it is a route and not a guess
      s.destination.set(goal(['c1'], { label: 'Next room' }));
      const next = await settle(s);
      expect(next.phase).toBe('route');
      expect(s.searches).toBe(2);
    });

    it('forgets the room the route led to when the position becomes sure, or the view stops fitting it', async () => {
      const s = setup();
      s.destination.set(goal(['b1']));
      await settle(s);
      s.position.arrive(at(s.api.areas, 'a', ['a2', 'k1'], false), moved('E'));
      s.position.arrive(at(s.api.areas, 'b', ['b1', 'b2'], false), moved('E')); // arrived, b1 reckoned
      s.position.arrive(at(s.api.areas, 'a', ['a1', 'k1'], false), moved('W')); // a view that does not hold b1: forgotten
      s.destination.set(goal(['c1'], { label: 'Next room' }));
      expect((await settle(s)).phase).toBe('tentative'); // searched from the view's own first room, unsure
    });

    it.each<[string, Direction | null, string[]]>([
      ['no move came with the view', null, ['a2', 'k1']],
      ['the move was not the step', 'W', ['a2', 'k1']],
      ['the room that fits the view is not the next room of the route', 'E', ['k1', 'a1']],
    ])('searches again when %s', async (_why, move, rooms) => {
      const s = setup();
      s.destination.set(goal(['c1']));
      await settle(s);
      s.position.arrive(at(s.api.areas, 'a', rooms, false), moved(move));
      expect((await settle(s)).phase).toBe('tentative');
      expect(s.searches).toBe(2);
    });

    it('waits when a step was sent and the game printed the room the route stands in again, and follows the move when it comes', async () => {
      const s = setup();
      s.destination.set(goal(['c1']));
      await settle(s); // a1 E a2 E b1 E b2 E c1
      // the step E was sent from a1, and the same view came back: the move is queued behind another command, not made
      s.position.arrive(at(s.api.areas, 'a', ['a1', 'k1'], false), { ...moved('E'), changed: false });
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 0 });
      expect(s.searches).toBe(1);
      // the move comes late and is sure: the route goes on from it
      s.position.arrive(at(s.api.areas, 'a', ['a2']), { ...moved('E'), changed: true });
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
      expect(s.searches).toBe(1);
    });

    it.each<[string, boolean, string[]]>([
      ['the view changed', true, ['a1', 'k1']],
      ['the view does not hold the room the route stands in', false, ['k1', 'k2']],
    ])('searches again for an unsure view when %s', async (_why, changed, rooms) => {
      const s = setup();
      s.destination.set(goal(['c1']));
      await settle(s);
      s.position.arrive(at(s.api.areas, 'a', rooms, false), { ...moved('E'), changed });
      expect((await settle(s)).phase).toBe('tentative');
      expect(s.searches).toBe(2);
    });

    it('searches again for a typed or a shortcut step, which carries no direction to compare', async () => {
      const s = setup();
      s.destination.set(goal(['c1']));
      await settle(s);
      const state = s.service.get();
      if (state.phase !== 'route') throw new Error('no route');
      state.route.steps[0] = { ...state.route.steps[0], dir: null, command: 'enter ice' };
      s.position.arrive(at(s.api.areas, 'a', ['a2', 'k1'], false), moved('E'));
      expect((await settle(s)).phase).toBe('tentative');
      expect(s.searches).toBe(2);
    });

    it('follows at most 24 unsure arrivals in a row, then searches again', async () => {
      const chain = Array.from({ length: 30 }, (_v, i) => ({ id: `r${i}` }));
      const links = chain.slice(0, -1).map((room, i) => lnk(room.id, 'E', `r${i + 1}`));
      const s = setup({
        apiOptions: { areaIds: ['a'], areaLinks: [], areas: { a: areaPage('a', chain, links) } },
        start: (areas) => at(areas, 'a', ['r0']),
      });
      s.destination.set(goal(['r29']));
      await settle(s);
      for (let i = 1; i <= 24; i += 1) s.position.arrive(at(s.api.areas, 'a', [`r${i}`, 'r0'], false), moved('E'));
      expect(s.service.get()).toMatchObject({ phase: 'route', at: 24 });
      expect(s.searches).toBe(1);
      s.position.arrive(at(s.api.areas, 'a', ['r25', 'r0'], false), moved('E'));
      await settle(s);
      expect(s.searches).toBe(2); // the 25th is searched, not followed
    });
  });

  it('ignores an arrival when there is no destination, and when its world is not the one shown', async () => {
    const quiet = setup();
    quiet.position.arrive(at(quiet.api.areas, 'a', ['a2']));
    expect(quiet.service.get()).toEqual({ phase: 'idle' });

    let shown = true;
    const other = setup({ active: () => shown });
    other.destination.set(goal(['c1']));
    await settle(other);
    shown = false;
    other.position.arrive(at(other.api.areas, 'a', ['k1']));
    await settle(other);
    expect(other.searches).toBe(1);
    expect(other.service.get().phase).toBe('route'); // the state is kept
  });

  it('computes when its world becomes the one shown, from the position it is told then', async () => {
    let shown = false;
    let fire: () => void = () => undefined;
    const s = setup({
      active: () => shown,
      watchWorld: (l) => {
        fire = l;
        return () => undefined;
      },
    });
    s.destination.set(goal(['c1']));
    await settle(s);
    expect(s.searches).toBe(0);
    shown = true;
    fire();
    expect((await settle(s)).phase).toBe('route');
  });

  it('shows nothing when the player takes the destination away', async () => {
    const s = setup();
    s.destination.set(goal(['c1']));
    await settle(s);
    s.destination.clear();
    expect(s.service.get()).toEqual({ phase: 'idle' });
  });

  it('searches again when the options change, and not when there is no destination', async () => {
    const s = setup();
    s.settings.set({ avoidWater: true });
    expect(s.searches).toBe(0);
    s.destination.set(goal(['c1']));
    await settle(s);
    s.settings.set({ avoidMazes: false });
    await settle(s);
    expect(s.searches).toBe(2);
    expect(s.options[1]?.avoidSubzoneKinds).toEqual([]);
  });
});

/** Lets the older search reach the place where it waits, then replaces it and opens the gate: only the newer answer may show. */
async function replaceWhileWaiting(
  s: Setup,
  waiting: () => boolean,
  open: () => void,
  oldGoal = 'c1',
): Promise<RouteState> {
  s.destination.set(goal([oldGoal], { label: 'Old' }));
  const older = s.service.whenSettled();
  for (let i = 0; i < 200 && !waiting(); i += 1) await new Promise((r) => setTimeout(r, 0));
  expect(waiting()).toBe(true);
  s.destination.set(goal(['b2'], { label: 'New' }));
  open();
  await older;
  return settle(s);
}

function gate() {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

describe('searches that are replaced half way', () => {
  const showsNew = (state: RouteState) => expect(state.phase === 'route' && state.destination.label).toBe('New');

  it('drops the answer of an older search replaced while it read the index', async () => {
    const s = setup();
    const g = gate();
    s.api.state.indexGate = g.promise;
    showsNew(await replaceWhileWaiting(s, () => s.api.state.getIndex > 0, g.open));
  });

  it('drops the answer of an older search replaced while it asked which area the destination is in', async () => {
    const s = setup();
    const g = gate();
    s.api.state.roomGate = { room: 'c1', nth: 1, promise: g.promise };
    showsNew(await replaceWhileWaiting(s, () => (s.api.state.roomCalls.c1 ?? 0) >= 1, g.open));
  });

  it('drops the answer of an older search replaced while it read the areas', async () => {
    const s = setup();
    const g = gate();
    s.api.state.gate = g.promise;
    showsNew(await replaceWhileWaiting(s, () => s.api.state.getArea.length > 0, g.open));
  });

  it('drops the answer of an older search replaced while it looked up the goal’s area for the route', async () => {
    const s = setup();
    const g = gate();
    s.api.state.roomGate = { room: 'c1', nth: 2, promise: g.promise };
    showsNew(await replaceWhileWaiting(s, () => (s.api.state.roomCalls.c1 ?? 0) >= 2, g.open));
  });

  it('drops the answer of an older search replaced while it tried a lifted option', async () => {
    const g = gate();
    let calls = 0;
    const s = setup({
      search: async (graph, starts, goals, options, signal) => {
        calls += 1;
        if (calls === 2) await g.promise;
        return findRoute(graph, starts, goals, options, signal);
      },
    });
    showsNew(await replaceWhileWaiting(s, () => calls >= 2, g.open, 'm2'));
  });
});

describe('searches that overlap', () => {
  it('lets the newest destination win and ignores the late answer of the older search', async () => {
    const s = setup();
    let open: () => void = () => undefined;
    s.api.state.gate = new Promise<void>((resolve) => (open = resolve));
    s.destination.set(goal(['c1'], { label: 'Old' }));
    const first = s.service.whenSettled();
    s.destination.set(goal(['b2'], { label: 'New' }));
    open();
    await first;
    const state = await settle(s);
    expect(state.phase).toBe('route');
    expect(state.phase === 'route' && state.destination.label).toBe('New');
    expect(state.phase === 'route' && state.route.goal).toBe('b2');
  });

  it('drops its work when the last user lets go, and ignores what answers after', async () => {
    const s = setup();
    let open: () => void = () => undefined;
    s.api.state.gate = new Promise<void>((resolve) => (open = resolve));
    s.destination.set(goal(['c1']));
    const running = s.service.whenSettled();
    s.release();
    expect(s.position.listeners()).toBe(0);
    open();
    await running;
    expect(s.service.get().phase).toBe('searching'); // nothing was published after the release
  });

  it('computes a destination that was chosen before anything listened, once, when the first user binds', async () => {
    const s = setup({ bind: false });
    s.destination.set(goal(['c1']));
    expect(s.searches).toBe(0);
    const first = s.service.bind();
    const second = s.service.bind();
    expect((await settle(s)).phase).toBe('route');
    expect(s.searches).toBe(1);
    first();
    second();
  });

  it('keeps listening until the last of several users lets go, and a release twice does no harm', () => {
    const s = setup();
    const second = s.service.bind();
    s.release();
    s.release();
    expect(s.position.listeners()).toBe(1);
    second();
    expect(s.position.listeners()).toBe(0);
    const again = s.service.bind();
    expect(s.position.listeners()).toBe(1);
    again();
  });

  it('starts a route from where the player is now, not from the last room it heard of before it was let go', async () => {
    // a quest walk (or the map window) held the service while the player stood in a1; then everyone let go and the player walked on
    const s = setup();
    s.position.arrive(at(s.api.areas, 'a', ['a1']));
    s.release();
    s.position.arrive(at(s.api.areas, 'b', ['b1']));
    s.destination.set(goal(['c1']));
    expect(s.searches).toBe(0); // nobody is listening, so nothing is computed yet
    s.release = s.service.bind();
    const state = await settle(s);
    expect(state.phase).toBe('route');
    if (state.phase !== 'route') return;
    expect(state.route.start).toBe('b1');
    expect(state.route.rooms).toEqual(['b1', 'b2', 'c1']);
  });

  it('knows the player is already at the goal when they walked there while nobody listened', async () => {
    const s = setup();
    s.position.arrive(at(s.api.areas, 'a', ['a2']));
    s.release();
    s.position.arrive(at(s.api.areas, 'c', ['c1']));
    s.destination.set(goal(['c1']));
    const again = s.service.bind();
    expect((await settle(s)).phase).toBe('arrived');
    again();
  });
});

describe('what the site says, and when it does not', () => {
  it('drops a kingdom the map no longer has, and sends the ones it has to the search with the dangerous areas', async () => {
    const s = setup();
    s.settings.set({ avoidKingdoms: ['ghost', 'b'], avoidDangerous: true });
    s.destination.set(goal(['c1']));
    await settle(s);
    expect(s.options[0]?.avoidAreas).toEqual(['d', 'b']);
  });

  it('says which options it could not apply when the site gives no area facts, and still finds the route', async () => {
    const s = setup({ apiOptions: { noFacts: true } });
    s.settings.set({ avoidKingdoms: ['b'], avoidDangerous: true });
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state).toMatchObject({ phase: 'route', ignored: ['dangerous', 'kingdoms'] });
    expect(s.options[0]?.avoidAreas).toEqual([]);
  });

  it('reads the index and the facts again only after they are old, and notices a map that is gone then', async () => {
    let t = 0;
    const s = setup({ now: () => t });
    s.destination.set(goal(['c1']));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['k1']));
    await settle(s);
    expect(s.api.state.getIndex).toBe(1);
    expect(s.api.state.checkFresh).toBe(1);
    t = FACTS_MAX_AGE_MS + 1;
    s.api.state.version = 'v2';
    s.api.state.roomsGone = true; // the site was redeployed and the destination's room is not on the new map
    s.position.arrive(at(s.api.areas, 'm', ['m1'])); // off the route: the facts are read again
    const state = await settle(s);
    expect(s.api.state.getIndex).toBe(2);
    expect(state).toEqual({ phase: 'idle', notice: expect.stringContaining('no longer on the map') });
    expect(s.destination.get()).toBeNull();
  });

  it('clears a destination that is an area the map no longer has', async () => {
    const s = setup();
    s.destination.set(goal(['q1'], { areaId: 'gone', source: 'area' }));
    expect(await settle(s)).toMatchObject({ phase: 'idle', notice: expect.any(String) });
    expect(s.destination.get()).toBeNull();
  });

  it('says error, with the cause, when the site cannot say which area a room is in', async () => {
    const s = setup();
    s.api.state.roomAreaOffline = true;
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'error', error: { kind: 'offline' } });
  });

  it('says error, with the cause, when the site’s area facts cannot be read', async () => {
    const s = setup();
    s.api.state.factsFail = true;
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'error', error: { kind: 'http', status: 500 } });
  });

  it('still gives the route, without the goal’s area in its list, when the goal’s area cannot be read afterwards', async () => {
    const s = setup();
    s.api.state.failRoomArea = 'c1';
    s.destination.set(goal(['c1']));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.areaIds).toEqual(['a', 'b']);
  });

  it('says error, with the cause, when the index cannot be read', async () => {
    const s = setup();
    s.api.state.indexFails = true;
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'error', error: { kind: 'offline' } });
    expect(s.destination.get()).not.toBeNull();
  });

  it('says error, with the cause, when an area on the way cannot be read', async () => {
    const s = setup();
    s.api.state.failArea = 'b';
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'error', error: { kind: 'http', status: 500 } });
  });
});

describe('what the search itself answers', () => {
  const answer =
    (result: Awaited<ReturnType<typeof findRoute>>): typeof findRoute =>
    async () =>
      result;
  const skips = { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };

  it('says limit with the rooms it looked at', async () => {
    const s = setup({ search: answer({ ok: false, reason: 'limit', expanded: 60000, skips }) });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'limit', expanded: 60000 });
  });

  it('says the room is not on the published map when the search cannot start there', async () => {
    const s = setup({ search: answer({ ok: false, reason: 'start-unmapped', expanded: 0, skips }) });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'unavailable', reason: 'start-unmapped' });
  });

  it('says error when the search fails, and publishes nothing for an answer that was aborted', async () => {
    const failing = setup({ search: answer({ ok: false, reason: 'error', expanded: 1, skips }) });
    failing.destination.set(goal(['c1']));
    expect(await settle(failing)).toMatchObject({ phase: 'error' });

    const aborted = setup({ search: answer({ ok: false, reason: 'aborted', expanded: 0, skips }) });
    aborted.destination.set(goal(['c1']));
    expect((await settle(aborted)).phase).toBe('searching');
  });

  it('says error, not an unhandled failure, when the search throws', async () => {
    const s = setup({
      search: async () => {
        throw new Error('boom');
      },
    });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toEqual({ phase: 'error', destination: goal(['c1']), error: null });
  });
});

describe('when the site names the areas of a route', () => {
  const through = (areas: string[]): ApiResult<RouteAreas> => ({ ok: true, value: { found: true, areas } });
  const noWay: ApiResult<RouteAreas> = { ok: true, value: { found: false, areas: [] } };

  it('loads only those areas, and asks with the options in force', async () => {
    const s = setup({ apiOptions: { routeAreas: () => through(['a', 'b', 'c']) } });
    s.settings.set({ avoidWater: true });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'route', at: 0 });
    expect(s.api.state.asked).toEqual([
      {
        from: 'a1',
        to: { rooms: ['c1'] },
        sectors: ['swim', 'noswim', 'underwater'],
        kinds: ['maze'],
        avoidAreas: [],
        locked: false,
      },
    ]);
    expect(s.api.state.getArea.filter((id) => id === 'd' || id === 'm')).toEqual([]);
    expect(s.searches).toBe(1);
  });

  it('tells the site the exits the game refused, newest first, so it names the areas of the way round', async () => {
    const s = setup({ apiOptions: { routeAreas: () => through(['a', 'b', 'c']) } });
    s.destination.set(goal(['c1']));
    await settle(s);
    expect(s.api.state.asked[0]).not.toHaveProperty('blocked');
    s.service.blockExit('a1', 'e');
    s.service.blockExit('b2', 'N');
    await settle(s);
    expect(s.api.state.asked[s.api.state.asked.length - 1]).toMatchObject({ blocked: ['b2:N', 'a1:E'] });
  });

  it('sends no more refused exits than the site takes', async () => {
    const s = setup({ apiOptions: { routeAreas: () => through(['a', 'b', 'c']) } });
    s.destination.set(goal(['c1']));
    await settle(s);
    for (let n = 0; n < 70; n += 1) s.service.blockExit(`x${n}`, 'n');
    await settle(s);
    const sent = s.api.state.asked[s.api.state.asked.length - 1].blocked ?? [];
    expect(sent).toHaveLength(64);
    expect(sent[0]).toBe('x69:N');
  });

  it('searches as before when the areas named do not hold the way', async () => {
    const s = setup({ apiOptions: { routeAreas: () => through(['a']) } });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'route' });
    expect(s.searches).toBe(2);
  });

  it('searches as before when the site cannot say', async () => {
    const s = setup({ apiOptions: { routeAreas: () => HTTP_404 } });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'route' });
    expect(s.searches).toBe(1);
  });

  it('says there is no way without loading any area, naming the option that would open one', async () => {
    const s = setup({
      apiOptions: { routeAreas: (query) => (query.kinds.length === 0 ? through(['a', 'm']) : noWay) },
    });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route', blockedBy: 'mazes' });
    expect(s.api.state.getArea).toEqual([]);
    expect(s.searches).toBe(0);
  });

  it('names no option when none would, including one the site cannot answer for', async () => {
    const s = setup({ apiOptions: { routeAreas: (query) => (query.kinds.length === 0 ? HTTP_404 : noWay) } });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: [],
      nothingHelps: true,
    });
    // as set, then with mazes lifted, then with locked doors allowed, then with both lifted (the two options on)
    expect(s.api.state.asked.map((q) => [q.kinds.length, q.locked])).toEqual([
      [1, false],
      [0, false],
      [1, true],
      [0, true],
    ]);
  });

  it('names two options that only together open a way, asking the site and loading no area', async () => {
    const s = setup({
      apiOptions: {
        areas: twoBarriers(),
        routeAreas: (query) => (query.sectors.length === 0 ? through(['a', 'd']) : noWay),
      },
    });
    s.settings.set({ avoidWater: true, avoidOceans: true });
    s.destination.set(goal(['d3']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: null,
      blockedByMany: ['water', 'oceans'],
      via: ['Area a', 'Area d'],
      nothingHelps: false,
    });
    expect(s.api.state.getArea).toEqual([]);
    expect(s.searches).toBe(0);
  });

  it('asks for a destination of very many rooms as its area, or as its first rooms when it has none', async () => {
    const rooms = ['c1', ...Array.from({ length: 200 }, (_, i) => `x${i}`)];
    const whole = setup({ apiOptions: { routeAreas: () => noWay } });
    whole.destination.set({ roomIds: rooms, areaId: 'c', label: 'Area c', source: 'area' });
    await settle(whole);
    expect(whole.api.state.asked[0].to).toEqual({ area: 'c' });

    const loose = setup({ apiOptions: { routeAreas: () => noWay } });
    loose.destination.set(goal(rooms));
    await settle(loose);
    expect(loose.api.state.asked[0].to).toEqual({ rooms: rooms.slice(0, 200) });
  });

  it('drops the answer of an older search replaced while the site was asked', async () => {
    const g = gate();
    let first = true;
    const s = setup({
      apiOptions: {
        routeAreas: async () => {
          const held = first;
          first = false;
          if (held) await g.promise;
          return through(['a', 'b', 'c']);
        },
      },
    });
    const state = await replaceWhileWaiting(s, () => s.api.state.asked.length > 0, g.open);
    expect(state.phase === 'route' && state.destination.label).toBe('New');
  });
});

describe('shortcuts the character has used', () => {
  const record = (landing: string, areaId: string, patch: Partial<GateRecord> = {}): GateRecord => ({
    spell: 'gate',
    command: `cast gate ${landing}`,
    gatepostName: landing,
    areaId,
    landingRoomIds: [landing],
    at: 100,
    ...patch,
  });
  const recorded = (...records: GateRecord[]) => {
    const listeners = new Set<() => void>();
    const store = {
      records,
      list: async () => store.records,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      changed: () => listeners.forEach((listener) => listener()),
      listeners,
    };
    return store;
  };
  const steps = (state: RouteState): string[] =>
    state.phase === 'route' ? state.route.steps.map((step) => step.command) : [state.phase];

  it('uses one as the first step to somewhere that cannot be walked to', async () => {
    const s = setup({ gates: recorded(record('z1', 'z')) });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(steps(state)).toEqual(['cast gate z1']);
    if (state.phase !== 'route') return;
    expect(state.route.steps[0]).toMatchObject({ dir: null, shortcut: { spell: 'gate', label: 'cast gate z1' } });
    expect(state.route.areaIds).toEqual(['a', 'z']);
  });

  it('walks when shortcuts are off, and routes again when they are turned on', async () => {
    const s = setup({ gates: recorded(record('z1', 'z')) });
    s.settings.set({ shortcuts: false });
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    s.settings.set({ shortcuts: true });
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
  });

  it('does not offer a gate the character is too low for', async () => {
    const s = setup({ gates: recorded(record('z1', 'z', { recommendedLevel: 30 })), level: () => 10 });
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
  });

  it('routes again when a gatepost is learned or forgotten, and stops listening when released', async () => {
    const store = recorded();
    const s = setup({ gates: store });
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    store.records = [record('z1', 'z')];
    store.changed();
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
    s.release();
    expect(store.listeners.size).toBe(0);
  });

  it('leaves a failed cast out for that destination until it works again', async () => {
    let time = 1000;
    const store = recorded(record('b2', 'b'));
    const s = setup({ gates: store, now: () => time });
    s.destination.set(goal(['c1']));
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
    // dearer than walking from here: make walking impossible past a2 by asking for the lone room
    s.destination.set(goal(['z1']));
    store.records = [record('z1', 'z')];
    store.changed();
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
    s.service.shortcutFailed('cast gate z1');
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    // it worked again, later than it failed
    time = 2000;
    store.records = [record('z1', 'z', { at: 1500 })];
    store.changed();
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
  });

  it('tries a failed cast again for another destination', async () => {
    const s = setup({ gates: recorded(record('z1', 'z')), now: () => 1000 });
    s.destination.set(goal(['z1']));
    await settle(s);
    s.service.shortcutFailed('cast gate z1');
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    s.destination.set(goal(['z1'], { label: 'Again' }));
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
  });

  it('notes a failure with nothing shown without searching, and ignores one with no destination', async () => {
    const s = setup({ gates: recorded(record('z1', 'z')), bind: false, now: () => 1000 });
    s.service.shortcutFailed('cast gate z1');
    s.destination.set(goal(['z1']));
    s.service.shortcutFailed('cast gate z1');
    expect(s.searches).toBe(0);
    s.release = s.service.bind();
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
  });

  it('searches again without an exit the game says the room lacks, and keeps leaving it out', async () => {
    const s = setup();
    s.destination.set(goal(['c1']));
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
    const before = s.searches;
    s.service.blockExit('a1', 'E');
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    expect(s.searches).toBeGreaterThan(before);
    // a later search (the destination chosen again) still leaves it out
    s.destination.set(goal(['c1'], { label: 'Again' }));
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
  });

  /** a1 east into t is one area hop; the way round, south through five areas and east into t, is six. */
  function wayRoundWorld() {
    const chain = (n: number): string => `p${n}`;
    const areas: Record<string, LoadedArea> = {
      a: areaPage('a', [{ id: 'a1' }], [lnk('a1', 'E', 't1', { offPage: true }), lnk('a1', 'S', 'p11', { offPage: true })]),
      t: areaPage('t', [{ id: 't1' }], []),
    };
    for (let n = 1; n <= 5; n += 1) {
      const next = n === 5 ? lnk('p51', 'E', 't1', { offPage: true }) : lnk(`p${n}1`, 'S', `p${n + 1}1`, { offPage: true });
      areas[chain(n)] = areaPage(chain(n), [{ id: `p${n}1` }], [next]);
    }
    const hop = (from: string, to: string, dir: AreaLink['dir']): AreaLink => ({ from, to, dir, count: 1 });
    const links = [hop('a', 't', 'E'), hop('a', 'p1', 'S'), hop('p1', 'p2', 'S'), hop('p2', 'p3', 'S'), hop('p3', 'p4', 'S'), hop('p4', 'p5', 'S'), hop('p5', 't', 'E')];
    return { areas, areaLinks: links, areaIds: Object.keys(areas), noFacts: true };
  }
  const startAtA = (loaded: Record<string, LoadedArea>): Location | null => at(loaded, 'a', ['a1']);
  /** Lets the background warm-up (only promises) run to its end. */
  const warmed = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('gives up a way round that crosses more areas than the margin holds while the map is not held', async () => {
    const s = setup({ apiOptions: wayRoundWorld(), start: startAtA });
    s.destination.set(goal(['t1']));
    expect(steps(await settle(s))).toEqual(['e']);
    s.service.blockExit('a1', 'E');
    // the pages of p1..p5 lie outside the corridor of areas (one hop plus the margin) and no page is loaded for them
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    expect(s.api.state.getArea).not.toContain('p3');
  });

  it('finds the long way round an exit the game refused once the skeleton holds the map, and loaded no page of it to do so', async () => {
    const s = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true } });
    s.destination.set(goal(['t1']));
    expect(steps(await settle(s))).toEqual(['e']);
    await warmed();
    // the whole map was loaded behind the search, without the api keeping the pages, nearest areas first
    expect(s.api.state.notKept).toEqual(expect.arrayContaining(['p1', 'p2', 'p3', 'p4', 'p5']));
    const loadedBefore = s.api.state.getArea.length;
    s.service.blockExit('a1', 'E');
    expect(steps(await settle(s))).toEqual(['s', 's', 's', 's', 's', 'e']);
    // only the pages of the areas the route crosses were asked for again, for the titles of its rooms; the search itself needed none
    expect(new Set(s.api.state.getArea.slice(loadedBefore))).toEqual(new Set(['a', 'p1', 'p2', 'p3', 'p4', 'p5', 't']));
  });

  it('does not warm the map when the player switched the warm-up off', async () => {
    const s = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true } });
    s.settings.set({ warmMap: false });
    s.destination.set(goal(['t1']));
    await settle(s);
    await warmed();
    expect(s.api.state.notKept).toEqual([]);
  });

  it('does not warm the map on a metered connection unless the player allows it', async () => {
    const metered = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true }, metered: () => true });
    metered.destination.set(goal(['t1']));
    await settle(metered);
    await warmed();
    expect(metered.api.state.notKept).toEqual([]);

    const allowed = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true }, metered: () => true });
    allowed.settings.set({ warmMapMetered: true });
    allowed.destination.set(goal(['t1']));
    await settle(allowed);
    await warmed();
    expect(allowed.api.state.notKept).toEqual(expect.arrayContaining(['p1', 'p5']));
  });

  it('stops loading the map when the player switches the warm-up off meanwhile', async () => {
    const s = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true } });
    let release: () => void = () => undefined;
    s.api.state.gate = new Promise<void>((resolve) => (release = resolve));
    s.destination.set(goal(['t1']));
    // the first search waits on its own page; the warm-up has not begun
    release();
    await settle(s);
    s.settings.set({ warmMap: false });
    await warmed();
    const asked = s.api.state.notKept.length;
    await warmed();
    expect(s.api.state.notKept.length).toBe(asked);
  });

  it('does not warm the map when nobody listens, or when the skeleton was not asked to', async () => {
    const quiet = setup({ apiOptions: wayRoundWorld(), start: startAtA });
    quiet.destination.set(goal(['t1']));
    await settle(quiet);
    await warmed();
    expect(quiet.api.state.notKept).toEqual([]);
    const gone = setup({ apiOptions: wayRoundWorld(), start: startAtA, skeleton: { warm: true } });
    gone.destination.set(goal(['t1']));
    gone.release();
    await settle(gone);
    await warmed();
    expect(gone.api.state.notKept).toEqual([]);
  });

  it('forgets the left-out exits when another map world is shown, and ignores a blank direction', async () => {
    let changed: () => void = () => undefined;
    const s = setup({
      watchWorld: (listener) => {
        changed = listener;
        return () => undefined;
      },
    });
    s.destination.set(goal(['c1']));
    await settle(s);
    s.service.blockExit('a1', '  ');
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
    s.service.blockExit('a1', 'e');
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
    changed();
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
  });

  it('notes a left-out exit with nothing listening without searching', async () => {
    const s = setup({ bind: false });
    s.destination.set(goal(['c1']));
    s.service.blockExit('a1', 'e');
    expect(s.searches).toBe(0);
    s.release = s.service.bind();
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
  });

  it('names the landings to the site, and loads the area it lands in', async () => {
    const s = setup({
      gates: recorded(record('z1', 'z')),
      apiOptions: { routeAreas: () => ({ ok: true, value: { found: true, areas: ['z'] } }) },
    });
    s.destination.set(goal(['z1']));
    expect(steps(await settle(s))).toEqual(['cast gate z1']);
    expect(s.api.state.asked[0].via).toEqual(['z1']);
  });

  it('does not offer the search a gate that lands outside the areas the site named', async () => {
    const s = setup({
      gates: recorded(record('d2', 'd')),
      apiOptions: { routeAreas: () => ({ ok: true, value: { found: true, areas: ['a', 'b', 'c'] } }) },
    });
    s.destination.set(goal(['c1']));
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
    expect(s.options[0]).not.toHaveProperty('shortcuts');
  });

  it.each([
    ['an area on the way', 'b2', 'b'],
    ['an area with no way on', 'd2', 'd'],
  ])('searches by itself with a gate that lands in %s', async (_name, landing, areaId) => {
    const s = setup({ gates: recorded(record(landing, areaId)) });
    s.destination.set(goal(['c1']));
    expect(steps(await settle(s))).toEqual(['e', 'e', 'e', 'e']);
    expect(s.options[0]).toHaveProperty('shortcuts');
  });
});

describe('areas a way exists from, when the options leave none', () => {
  const row = (areaId: string, hops = 1) => ({
    areaId,
    name: `Area ${areaId}`,
    continentName: 'Mainland',
    hops,
    startSector: 'ocean',
  });
  const found = (rows: ReturnType<typeof row>[], total = rows.length): ApiResult<Approaches> => ({
    ok: true,
    value: { approaches: rows, total },
  });
  const noWay: ApiResult<RouteAreas> = { ok: true, value: { found: false, areas: [] } };

  it('lists them after a search that found no way, asking for the destination area with the options in force', async () => {
    const s = setup({ apiOptions: { approaches: () => found([row('b'), row('c', 2)]) } });
    s.settings.set({ avoidWater: true });
    s.destination.set(goal(['d2'])); // d1 swims: water alone blocks the way
    const state = await settle(s);
    expect(state).toMatchObject({ phase: 'no-route', blockedBy: 'water', moreApproaches: 0 });
    expect(state.phase === 'no-route' && state.approaches.map((a) => a.areaId)).toEqual(['b', 'c']);
    const [asked] = s.api.state.askedApproaches;
    expect(s.api.state.askedApproaches).toHaveLength(1);
    expect(asked).toMatchObject({ toArea: 'd', locked: false });
    expect(asked.sectors).toEqual(s.options[0]?.avoidSectors);
    expect(asked.kinds).toEqual(['maze']);
    expect(asked.sectors.length).toBeGreaterThan(0);
  });

  it('drops the area the player stands in, and counts what the site left out', async () => {
    const s = setup({ apiOptions: { approaches: () => found([row('a'), row('b'), row('c', 2)], 9) } });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(state.phase === 'no-route' && state.approaches.map((a) => a.areaId)).toEqual(['b', 'c']);
    // 9 qualify and 3 came back: 6 are not shown (the area the player stands in is not one of them to show, nor counted as hidden)
    expect(state.phase === 'no-route' && state.moreApproaches).toBe(6);
  });

  it('lists them after the site said there is no way, and still loads no area', async () => {
    const s = setup({ apiOptions: { routeAreas: () => noWay, approaches: () => found([row('b')]) } });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(state.phase === 'no-route' && state.approaches.map((a) => a.areaId)).toEqual(['b']);
    expect(s.api.state.getArea).toEqual([]);
    expect(s.api.state.askedApproaches).toHaveLength(1);
  });

  it('is a suggestion only: no route, no steps and no search of its own come from it', async () => {
    const withList = setup({ apiOptions: { approaches: () => found([row('b')]) } });
    withList.destination.set(goal(['z1']));
    const state = await settle(withList);
    const without = setup();
    without.destination.set(goal(['z1']));
    await settle(without);
    expect(state).not.toHaveProperty('route');
    expect(withList.searches).toBe(without.searches);
    expect(withList.options).toEqual(without.options);
  });

  it.each([
    ['a site without it', HTTP_404],
    ['an answer it cannot read', { ok: false, error: { kind: 'invalid' } } as ApiResult<never>],
    ['no connection', { ok: false, error: { kind: 'offline' } } as ApiResult<never>],
  ])('shows no list and no error for %s, and the rest of the answer is the same', async (_, answer) => {
    const s = setup({ apiOptions: { approaches: () => answer } });
    s.settings.set({ avoidWater: true });
    s.destination.set(goal(['d2']));
    expect(await settle(s)).toMatchObject({
      phase: 'no-route',
      blockedBy: 'water',
      approaches: [],
      moreApproaches: 0,
    });
  });

  it('shows no list when the api has no such question', async () => {
    const s = setup();
    s.destination.set(goal(['z1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route', approaches: [], moreApproaches: 0 });
  });

  it('asks for the area the player chose, and for the one area the rooms are in, and for none when they are in several', async () => {
    const chosen = setup({ apiOptions: { approaches: () => found([]) } });
    chosen.destination.set(goal(['z1'], { areaId: 'z', source: 'area' }));
    await settle(chosen);
    expect(chosen.api.state.askedApproaches.map((q) => q.toArea)).toEqual(['z']);

    const rooms = setup({ apiOptions: { approaches: () => found([]) } });
    rooms.destination.set(goal(['z1']));
    await settle(rooms);
    expect(rooms.api.state.askedApproaches.map((q) => q.toArea)).toEqual(['z']);

    // z1 is cut off and m2 lies in a maze: two areas, so there is no one area to ask about
    const several = setup({ apiOptions: { approaches: () => found([row('b')]) } });
    several.destination.set(goal(['z1', 'm2']));
    expect(await settle(several)).toMatchObject({ phase: 'no-route', approaches: [], moreApproaches: 0 });
    expect(several.api.state.askedApproaches).toEqual([]);
  });

  it('carries what the site has seen of gates for the destination area and for each area listed, and nothing for the rest', async () => {
    const s = setup({ apiOptions: { gateRules: true, approaches: () => found([row('b'), row('c')]) } });
    s.settings.set({ avoidWater: true });
    s.destination.set(goal(['d2']));
    const state = await settle(s);
    expect(state.phase === 'no-route' && state.gateRules).toEqual({
      d: { attempts: 1, successes: 1, castSectors: { forest: 1 } },
      b: { attempts: 5, successes: 4, castSectors: { ocean: 4 } },
    });
  });

  it('carries no gate sightings when the site holds none, or when it cannot tell the areas', async () => {
    const none = setup({ apiOptions: { approaches: () => found([row('b')]) } });
    none.destination.set(goal(['z1']));
    expect(await settle(none)).toMatchObject({ phase: 'no-route', gateRules: {} });

    const noFacts = setup({ apiOptions: { noFacts: true, approaches: () => found([row('b')]) } });
    noFacts.destination.set(goal(['z1']));
    expect(await settle(noFacts)).toMatchObject({ phase: 'no-route', gateRules: {} });
  });

  it('does not list a stale answer when a newer search has replaced it', async () => {
    const hold = gate();
    const s = setup({
      apiOptions: {
        approaches: async () => {
          await hold.promise;
          return found([row('b')]);
        },
      },
    });
    s.destination.set(goal(['z1']));
    await Promise.resolve();
    s.destination.set(goal(['c1']));
    hold.open();
    expect((await settle(s)).phase).toBe('route');
  });
});

describe('a whole continent as the destination', () => {
  const continent = (id: string): Destination => goal([], { continentId: id, source: 'area', label: 'Far Land' });
  /** b and c are on the far continent; a, d, m and z on the near one. */
  const far = { b: 'c2', c: 'c2' };

  it('goes to the first room of it that can be reached, without crossing it, and lists no room', async () => {
    const s = setup({ apiOptions: { continents: far } });
    s.destination.set(continent('c2'));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.rooms).toEqual(['a1', 'a2', 'b1']);
    expect(state.phase === 'route' && state.route.areaIds).toEqual(['a', 'b']);
    expect(s.options[0]?.goalWithin).toEqual(['b', 'c']);
    expect(s.api.state.getArea).not.toContain('c');
    expect(s.destination.get()?.roomIds).toEqual([]);
  });

  it('is there at once when the player stands on it, and keeps the destination while that is a guess', async () => {
    const sure = setup({ apiOptions: { continents: far }, start: (areas) => at(areas, 'b', ['b2']) });
    sure.destination.set(continent('c2'));
    expect(await settle(sure)).toMatchObject({ phase: 'arrived', sure: true });
    expect(sure.destination.get()).toBeNull();
    expect(sure.searches).toBe(0);

    const guess = setup({ apiOptions: { continents: far }, start: (areas) => at(areas, 'b', ['b1', 'b2'], false) });
    guess.destination.set(continent('c2'));
    expect(await settle(guess)).toMatchObject({ phase: 'arrived', sure: false });
    expect(guess.destination.get()?.continentId).toBe('c2');
  });

  it('notices the arrival while the route is walked', async () => {
    const s = setup({ apiOptions: { continents: far } });
    s.destination.set(continent('c2'));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['a2']));
    expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
    s.position.arrive(at(s.api.areas, 'b', ['b1']));
    expect(s.service.get()).toMatchObject({ phase: 'arrived', sure: true });
  });

  it('asks the site for the continent by id and loads the areas it names', async () => {
    const s = setup({ apiOptions: { continents: far, routeAreas: () => ({ ok: true, value: { found: true, areas: ['a', 'b'] } }) } });
    s.destination.set(continent('c2'));
    const state = await settle(s);
    expect(s.api.state.asked.map((q) => q.to)).toEqual([{ continent: 'c2' }]);
    expect(state.phase === 'route' && state.route.goal).toBe('b1');
  });

  it('searches by itself when the site does not take the question', async () => {
    const s = setup({
      apiOptions: { continents: far, routeAreas: () => ({ ok: false, error: { kind: 'http', status: 400, message: 'Give either to or toArea.' } }) },
    });
    s.destination.set(continent('c2'));
    expect((await settle(s)).phase).toBe('route');
  });

  it('is cleared when the published map no longer has the continent', async () => {
    const s = setup();
    s.destination.set(continent('gone'));
    expect(await settle(s)).toEqual({ phase: 'idle', notice: 'The destination is no longer on the map, so it was cleared.' });
    expect(s.destination.get()).toBeNull();
  });

  it('names the option that opens a way to it', async () => {
    const s = setup({ apiOptions: { continents: { c: 'c2' } } });
    s.settings.set({ avoidKingdoms: ['b'] });
    s.destination.set(continent('c2'));
    expect(await settle(s)).toMatchObject({ phase: 'no-route', blockedBy: 'kingdoms', via: ['Area a', 'Area b', 'Area c'] });
  });

  it('lists no gate sightings for every area of the continent', async () => {
    const none = (): ApiResult<RouteAreas> => ({ ok: true, value: { found: false, areas: [] } });
    const s = setup({ apiOptions: { continents: { b: 'c2', d: 'c2' }, gateRules: true, routeAreas: none } });
    s.destination.set(continent('c2'));
    expect(await settle(s)).toMatchObject({ phase: 'no-route', gateRules: {} });

    // the same areas chosen as rooms do list them, so the sightings are there to be left out
    const rooms = setup({ apiOptions: { continents: { b: 'c2', d: 'c2' }, gateRules: true, routeAreas: none } });
    rooms.destination.set(goal(['b1', 'd1']));
    const state = await settle(rooms);
    expect(state.phase === 'no-route' && Object.keys(state.gateRules ?? {}).length).toBeGreaterThan(0);
  });
});

describe('the exits the game refused, kept and reported', () => {
  const learnedStub = (kept: [string, string[]][] = []) => {
    const added: [string, string][] = [];
    return {
      added,
      learned: {
        load: async () => new Map(kept.map(([room, dirs]) => [room, new Set(dirs)])),
        add: async (room: string, dir: string) => void added.push([room, dir]),
      },
    };
  };

  it('keeps a refused exit, in lower case, for the next session', async () => {
    const { learned, added } = learnedStub();
    const s = setup({ learned });
    s.destination.set(goal(['c1']));
    await settle(s);
    s.service.blockExit('a1', 'E');
    expect(added).toEqual([['a1', 'e']]);
  });

  it('goes round an exit an earlier session learned, from the first search', async () => {
    const { learned } = learnedStub([['a1', ['e']]]);
    const s = setup({ learned });
    s.destination.set(goal(['c1']));
    expect(await settle(s)).toMatchObject({ phase: 'no-route' });
  });

  it('reads the kept exits once per world shown, and again when the world changes', async () => {
    const load = jest.fn(async () => new Map<string, Set<string>>());
    let changed: () => void = () => undefined;
    const s = setup({
      learned: { load, add: async () => undefined },
      watchWorld: (listener) => {
        changed = listener;
        return () => undefined;
      },
    });
    s.destination.set(goal(['c1']));
    await settle(s);
    s.destination.set(goal(['c1', 'c2']));
    await settle(s);
    expect(load).toHaveBeenCalledTimes(1);
    changed();
    await settle(s);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('tells the findings about a refused exit with the title of the room the player stands in', async () => {
    const exit = jest.fn();
    const s = setup({ findings: { exit } });
    s.destination.set(goal(['c1']));
    await settle(s);
    s.service.blockExit('a1', 'E');
    expect(exit).toHaveBeenCalledWith('missing', 'a1', 'e', 't');
  });

  it('tells the findings about a shut door the map lacks, and sends no title while no room is placed yet', async () => {
    const exit = jest.fn();
    const s = setup({ findings: { exit }, start: () => null, bind: false });
    s.service.reportShut('a1', 'n');
    expect(exit).toHaveBeenCalledWith('shut', 'a1', 'n', '');
  });

  it('is unchanged without the findings or the kept exits', async () => {
    const s = setup({ bind: false });
    expect(() => s.service.reportShut('a1', 'n')).not.toThrow();
    expect(() => s.service.blockExit('a1', 'n')).not.toThrow();
  });
});

describe("the player's own portals", () => {
  const mirror = (store: PortalStore, from: string, fromAreaId: string, to = 'z1', toAreaId = 'z') =>
    store.add('dsl', { keyword: 'mirror', from, fromAreaId, fromTitle: from, to, toAreaId, toTitle: to, at: '2026-12-28' });
  const commands = (state: RouteState): (string | null | undefined)[] =>
    state.phase === 'route' ? state.route.steps.map((step) => step.command) : [];
  const portalsAt = async (from: string, fromAreaId: string): Promise<PortalStore> => {
    const store = createPortalStore(memoryKvStore());
    await mirror(store, from, fromAreaId);
    return store;
  };

  it('are routed through, over to another continent, where the map alone has no way', async () => {
    const portals = await portalsAt('a2', 'a');
    const s = setup({ portals, apiOptions: { continents: { z: 'c2' } } });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.rooms).toEqual(['a1', 'a2', 'z1']);
    expect(commands(state)[1]).toBe('enter mirror');
    expect(state.phase === 'route' && state.route.continentNames).toEqual(['Mainland', 'Far Land']);
  });

  it('count from the next search when added or removed, even for rooms already held, and only for their own world', async () => {
    const portals = createPortalStore(memoryKvStore());
    const s = setup({ portals });
    s.destination.set(goal(['z1']));
    expect((await settle(s)).phase).toBe('no-route');

    const before = s.searches;

    await portals.add('other', { keyword: 'mirror', from: 'a2', fromAreaId: 'a', fromTitle: 'a2', to: 'z1', toAreaId: 'z', toTitle: 'z1', at: '2026-12-28' });
    expect(s.searches).toBe(before); // another world's portal searches nothing

    await mirror(portals, 'a2', 'a');
    expect((await settle(s)).phase).toBe('route');
    const [added] = await portals.list('dsl');
    await portals.remove('dsl', added.id);
    expect((await settle(s)).phase).toBe('no-route');
  });

  it('are not routed through once their destination is no longer on the map', async () => {
    const portals = createPortalStore(memoryKvStore());
    await mirror(portals, 'a2', 'a', 'gone', 'z');
    const s = setup({ portals });
    s.destination.set(goal(['z1']));
    expect((await settle(s)).phase).toBe('no-route');
  });

  it("are found when the site names only the long way's areas, and nothing of them is sent to it", async () => {
    const portals = await portalsAt('d2', 'd');
    const s = setup({ portals, apiOptions: { routeAreas: () => ({ ok: true, value: { found: true, areas: ['a', 'z'] } }) } });
    s.destination.set(goal(['z1']));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.rooms).toEqual(['a1', 'a2', 'd1', 'd2', 'z1']);
    expect(s.api.state.asked).toHaveLength(1);
    expect(JSON.stringify(s.api.state.asked[0])).not.toMatch(/mirror|d2/);
  });

  it('do not open an exit the game has refused', async () => {
    const portals = await portalsAt('d2', 'd');
    const s = setup({ portals });
    s.destination.set(goal(['z1']));
    expect((await settle(s)).phase).toBe('route');
    s.service.blockExit('a2', 'S');
    expect((await settle(s)).phase).toBe('no-route');
  });
});

describe("the player's own rooms and the areas the route keeps", () => {
  it('reads an area with own rooms again, instead of serving what was kept of it', async () => {
    const listeners = new Set<(world: string) => void>();
    let own: string[] = [];
    const layer = {
      get: async () => ({ version: 1 as const, links: [], continents: own.length ? [{ id: 'c1', name: 'Mainland', areas: own.map((id) => ({ id, name: id, placement: null, subzones: [] })) }] : [] }),
      subscribe: (listener: (world: string) => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
    const s = setup({ layer });
    s.destination.set(goal(['d2']));
    expect((await settle(s)).phase).toBe('route');

    // the player's room gives area d a second way in from a1, the map version unchanged
    s.api.areas.a = areaPage('a', [{ id: 'a1' }], [lnk('a1', 'S', 'd2', { offPage: true })]);
    own = ['a'];
    listeners.forEach((l) => l('elsewhere'));
    expect(s.searches).toBe(1); // the first search only
    listeners.forEach((l) => l('dsl'));
    const state = await settle(s);
    expect(state.phase === 'route' && state.route.rooms).toEqual(['a1', 'd2']);
    expect(s.api.state.getIndex).toBe(2);
  });
});

describe('a portal that does not work', () => {
  const view = (move: string | null, changed: boolean): ObservedRoom => ({ title: 't', exits: [], move, changed }) as ObservedRoom;
  // a portal from a1 straight to the goal: one step, where walking takes four
  const withPortal = async (): Promise<Setup> => {
    const portals = createPortalStore(memoryKvStore());
    await portals.add('dsl', { keyword: 'mirror', from: 'a1', fromAreaId: 'a', fromTitle: 'a1', to: 'c1', toAreaId: 'c', toTitle: 'c1', at: '2026-12-28' });
    const s = setup({ portals });
    s.destination.set(goal(['c1']));
    await settle(s);
    return s;
  };
  const rooms = (state: RouteState): string[] => (state.phase === 'route' ? state.route.rooms : []);
  const walked = ['a1', 'a2', 'b1', 'b2', 'c1'];

  it('is left out for this destination after the walk says so, and used again for a new one', async () => {
    const s = await withPortal();
    expect(rooms(s.service.get())).toEqual(['a1', 'c1']);
    s.service.portalFailed('a1', 'enter mirror');
    expect(rooms(await settle(s))).toEqual(walked);
    s.destination.clear();
    s.destination.set(goal(['c1']));
    expect(rooms(await settle(s))).toEqual(['a1', 'c1']);
  });

  it('is left out when it led to a room that is not on the route', async () => {
    const s = await withPortal();
    s.position.arrive(at(s.api.areas, 'd', ['d1']), view(null, true));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['a1']), view('n', true));
    expect(rooms(await settle(s))).toEqual(walked);
  });

  it.each([
    ['the player walked off with a compass move', view('s', true)],
    ['the game only printed a room again', view(null, false)],
    ['nothing is known of the move', undefined],
  ])('stays when %s', async (_name, observed) => {
    const s = await withPortal();
    s.position.arrive(at(s.api.areas, 'd', ['d1']), observed);
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['a1']), view('n', true));
    expect(rooms(await settle(s))).toEqual(['a1', 'c1']);
  });

  it('asks nothing when there is no destination, and only remembers while nobody is listening', async () => {
    const s = setup({ bind: false });
    expect(() => s.service.portalFailed('a1', 'enter mirror')).not.toThrow();
    s.destination.set(goal(['c1']));
    s.service.portalFailed('a1', 'enter mirror');
    expect(s.searches).toBe(0);
  });
});

describe('following a named route', () => {
  const named = (via: string[], extra: Partial<Destination> = {}): Destination =>
    goal([via[via.length - 1]], { via, exact: true, areaIds: ['a', 'b', 'c'], label: 'Home run', source: 'named', ...extra });
  const rooms = (state: RouteState): string[] => (state.phase === 'route' ? state.route.rooms : []);

  it('walks to where the route starts and then by each of its steps', async () => {
    const s = setup();
    s.destination.set(named(['a2', 'b1', 'b2']));
    expect(rooms(await settle(s))).toEqual(['a1', 'a2', 'b1', 'b2']);
  });

  it('goes through the marked rooms by any way when the steps are not asked for', async () => {
    const s = setup();
    s.destination.set(named(['a1', 'b2', 'c1'], { exact: false }));
    expect(rooms(await settle(s))).toEqual(['a1', 'a2', 'b1', 'b2', 'c1']);
  });

  it('stops at a saved step the map no longer has, naming it, and follows nothing', async () => {
    const s = setup();
    s.destination.set(named(['a1', 'a2', 'b2']));
    const state = await settle(s);
    expect(state).toMatchObject({ phase: 'unavailable', reason: 'broken-route' });
    expect(state.phase === 'unavailable' && state.message).toBe('“Home run” cannot be followed past step 3: there is no single way from a2 to b2.');
  });

  it('says so when a marked room cannot be reached at all', async () => {
    const s = setup();
    s.destination.set(named(['a1', 'nowhere'], { exact: false }));
    expect(await settle(s)).toMatchObject({ phase: 'unavailable', reason: 'broken-route', message: expect.stringContaining('no way from a1 to nowhere') });
  });

  it('is gone from the map when none of its areas is', async () => {
    const s = setup();
    s.destination.set(named(['a1', 'a2'], { areaIds: ['zzz'] }));
    expect(await settle(s)).toMatchObject({ phase: 'idle', notice: expect.stringContaining('no longer on the map') });
  });

  it('moves along the route and arrives at its end, not where it merely passes it', async () => {
    const s = setup();
    s.destination.set(named(['a1', 'a2', 'b1']));
    await settle(s);
    s.position.arrive(at(s.api.areas, 'a', ['a2']));
    expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
    s.position.arrive(at(s.api.areas, 'b', ['b1']));
    expect(s.service.get()).toMatchObject({ phase: 'arrived', sure: true, room: 'b1' });
  });

  it('does not arrive at once when a marked route is joined at its last room', async () => {
    const s = setup({ start: (areas) => at(areas, 'b', ['b2']) });
    s.destination.set(named(['a1', 'b2'], { exact: false }));
    // the way back to the start is searched; this map has none, which is said rather than called arrived
    expect((await settle(s)).phase).toBe('unavailable');
  });

  it('counts an exact route joined at its last room as arrived', async () => {
    const s = setup({ start: (areas) => at(areas, 'b', ['b1']) });
    s.destination.set(named(['a1', 'a2', 'b1']));
    expect((await settle(s)).phase).toBe('arrived');
  });
});

describe('following a named route through look-alike rooms', () => {
  it('moves on by the step sent and arrives when that was the last one', async () => {
    const s = setup();
    s.destination.set(goal(['b1'], { via: ['a1', 'a2', 'b1'], exact: true, areaIds: ['a', 'b'], label: 'Home run', source: 'named' }));
    await settle(s);
    const step = { title: 't', exits: [], move: 'E', changed: true } as unknown as ObservedRoom;
    s.position.arrive(at(s.api.areas, 'a', ['a2', 'a3'], false), step);
    expect(s.service.get()).toMatchObject({ phase: 'route', at: 1 });
    s.position.arrive(at(s.api.areas, 'b', ['b1', 'b2'], false), step);
    expect(s.service.get()).toMatchObject({ phase: 'arrived', room: 'b1' });
  });
});
