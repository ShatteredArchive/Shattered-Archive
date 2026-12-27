// apps/game-client/src/features/worldmap/route/walkScenarios.test.ts
//
// Plays walks lifted from the game-server logs through the real route service and the real route walker, against a small game that does what the
// logs showed: it refuses the exits the map has and the game lacks ("Alas, you cannot go that way."), and answers "The gate is closed." at an exit with
// no door in the map until it is opened. The scenarios are made by `services/shattered-maps-core/scripts/replay-walks.mjs --write-scenarios`, so a
// later week of logs can refresh them; this file is the check that a change to the route search, the service or the walker still gets every one there.
import fs from 'node:fs';
import path from 'node:path';
import type { Link, MapFile } from '@shatteredarchive/shattered-maps-core';
import type { ApiResult, LoadedArea, RoomArea, WorldMapApi, WorldMapIndex } from '../api';
import type { Location } from '../session';
import { resetEmergencyStopForTests } from '../../emergencyStop/emergencyStop';
import { DispatchEvent } from '../../event-emitter/event-dispatcher';
import { __resetForTests as resetRoomData, setRoomData } from '../../room/roomDataStore';
import { createDestinationStore } from './destination';
import { createRouteService } from './routeService';
import { createRouteSettingsStore } from './routeSettings';
import { createRouteWalker, MAX_REPLANS, SETTLE_MS } from './routeWalker';

interface ScenarioArea {
  name: string;
  rooms: { id: string; sector?: string }[];
  links: { from: string; dir: Link['dir']; to: string; door?: Link['door']; state: Link['state'] }[];
}

interface Scenario {
  name: string;
  kind: 'phantom' | 'shut' | 'trip';
  day: string;
  start: string;
  goal: string;
  areas: Record<string, ScenarioArea>;
  blocked: string[];
  shut: string[];
  optimalMoves: number | null;
  playerMoves: number;
}

const FILE = path.join(__dirname, 'walkScenarios.json');
const scenarios: Scenario[] = (JSON.parse(fs.readFileSync(FILE, 'utf8')) as { scenarios: Scenario[] }).scenarios;

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

function pageOf(id: string, area: ScenarioArea, roomArea: Map<string, string>): LoadedArea {
  const map: MapFile = {
    version: 1,
    continents: [
      {
        id: 'c1',
        name: 'World',
        areas: [
          {
            id,
            name: area.name,
            placement: null,
            subzones: [
              {
                id: `${id}-main`,
                name: 'Main',
                kind: 'consistent',
                rooms: area.rooms.map((r) => ({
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
    links: area.links.map((l) => ({
      id: `${l.from}-${l.dir}`,
      from: l.from,
      dir: l.dir,
      to: l.to,
      state: l.state,
      confidence: 1,
      offPage: roomArea.get(l.to) !== id,
      traversals: 0,
      reverse: false,
      ...(l.door === undefined ? {} : { door: l.door }),
    })),
  };
  return { id, name: area.name, continentId: 'c1', versionId: 'v1', credits: [], map };
}

interface Played {
  /** Every line the walker sent, in order. */
  sent: string[];
  /** Moves the game refused, and doors the walker opened. */
  refused: number;
  opened: number;
  /** The rooms stood in, first to last. */
  trail: string[];
  notice: string | null;
  walking: boolean;
}

/**
 * Plays one scenario. `warm`: the route skeleton holds the whole world of the scenario before the walk starts, as it does once the map has been
 * warmed in the background; false is the page-based search alone, which gives up a way round that crosses more areas than its margin holds.
 */
async function play(s: Scenario, warm = true): Promise<Played> {
  const roomArea = new Map<string, string>();
  for (const [areaId, area] of Object.entries(s.areas)) for (const r of area.rooms) roomArea.set(r.id, areaId);
  const pages: Record<string, LoadedArea> = Object.fromEntries(
    Object.entries(s.areas).map(([id, area]) => [id, pageOf(id, area, roomArea)]),
  );
  const crossings = new Map<string, { from: string; to: string; dir: Link['dir']; count: number }>();
  for (const [areaId, area] of Object.entries(s.areas))
    for (const l of area.links) {
      const to = roomArea.get(l.to);
      if (to !== undefined && to !== areaId) crossings.set(`${areaId}>${to}|${l.dir}`, { from: areaId, to, dir: l.dir, count: 1 });
    }
  const index: WorldMapIndex = {
    available: true,
    versionId: 'v1',
    credits: [],
    continents: [{ id: 'c1', name: 'World', areas: Object.keys(s.areas).length, rooms: roomArea.size }],
    areas: Object.entries(s.areas).map(([id, a]) => ({ id, name: a.name, continentId: 'c1', rooms: a.rooms.length })),
    areaLinks: [...crossings.values()],
  };
  const notFound: ApiResult<never> = { ok: false, error: { kind: 'http', status: 404, message: 'none' } };
  const api = {
    checkFresh: async () => undefined,
    getIndex: async (): Promise<ApiResult<WorldMapIndex>> => ({ ok: true, value: index }),
    getArea: async (id: string): Promise<ApiResult<LoadedArea>> => (pages[id] ? { ok: true, value: pages[id] } : notFound),
    getRoomArea: async (roomId: string): Promise<ApiResult<RoomArea>> => {
      const id = roomArea.get(roomId);
      return id ? { ok: true, value: { roomId, areaId: id, areaName: s.areas[id].name } } : notFound;
    },
  } as unknown as WorldMapApi;

  // where the player stands: the game's truth, the one the position service reports
  const listeners = new Set<(location: Location, scope: undefined) => void>();
  const locationOf = (roomId: string): Location => {
    const areaId = roomArea.get(roomId) as string;
    return { status: 'located', area: pages[areaId], roomIds: [roomId], rooms: [{ id: roomId, confidence: 1 }], z: 0, exact: true, sure: true };
  };
  let here = s.start;
  let location = locationOf(here);
  const position = {
    get: () => ({ phase: 'done', title: 't', location }) as const,
    onPlaced: (listener: (l: Location, scope: undefined) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };

  const destination = createDestinationStore();
  const settings = createRouteSettingsStore('dsl', memory());
  const service = createRouteService({
    world: 'dsl',
    position,
    destination,
    settings,
    api: () => api,
    ...(warm ? { skeleton: { warm: true } } : {}),
  });
  const releaseService = service.bind();

  const played: Played = { sent: [], refused: 0, opened: 0, trail: [s.start], notice: null, walking: false };
  const blocked = new Set(s.blocked);
  const shut = new Set(s.shut);
  const opened = new Set<string>();
  const exits = new Map<string, string>();
  for (const area of Object.values(s.areas)) for (const l of area.links) exits.set(`${l.from}|${l.dir}`, l.to);

  /** The exit list the game's GMCP sends: it leaves out an exit the game refuses and a shut gate (the log of 2026-12-25 showed both). */
  const showExits = (): void =>
    setRoomData({
      room: here,
      exits: [...exits.keys()]
        .filter((k) => k.startsWith(`${here}|`) && !blocked.has(k) && (!shut.has(k) || opened.has(k)))
        .map((k) => k.slice(here.length + 1)),
    });
  showExits();

  const fail = (cmd: string, reasonLine: string): void => {
    played.refused += 1;
    DispatchEvent('shatteredarchive:movement-failed', { cmd, reasonLine });
  };
  const game = (cmd: string): void => {
    // the connection reports every line that really goes out
    DispatchEvent('shatteredarchive:command-sent', { text: cmd });
    played.sent.push(cmd);
    const open = /^open (\w+)$/.exec(cmd);
    if (open) {
      const key = `${here}|${open[1].toUpperCase()}`;
      if (shut.has(key)) opened.add(key);
      played.opened += 1;
      showExits();
      return;
    }
    const key = `${here}|${cmd.toUpperCase()}`;
    if (blocked.has(key)) return fail(cmd, 'Alas, you cannot go that way.');
    if (shut.has(key) && !opened.has(key)) return fail(cmd, 'The gate is closed.');
    const to = exits.get(key);
    if (to === undefined) return fail(cmd, 'Alas, you cannot go that way.');
    here = to;
    played.trail.push(to);
    location = locationOf(to);
    showExits();
    [...listeners].forEach((l) => l(location, undefined));
  };

  const walker = createRouteWalker({
    world: 'dsl',
    route: service,
    destination,
    session: () => 'live',
    watchSession: () => () => undefined,
    send: game,
    echo: () => undefined,
  });
  const releaseWalker = walker.bind();
  destination.set({ roomIds: [s.goal], label: 'Goal', source: 'map' });
  await service.whenSettled();
  // the warm-up is promises only: it ends within these turns
  for (let turn = 0; turn < 2000 && warm; turn += 1) await Promise.resolve();
  walker.start();
  for (let turn = 0; turn < 400 && walker.get().walking; turn += 1) {
    await service.whenSettled();
    jest.advanceTimersByTime(SETTLE_MS);
    await Promise.resolve();
  }
  played.notice = walker.get().notice;
  played.walking = walker.get().walking;
  releaseWalker();
  releaseService();
  return played;
}

const moves = (p: Played): number => p.sent.filter((c) => !c.startsWith('open ')).length;

beforeEach(() => {
  jest.useFakeTimers();
  resetEmergencyStopForTests();
  resetRoomData();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('the logs of the week, played again through the real route service and walker', () => {
  it('holds scenarios of every kind, with room ids and directions only', () => {
    expect(scenarios.filter((s) => s.kind === 'trip').length).toBeGreaterThan(0);
    expect(scenarios.filter((s) => s.kind === 'phantom').length).toBeGreaterThan(0);
    expect(scenarios.filter((s) => s.kind === 'shut').length).toBeGreaterThan(0);
    expect(JSON.stringify(scenarios)).not.toMatch(/title|description/i);
  });

  describe.each(scenarios.filter((s) => s.kind === 'trip'))('a trip made by the cheapest way ($start to $goal)', (s) => {
    it('arrives with exactly the moves of the cheapest route, and no refusal', async () => {
      const played = await play(s);
      expect(played.notice).toBe('Arrived at Goal.');
      expect(moves(played)).toBe(s.optimalMoves);
      expect(played.refused).toBe(0);
      expect(played.trail[played.trail.length - 1]).toBe(s.goal);
    });
  });

  describe.each(scenarios.filter((s) => s.kind === 'phantom'))('an exit the map has and the game refuses ($start to $goal)', (s) => {
    it('with the map held, goes round the exit the game refuses and arrives, or ends with a line when there is no other way', async () => {
      const played = await play(s);
      expect(played.walking).toBe(false);
      // the scenario was made so that the cheapest way as the map has it crosses the exit: the walk does meet the refusal
      expect(played.refused).toBeGreaterThanOrEqual(1);
      expect(played.refused).toBeLessThanOrEqual(MAX_REPLANS + 1);
      if (s.optimalMoves === null) {
        expect(played.notice).toMatch(/^Walk stopped: /);
        expect(played.trail[played.trail.length - 1]).not.toBe(s.goal);
        return;
      }
      expect(played.notice).toBe('Arrived at Goal.');
      expect(played.trail[played.trail.length - 1]).toBe(s.goal);
      // the refused exits are each met at most once; every other move is on the way
      expect(played.refused).toBeLessThanOrEqual(s.blocked.length);
      expect(moves(played) - played.refused).toBeLessThanOrEqual(s.optimalMoves + s.blocked.length * 2);
    });
  });

  describe.each(scenarios.filter((s) => s.kind === 'phantom'))('the same exit with only the pages loaded for the search ($start to $goal)', (s) => {
    it('arrives by the way round, or ends with a line that says it gave up, and never walks on after the refusals', async () => {
      const played = await play(s, false);
      expect(played.walking).toBe(false);
      expect(played.refused).toBeLessThanOrEqual(MAX_REPLANS + 1);
      if (played.trail[played.trail.length - 1] === s.goal) expect(played.notice).toBe('Arrived at Goal.');
      else expect(played.notice).toMatch(/^Walk stopped: /);
    });
  });

  describe.each(scenarios.filter((s) => s.kind === 'shut'))('an exit with no door in the map that is shut ($start to $goal)', (s) => {
    it('opens the way once and goes on by the cheapest route, without calling the exit a map error', async () => {
      const played = await play(s);
      expect(played.notice).toBe('Arrived at Goal.');
      expect(played.trail[played.trail.length - 1]).toBe(s.goal);
      // the walk never gave up an exit that was only shut: the opens are the refusals of shut ways, and each exit is opened once
      expect(played.opened).toBeGreaterThanOrEqual(1);
      expect(played.opened).toBeLessThanOrEqual(s.shut.length);
      expect(played.refused).toBeLessThanOrEqual(s.shut.length + s.blocked.length);
    });
  });
});
