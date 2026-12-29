// apps/game-client/src/features/worldmap/route/routeService.ts
//
// Given where the player is, where they want to go and how they want to get there, one service finds the route, keeps it current as the
// player moves, and says plainly when it cannot. It computes; nothing here draws, sends or writes.
//
//   position   only the position service feeds the locator (EVENTBUS-02): this service listens to its `onPlaced` and never to the room events,
//              so one arrival is one step of the walk and one answer here.
//   a route    is never shown from a guess: with more than one room the player may be in, the route starts from the likeliest and is
//              `tentative` (the panel offers I am here, and nothing may walk it).
//   moving     an arrival on the route only moves the marker along it; an arrival off it searches again, quietly (the old route stays
//              on screen until the new one is ready, so quick movement shows no flicker). A newer search aborts the older one and a late
//              answer is ignored.
//   no route   the search is run again with each avoid option lifted in turn; the first that helps is named, so the player sees why.

import {
  findRoute,
  routeSteps,
  type RouteResult,
  type RouteSkips,
  type RouteStep,
  type SubzoneKind,
} from '@shatteredarchive/shattered-maps-core';
import {
  MAX_ROUTE_TARGETS,
  type ApiError,
  type ApiResult,
  type AgentGateRules,
  type Approach,
  type RouteAreas,
  type RouteAreasQuery,
  type WorldMapApi,
  type WorldMapIndex,
} from '../api';
import type { KvStore } from '../../autoleveling/autoleveling-idb';
import type { ObservedRoom, PositionService } from '../position/positionService';
import type { LayerStore } from '../mine/layerStore';
import { portalKey, portalOverlay, usablePortals, withoutFailedPortals, withPortalLinks } from '../mine/portalOverlay';
import type { OwnPortal, PortalStore } from '../mine/portalStore';

/** The most arrivals in a row the route follows while the position is not sure (a longer stretch of look-alike rooms is searched again). */
const MAX_RECKONED = 24;
import type { Location } from '../session';
import { loadAreaMeta, type AreaMeta } from './areaMeta';
import type { Destination, DestinationStore } from './destination';
import type { GateRecord } from './gateRecords';
import { areaCorridor, createRouteGraph, type ClientRouteGraph } from './routeGraph';
import type { LearnedExits } from './learnedExits';
import { createRouteSkeleton, revsOf } from './routeSkeleton';
import { avoidedSectors, avoidedSubzoneKinds, type RouteSettings, type RouteSettingsStore } from './routeSettings';
import { usableShortcuts, type Shortcut } from './shortcuts';

/** The avoid options a route can be blocked by, in the order the search tries lifting them. */
export type AvoidOption = 'dangerous' | 'kingdoms' | 'water' | 'oceans' | 'air' | 'mazes' | 'locked';

/** An option that is switched on but cannot be applied, because the site does not say which areas it names. Never silent. */
export type IgnoredOption = 'dangerous' | 'kingdoms';

export type UnavailableReason =
  | 'no-position'
  | 'offline'
  | 'error'
  | 'not-published'
  | 'unmapped'
  | 'ambiguous-area'
  | 'start-unmapped'
  | 'broken-route';

export interface RouteSummary {
  start: string;
  goal: string;
  /** Every room of the route, start to goal. */
  rooms: string[];
  /** The titles of the rooms the search loaded (the goal's is not among them: it is never expanded). A panel shows only those fog lets through. */
  titles: Record<string, string>;
  /** The names of the areas the route crosses. */
  areaNames: Record<string, string>;
  steps: RouteStep[];
  cost: number;
  expanded: number;
  /** The areas the route crosses, in order, each once in a row. */
  areaIds: string[];
  /** The names of the continents the route crosses, in order, each once in a row (the open sea is a continent of its own on the map). Absent in a route built without them. */
  continentNames?: string[];
  skips: RouteSkips;
}

export type RouteState =
  | { phase: 'idle'; notice?: string }
  | { phase: 'searching'; destination: Destination }
  | { phase: 'route'; destination: Destination; route: RouteSummary; at: number; ignored: IgnoredOption[] }
  | { phase: 'tentative'; destination: Destination; route: RouteSummary; candidates: number; ignored: IgnoredOption[] }
  /** `room`: the room the arrival was at, when it is known (a sure position, or the room the route led to in a stretch of look-alike rooms). */
  | { phase: 'arrived'; destination: Destination; sure: boolean; room?: string }
  | {
      phase: 'no-route';
      destination: Destination;
      /** The one option that alone opens a way when lifted; null when none does. */
      blockedBy: AvoidOption | null;
      /** When no single option does but two or more together would: the smallest such set, in `LIFT_ORDER` order. Empty otherwise. */
      blockedByMany: AvoidOption[];
      /** Every option on was tried, alone and together, and none opens a way (also true when no option is on). */
      nothingHelps: boolean;
      /** The names of the areas the way would cross with the named options lifted; empty when nothing helps. */
      via: string[];
      /** Areas near the destination a way exists from under the options in force, nearest first (a suggestion, never a route); empty when the site cannot say. */
      approaches: Approach[];
      /** How many more areas qualify than `approaches` lists. */
      moreApproaches: number;
      /** What was seen of gates to the gateposts of the destination's areas and of the approaches, by map area id; only the areas the site says something of. */
      gateRules: Readonly<Record<string, AgentGateRules>>;
      skips: RouteSkips;
      ignored: IgnoredOption[];
    }
  | { phase: 'limit'; destination: Destination; expanded: number }
  | { phase: 'error'; destination: Destination; error: ApiError | null }
  | { phase: 'unavailable'; destination: Destination; reason: UnavailableReason; message: string };

export interface RouteServiceDeps {
  /** The world this service belongs to: its areas, destination and settings never mix with another's. */
  world: string;
  position: Pick<PositionService, 'get' | 'onPlaced'>;
  destination: DestinationStore;
  settings: RouteSettingsStore;
  api: () => WorldMapApi;
  /** False while another world is shown: nothing is computed then, and the state is kept. */
  active?: () => boolean;
  /** Called when the world shown changes; returns the unsubscribe. */
  watchWorld?: (listener: () => void) => () => void;
  now?: () => number;
  /** The search, replaceable so a test can count it. */
  search?: typeof findRoute;
  /** The gates, portals and nexuses this character has used; none when absent. */
  gates?: { list: () => Promise<readonly GateRecord[]>; subscribe: (listener: () => void) => () => void };
  /** The player's own portals, routed through beside the map's; none when absent. */
  portals?: Pick<PortalStore, 'list' | 'subscribe'>;
  /** The player's own rooms: the areas holding them are read afresh, never from what the route kept. */
  layer?: Pick<LayerStore, 'get' | 'subscribe'>;
  /** The character's level, or null while the game has not said. */
  level?: () => number | null;
  /**
   * The route skeleton (routeSkeleton.ts): the areas the service has seen are kept in memory for later searches. `store` also keeps them between
   * sessions; `warm` loads the rest of the map in the background, nearest areas first. Absent: the memory-only skeleton, no warm-up.
   */
  skeleton?: { store?: KvStore; warm?: boolean };
  /** Is the connection metered (data saver, mobile network)? The map is not warmed on one unless the settings allow it. Absent: not metered. */
  metered?: () => boolean;
  /** Where the refused exits are kept between sessions (learnedExits.ts). Absent: they are remembered until the page is reloaded. */
  learned?: LearnedExits;
  /** Told about an exit the game refused or a shut door the map lacks, with the title of the room it leaves (worldmap/report: local builds only, and only when the player allows it). */
  findings?: { exit(kind: 'missing' | 'shut', roomId: string, dir: string, title: string): void };
}

export interface RouteService {
  get(): RouteState;
  subscribe(listener: () => void): () => void;
  /** Starts listening (counted: the last release stops). Returns the release. */
  bind(): () => void;
  /** Resolves when the search now running (if any) has finished. */
  whenSettled(): Promise<void>;
  /** A cast did not take the character anywhere: this destination is routed without it until it works again. */
  shortcutFailed(command: string): void;
  /** A typed exit (`enter mirror`) did not take the character where the map said: this destination is routed without it. */
  portalFailed(from: string, command: string): void;
  /**
   * The game refused `dir` from `roomId` ("Alas, you cannot go that way.") although the map says it leaves it: the route is searched again without
   * that exit, and later searches leave it out too until another
   * map world is shown. Never called for a shut door: the game's exit list leaves those out as well, so only its answer tells the two apart.
   */
  blockExit(roomId: string, dir: string): void;
  /**
   * The game said the way is shut (a door, a gate) on an exit the map shows no door on. The walk opens it as always; this only lets the finding be reported.
   */
  reportShut(roomId: string, dir: string): void;
}

/** How long the index and the site's area facts are trusted before they are read again (the api itself drops its cache on a restart). */
export const FACTS_MAX_AGE_MS = 5 * 60 * 1000;
const MAX_GOAL_AREA_LOOKUPS = 8;
/** The most refused exits one `route-areas` request carries (the site's limit). */
const MAX_BLOCKED_SENT = 64;
const LIFT_ORDER: readonly AvoidOption[] = ['dangerous', 'kingdoms', 'water', 'oceans', 'air', 'mazes', 'locked'];
const IDLE: RouteState = { phase: 'idle' };
const NONE_LIFTED: ReadonlySet<AvoidOption> = new Set();
const NO_APPROACHES = { approaches: [] as Approach[], moreApproaches: 0 };

/** The gate sightings the site holds for these map areas (a hint, never a claim: an area it says nothing of is simply left out). */
function gateRulesFor(meta: AreaMeta | null, areaIds: readonly string[]): Record<string, AgentGateRules> {
  const found: Record<string, AgentGateRules> = {};
  if (meta === null) return found;
  for (const id of areaIds) {
    const rules = meta.gateRulesOf(id);
    if (rules !== undefined) found[id] = rules;
  }
  return found;
}

/** What lifting the options named found out about a failed search (MAPID-10). */
interface Diagnosis {
  blockedBy: AvoidOption | null;
  blockedByMany: AvoidOption[];
  nothingHelps: boolean;
  /** The names of the areas the way crosses once the named options are lifted; empty when nothing helps. */
  via: string[];
}

/**
 * Why a search found no way: each option that is on is lifted alone, then, when none helps alone and two or more are on, all together; a
 * set that opens a way is cut down by dropping every option the way does not need. `opens` runs one search with that set lifted and
 * answers the names of the areas the way crosses, or null when there is none.
 */
async function diagnose(
  on: readonly AvoidOption[],
  opens: (lifted: ReadonlySet<AvoidOption>) => Promise<string[] | null>,
): Promise<Diagnosis> {
  for (const option of on) {
    const via = await opens(new Set([option]));
    if (via !== null) return { blockedBy: option, blockedByMany: [], nothingHelps: false, via };
  }
  const all = on.length < 2 ? null : await opens(new Set(on));
  if (all === null) return { blockedBy: null, blockedByMany: [], nothingHelps: true, via: [] };
  let keep = [...on];
  let via = all;
  for (const option of on) {
    const without = keep.filter((o) => o !== option);
    // at least two stay in `keep`: a single option was tried alone and did not open a way
    const again = await opens(new Set(without));
    if (again !== null) {
      keep = without;
      via = again;
    }
  }
  return { blockedBy: null, blockedByMany: keep, nothingHelps: false, via };
}

const NOT_ON_THE_MAP = 'The destination is no longer on the map, so it was cleared.';
/** A "no way" the site answered: nothing was searched here, so there is nothing to count. */
const NOTHING_SKIPPED: RouteSkips = { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };

function unavailableOf(location: Exclude<Location, { status: 'located' }> | null): {
  reason: UnavailableReason;
  message: string;
} {
  if (location === null) return { reason: 'no-position', message: 'The map has not placed you yet.' };
  if (location.status === 'unavailable') return { reason: location.reason, message: location.message };
  if (location.status === 'unmapped') return { reason: 'unmapped', message: 'This room is not on the map.' };
  return { reason: 'ambiguous-area', message: 'Several areas have a room like this one. Say which room you are in.' };
}

/** Does standing in this room, of an area on this continent, count as arriving? A continent takes any room of it. */
function isGoal(destination: Destination, roomId: string, continentId: string): boolean {
  return destination.continentId === undefined ? destination.roomIds.includes(roomId) : continentId === destination.continentId;
}

/** Thrown inside a search that a newer one has replaced, so the rest of its work is skipped in one place. */
const STALE = Symbol('stale');

export function createRouteService(deps: RouteServiceDeps): RouteService {
  const now = deps.now ?? Date.now;
  const search = deps.search ?? findRoute;
  const skeleton = createRouteSkeleton({ ...(deps.skeleton?.store ? { store: deps.skeleton.store } : {}), world: deps.world });
  let warmController: AbortController | null = null;
  /** The map version the whole map is held for, so a finished warm-up is not asked again. */
  let warmedFor: string | null = null;
  const listeners = new Set<() => void>();
  /** Casts that did not work for this destination: command to when. */
  const failed = new Map<string, number>();
  let failedFor: Destination | null = null;
  /** Typed exits that did not work for that destination (`portalKey`). */
  const failedPortals = new Set<string>();
  /** For a named route: which of its rooms is the next to reach, and the destination that count belongs to. */
  let viaNext = 0;
  let viaFor: Destination | null = null;
  /** Where on the route the player is: a room at or after the one last reached counts that far. */
  function passVia(destination: Destination, room: string): void {
    const via = destination.via ?? [];
    if (viaFor !== destination) {
      viaFor = destination;
      viaNext = 0;
    }
    const at = via.indexOf(room, Math.max(0, viaNext - 1));
    // joining a route part way counts only where it is exact; through waypoints a later room must not skip the earlier ones
    if (at >= 0 && (destination.exact || at <= viaNext)) viaNext = at + 1;
  }
  function forDestination(destination: Destination): void {
    if (failedFor === destination) return;
    failed.clear();
    failedPortals.clear();
    failedFor = destination;
  }
  /** Exits the map lists that the game contradicted: room id to the directions (lower case) left out of every search. */
  const blockedExits = new Map<string, Set<string>>();
  const isBlocked = (roomId: string, dir: string): boolean => blockedExits.get(roomId)?.has(dir.toLowerCase()) === true;
  /** The exits kept from earlier sessions are read once per world shown, then merged in. */
  let learnedLoaded = false;
  async function loadLearned(): Promise<void> {
    if (learnedLoaded || deps.learned === undefined) return;
    const kept = await deps.learned.load();
    learnedLoaded = true;
    for (const [room, dirs] of kept) {
      const set = blockedExits.get(room) ?? new Set<string>();
      for (const dir of dirs) set.add(dir);
      blockedExits.set(room, set);
    }
  }
  /** The title of the room the player is placed in now, for a finding; blank while an arrival is still being placed. */
  const titleHere = (): string => {
    const view = deps.position.get();
    return view.phase === 'done' ? view.title : '';
  };
  /** The refused exits as the site reads them (`roomId:DIR`), the newest first, at most what it accepts. */
  const blockedList = (): string[] =>
    [...blockedExits]
      .flatMap(([room, dirs]) => [...dirs].map((dir) => `${room}:${dir.toUpperCase()}`))
      .reverse()
      .slice(0, MAX_BLOCKED_SENT);

  let state: RouteState = IDLE;
  let lastLocation: Location | null = null;
  let controller: AbortController | null = null;
  let token = 0;
  let running: Promise<void> = Promise.resolve();
  let bound = 0;
  let release: (() => void) | null = null;
  let clearing = false;
  let facts: { index: WorldMapIndex; meta: AreaMeta | null; at: number; api: WorldMapApi } | null = null;

  const active = (): boolean => deps.active?.() ?? true;

  function publish(next: RouteState): void {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function currentLocation(): Location | null {
    if (lastLocation !== null) return lastLocation;
    const view = deps.position.get();
    return view.phase === 'done' ? view.location : null;
  }

  /** The player reached the destination: say so, and let the destination go. A guess does not clear it. */
  function arrive(destination: Destination, sure: boolean, room?: string): void {
    controller?.abort();
    token += 1;
    if (sure) {
      clearing = true;
      deps.destination.clear();
      clearing = false;
    }
    publish(room === undefined ? { phase: 'arrived', destination, sure } : { phase: 'arrived', destination, sure, room });
  }

  async function readFacts(api: WorldMapApi, signal: AbortSignal): Promise<ApiResult<NonNullable<typeof facts>>> {
    if (facts !== null && facts.api === api && now() - facts.at < FACTS_MAX_AGE_MS) return { ok: true, value: facts };
    await api.checkFresh(signal);
    const index = await api.getIndex(signal);
    if (!index.ok) return index;
    const meta = await loadAreaMeta(api, signal);
    if (meta.status === 'error') return { ok: false, error: meta.error };
    facts = { index: index.value, meta: meta.status === 'ready' ? meta.meta : null, at: now(), api };
    return { ok: true, value: facts };
  }

  /** The areas the destination lies in. Null when none of its rooms (or no area of its continent) is on the map any more. */
  async function goalAreasOf(
    api: WorldMapApi,
    destination: Destination,
    index: WorldMapIndex,
    signal: AbortSignal,
  ): Promise<string[] | null> {
    if (destination.continentId !== undefined) {
      const within = index.areas.filter((a) => a.continentId === destination.continentId).map((a) => a.id);
      return within.length > 0 ? within : null;
    }
    if (destination.areaId !== undefined)
      return index.areas.some((a) => a.id === destination.areaId) ? [destination.areaId] : null;
    const areas = new Set<string>();
    for (const roomId of destination.roomIds.slice(0, MAX_GOAL_AREA_LOOKUPS)) {
      const found = await api.getRoomArea(roomId, signal);
      if (found.ok) areas.add(found.value.areaId);
      else if (!(found.error.kind === 'http' && found.error.status === 404)) return [];
    }
    return areas.size > 0 ? [...areas] : null;
  }

  /** The route as the panel needs it. The goal room is never expanded by the search, so its area is asked for (the api remembers it). */
  async function summarize(
    result: Extract<RouteResult, { ok: true }>,
    graph: ClientRouteGraph,
    index: WorldMapIndex,
    api: WorldMapApi,
    signal: AbortSignal,
  ): Promise<RouteSummary> {
    const { path } = result;
    const rooms = [path.start, ...path.hops.map((h) => h.to)];
    const goalArea =
      graph.areaOf(path.goal) ??
      (await api.getRoomArea(path.goal, signal).then((r) => (r.ok ? r.value.areaId : undefined)));
    const areaIds: string[] = [];
    for (const room of rooms) {
      const area = room === path.goal ? goalArea : graph.areaOf(room);
      if (area !== undefined && areaIds[areaIds.length - 1] !== area) areaIds.push(area);
    }
    // a room the skeleton served has no title yet: the pages of the areas the route crosses are read (the api keeps them)
    await graph.loadTitles(rooms, signal);
    const titles: Record<string, string> = {};
    for (const room of rooms) {
      const title = graph.titleOf(room);
      if (title !== undefined) titles[room] = title;
    }
    const areaNames: Record<string, string> = {};
    for (const area of index.areas) if (areaIds.includes(area.id)) areaNames[area.id] = area.name;
    const continentNames: string[] = [];
    for (const id of areaIds) {
      const continentId = index.areas.find((a) => a.id === id)?.continentId;
      const name = index.continents.find((c) => c.id === continentId)?.name;
      if (name !== undefined && continentNames[continentNames.length - 1] !== name) continentNames.push(name);
    }
    return {
      start: path.start,
      goal: path.goal,
      rooms,
      titles,
      areaNames,
      steps: routeSteps(path),
      cost: result.cost,
      expanded: result.expanded,
      areaIds,
      continentNames,
      skips: result.skips,
    };
  }

  /** Every caller has checked that this world is shown and that there is a destination. */
  async function compute(destination: Destination): Promise<void> {
    controller?.abort();
    const mine = (token += 1);
    const location = currentLocation();
    if (location === null || location.status !== 'located') {
      publish({ phase: 'unavailable', destination, ...unavailableOf(location) });
      return;
    }
    // in a stretch of rooms that look alike the position is not sure, but the room the route led to is the best account of where the player stands
    // (see `onArrival`): the next search starts there, so a step to the other rooms of the goal does not end with "not sure which room"
    const reckonedHere = !location.sure && reckonedRoom !== null && location.roomIds.includes(reckonedRoom);
    const startRoom = reckonedHere && reckonedRoom !== null ? reckonedRoom : location.roomIds[0];
    const sure = location.sure || reckonedHere;
    const here = location.area.continentId;
    if (destination.via) {
      // a route may pass its own end before it is done, so arriving is having reached the last of its rooms in turn
      if (sure) passVia(destination, startRoom);
      if (viaFor === destination && viaNext >= destination.via.length) return arrive(destination, true, startRoom);
    } else {
      if (isGoal(destination, startRoom, here) && sure) return arrive(destination, true, startRoom);
      if (!reckonedHere && location.roomIds.some((id) => isGoal(destination, id, here))) return arrive(destination, false);
    }

    const own = new AbortController();
    controller = own;
    const signal = own.signal;
    // a newer search, an arrival at the goal or the last listener leaving has replaced this one: its late answers are dropped
    const live = async <T>(work: Promise<T>): Promise<T> => {
      const value = await work;
      if (mine !== token || signal.aborted) throw STALE;
      return value;
    };
    // a route already on screen stays until the new one is ready
    if (state.phase !== 'route' && state.phase !== 'tentative') publish({ phase: 'searching', destination });

    try {
      const api = deps.api();
      const read = await live(readFacts(api, signal));
      if (!read.ok) return publish({ phase: 'error', destination, error: read.error });
      const { index, meta } = read.value;
      skeleton.adopt(index.versionId, revsOf(index));
      if (deps.layer) {
        const own = await live(deps.layer.get(deps.world));
        skeleton.exclude(new Set(own.continents.flatMap((c) => c.areas.map((a) => a.id))));
      }
      const portals = usablePortals(deps.portals ? await live(deps.portals.list(deps.world)) : [], index);
      await live(skeleton.hydrate());
      await live(loadLearned());

      const goalAreas = destination.via
        ? ((known) => (known.length > 0 ? known : null))((destination.areaIds ?? []).filter((id) => index.areas.some((a) => a.id === id)))
        : await live(goalAreasOf(api, destination, index, signal));
      if (goalAreas === null) {
        clearing = true;
        deps.destination.clear();
        clearing = false;
        return publish({ phase: 'idle', notice: NOT_ON_THE_MAP });
      }

      const settings = deps.settings.get();
      const kingdoms =
        meta === null ? [] : settings.avoidKingdoms.filter((id) => meta.kingdoms.some((k) => k.mapAreaId === id));
      const ignored: IgnoredOption[] = [];
      if (meta === null && settings.avoidDangerous) ignored.push('dangerous');
      if (meta === null && settings.avoidKingdoms.length > 0) ignored.push('kingdoms');

      // the character's own gates, usable from where they stand now
      forDestination(destination);
      const overlay = withoutFailedPortals(portalOverlay(portals), failedPortals);
      const gates =
        settings.shortcuts && deps.gates
          ? usableShortcuts(await live(deps.gates.list()), {
              level: deps.level?.() ?? null,
              continent: location.area.continentId,
              continentOf: (id) => index.areas.find((a) => a.id === id)?.continentId,
              failed,
              allow: { gate: settings.useGate, portal: settings.usePortal, nexus: settings.useNexus },
            })
          : [];
      const searchIn = (
        graph: ClientRouteGraph,
        lift: ReadonlySet<AvoidOption>,
        shortcuts: readonly Shortcut[],
      ): Promise<RouteResult> =>
        search(
          graph,
          [startRoom],
          destination.roomIds,
          {
            ...optionsFor(settings, meta, kingdoms, goalAreas, lift),
            // a continent lists no room: any room of its areas ends the search
            ...(destination.continentId !== undefined ? { goalWithin: goalAreas } : {}),
            ...(shortcuts.length > 0 ? { shortcuts } : {}),
          },
          signal,
        );
      const show = async (result: Extract<RouteResult, { ok: true }>, graph: ClientRouteGraph): Promise<void> => {
        const route = await live(summarize(result, graph, index, api, signal));
        if (sure) return publish({ phase: 'route', destination, route, at: 0, ignored });
        publish({ phase: 'tentative', destination, route, candidates: location.roomIds.length, ignored });
      };
      // Where a way DOES exist from, near the destination, under the options in force: a suggestion only, so a site without it, an error or an
      // abort leaves the list empty and changes nothing else. The player's own area is not one (a route from there is the one that failed).
      const approachesOf = async (): Promise<{ approaches: Approach[]; moreApproaches: number }> => {
        const toArea = destination.areaId ?? (goalAreas.length === 1 ? goalAreas[0] : undefined);
        if (!api.getApproaches || toArea === undefined) return NO_APPROACHES;
        const options = optionsFor(settings, meta, kingdoms, goalAreas, NONE_LIFTED);
        const answer = await live(
          api.getApproaches(
            {
              toArea,
              sectors: options.avoidSectors,
              kinds: options.avoidSubzoneKinds,
              avoidAreas: options.avoidAreas,
              locked: options.allowLocked,
            },
            signal,
          ),
        );
        if (!answer.ok) return NO_APPROACHES;
        const { approaches, total } = answer.value;
        return {
          approaches: approaches.filter((a) => a.areaId !== location.area.id),
          moreApproaches: Math.max(0, total - approaches.length),
        };
      };
      const suggest = async (): Promise<{
        approaches: Approach[];
        moreApproaches: number;
        gateRules: Record<string, AgentGateRules>;
      }> => {
        const asked = await approachesOf();
        // the sightings of a destination area help; those of every area of a continent would bury the answer
        const goals = destination.continentId === undefined ? goalAreas : [];
        return { ...asked, gateRules: gateRulesFor(meta, [...goals, ...asked.approaches.map((a) => a.areaId)]) };
      };
      // The site holds the whole map: it names the areas the way crosses, so a long way loads those and no others. Null when it cannot say.
      const ask = async (lift: ReadonlySet<AvoidOption>): Promise<RouteAreas | null> => {
        if (!api.getRouteAreas) return null;
        const options = optionsFor(settings, meta, kingdoms, goalAreas, lift);
        const query = routeQuery(startRoom, destination, options);
        const via = gates.map((gate) => gate.to);
        const blocked = blockedList();
        const answer = await live(
          api.getRouteAreas({ ...query, ...(via.length > 0 ? { via } : {}), ...(blocked.length > 0 ? { blocked } : {}) }, signal),
        );
        return answer.ok ? answer.value : null;
      };

      if (destination.via) {
        const via = destination.via;
        const next = viaFor === destination ? viaNext : 0;
        const links = withPortalLinks(index.areaLinks, portals);
        const approach = areaCorridor(links, [location.area.id], goalAreas.slice(0, 1));
        // the route's own areas, and the way to where it starts; with no way known between them there is no limit but the cap
        const areas = approach === null ? null : new Set([...approach, ...goalAreas, location.area.id]);
        const graph = createRouteGraph({ api, index, signal, corridor: areas, ...(areas ? { maxAreasLoaded: areas.size } : {}), blocked: isBlocked, skeleton, overlay });
        const hops: Extract<RouteResult, { ok: true }>['path']['hops'] = [];
        let from = startRoom;
        let cost = 0;
        let expanded = 0;
        let skips: RouteSkips = NOTHING_SKIPPED;
        const onRoute = next > 0 && via[next - 1] === startRoom;
        for (let i = next; i < via.length; i += 1) {
          const to = via[i];
          if (to === from) continue;
          const found = await live(
            search(graph, [from], [to], { ...optionsFor(settings, meta, kingdoms, goalAreas, NONE_LIFTED), ...(i === next && !onRoute && gates.length > 0 ? { shortcuts: gates } : {}) }, signal),
          );
          if (!found.ok && found.reason === 'aborted') return;
          // exact steps: once on the route, the next room is one way away or the route no longer exists as saved
          const exactStep = destination.exact === true && (i > next || onRoute);
          if (!found.ok || (exactStep && found.path.hops.length !== 1)) {
            await live(graph.loadTitles([from, to], signal));
            const name = (room: string): string => graph.titleOf(room) ?? room;
            return publish({
              phase: 'unavailable',
              destination,
              reason: 'broken-route',
              message: `“${destination.label}” cannot be followed past step ${i + 1}: there is no ${exactStep ? 'single way' : 'way'} from ${name(from)} to ${name(to)}.`,
            });
          }
          hops.push(...found.path.hops);
          cost += found.cost;
          expanded += found.expanded;
          skips = found.skips;
          from = to;
        }
        return await show({ ok: true, path: { start: startRoom, hops, goal: from }, cost, expanded, skips } as Extract<RouteResult, { ok: true }>, graph);
      }

      const named = await ask(NONE_LIFTED);
      if (named?.found) {
        // the site knows nothing of the player's portals: the areas a way through them could need are added to the ones it names
        const through =
          portals.length > 0 ? areaCorridor(withPortalLinks(index.areaLinks, portals), [location.area.id], goalAreas) : null;
        const areas = new Set([...named.areas, location.area.id, ...goalAreas, ...(through ?? [])]);
        const narrow = createRouteGraph({
          api,
          index,
          signal,
          corridor: areas,
          maxAreasLoaded: areas.size,
          blocked: isBlocked,
          skeleton,
          overlay,
        });
        // a gate that lands outside the areas named cannot be part of the way
        const result = await live(
          searchIn(
            narrow,
            NONE_LIFTED,
            gates.filter((gate) => areas.has(gate.areaId)),
          ),
        );
        if (result.ok) return await show(result, narrow);
        // what was loaded does not agree with the site (published again in between): search as if it had not said
      } else if (named !== null) {
        // no way on the published map: name the option or options that would open one, asking the site only
        const on = LIFT_ORDER.filter((option) => isOn(option, settings, meta, kingdoms));
        const nameOf = (id: string): string[] => index.areas.filter((a) => a.id === id).map((a) => a.name);
        const why = await diagnose(on, async (lifted) => {
          const way = await ask(lifted);
          return way?.found ? way.areas.flatMap(nameOf) : null;
        });
        const nearby = await suggest();
        return publish({ phase: 'no-route', destination, ...why, ...nearby, skips: NOTHING_SKIPPED, ignored });
      }

      const graph = createRouteGraph({
        api,
        index,
        signal,
        // Also after an exit the game refused: a way round that crosses more areas than this margin holds is given up, not searched for. Measured on
        // the map of 2026-12 (docs/shattered-maps/walk-replay.md): most refused exits have a way round of a few moves in the same area, but the one
        // in the forest has a 45-move way round that loads 182 areas, and a goal with no way round loads all 359 reachable ones; the load cap (60)
        // ends both, and a wider corridor only makes the search load the cap before it says so. The fix for that case is the site naming the areas
        // (`route-areas` taking the refused exits), not a wider guess here.
        corridor: corridorFor(index, location.area.id, goalAreas, gates, portals),
        blocked: isBlocked,
        skeleton,
        overlay,
      });
      const run = (lift: ReadonlySet<AvoidOption>): Promise<RouteResult> => searchIn(graph, lift, gates);

      const result = await live(run(NONE_LIFTED));
      if (result.ok) return await show(result, graph);
      if (result.reason === 'aborted') return;
      if (result.reason === 'limit') return publish({ phase: 'limit', destination, expanded: result.expanded });
      if (result.reason === 'start-unmapped') {
        return publish({
          phase: 'unavailable',
          destination,
          reason: 'start-unmapped',
          message: 'This room is not on the published map.',
        });
      }
      if (result.reason === 'error') return publish({ phase: 'error', destination, error: graph.lastError() });

      // no route: lift each option that is on, in turn, then together, and name what gives one
      const on = LIFT_ORDER.filter((option) => isOn(option, settings, meta, kingdoms));
      const why = await diagnose(on, async (lifted) => {
        const again = await live(run(lifted));
        if (!again.ok) return null;
        const way = await live(summarize(again, graph, index, api, signal));
        return way.areaIds.filter((id) => id in way.areaNames).map((id) => way.areaNames[id]);
      });
      const nearby = await suggest();
      publish({ phase: 'no-route', destination, ...why, ...nearby, skips: result.skips, ignored });
    } catch (error) {
      if (error !== STALE) throw error;
    }
  }

  /** Once a search has finished: load the rest of the map into the skeleton, behind the player (never while nobody is listening). */
  function warmAllowed(): boolean {
    const s = deps.settings.get();
    return deps.skeleton?.warm === true && s.warmMap && (s.warmMapMetered || !(deps.metered?.() ?? false));
  }

  function warmSoon(): void {
    if (!warmAllowed() || bound === 0 || facts === null || warmedFor === facts.index.versionId) return;
    const at = currentLocation();
    if (at === null || at.status !== 'located') return;
    const { api, index } = facts;
    warmController ??= new AbortController();
    void skeleton
      .warm({ api, index, from: at.area.id, signal: warmController.signal })
      .then((report) => {
        if (report.complete) warmedFor = index.versionId;
      })
      .catch(() => undefined);
  }

  /** How many arrivals in a row the route has followed without the position being sure (see `onArrival`). */
  let reckoned = 0;
  /** The room the route led the player to through look-alike rooms, while the locator is still unsure (null once it is sure, or the view stops fitting). */
  let reckonedRoom: string | null = null;

  function start(destination: Destination): void {
    reckoned = 0;
    running = compute(destination)
      .catch(() => {
        // a search that fails unexpectedly is an error state, never an unhandled rejection
        publish({ phase: 'error', destination, error: null });
      })
      .finally(warmSoon);
  }

  function onArrival(location: Location, observed?: ObservedRoom): void {
    lastLocation = location;
    // the room the route led to holds only while the view still fits it and the locator is not sure
    if (location.status !== 'located' || location.sure || (reckonedRoom !== null && !location.roomIds.includes(reckonedRoom))) {
      reckonedRoom = null;
    }
    if (!active()) return;
    const destination = deps.destination.get();
    if (destination === null) return;
    // on the route: only the marker moves
    if (state.phase === 'route' && location.status === 'located' && location.sure) {
      reckoned = 0;
      const room = location.roomIds[0];
      if (!destination.via && isGoal(destination, room, location.area.continentId)) return arrive(destination, true, room);
      // forward first: a route may pass a room twice
      const ahead = state.route.rooms.indexOf(room, state.at);
      const at = ahead >= 0 ? ahead : state.route.rooms.indexOf(room);
      if (at >= 0) {
        if (destination.via) {
          passVia(destination, room);
          if (at === state.route.rooms.length - 1) return arrive(destination, true, room);
        }
        return publish({ ...state, at });
      }
      // a typed exit was the next step and a new room came with no compass move: it led somewhere else
      const step = state.route.steps[state.at];
      if (observed?.changed && observed.move == null && step !== undefined && step.dir === null && step.shortcut === null) {
        forDestination(destination);
        failedPortals.add(portalKey(state.route.rooms[state.at], step.command));
      }
    }
    // on the route, in a stretch of rooms that look alike (a forest of one title): the locator cannot be sure which, but the move that was sent
    // is the route's next step and the room that came is one of the rooms that fit the view and includes the route's next room, so the route is
    // followed, not searched again (a search from an unsure room ends the walk with "not sure which room", the failure of 2026-12-26 in an Icewall
    // forest). Bounded, and never for a typed step or a view that came with no move.
    if (state.phase === 'route' && location.status === 'located' && !location.sure) {
      const step = state.route.steps[state.at];
      const next = state.route.rooms[state.at + 1];
      if (
        step !== undefined &&
        next !== undefined &&
        step.dir !== null &&
        step.shortcut === null &&
        observed?.move === step.dir &&
        location.roomIds.includes(next) &&
        reckoned < MAX_RECKONED
      ) {
        reckoned += 1;
        reckonedRoom = next;
        if (destination.via) {
          passVia(destination, next);
          if (state.at + 1 === state.route.rooms.length - 1) return arrive(destination, true, next);
        } else if (isGoal(destination, next, location.area.continentId)) return arrive(destination, true, next);
        return publish({ ...state, at: state.at + 1 });
      }
    }
    // after the look-alike case above (a neighbour that prints the same is taken to be reached): a step was sent and the game printed the room
    // the route stands in again (the view did not change), so the step has not happened: it is queued behind a slow command or held by lag
    // (2026-12-26: "imp" typed between two steps, the move came a second after the walk had ended on an Icewall shore). The route is neither
    // searched again nor followed: the walker waits for the move, and a move that never comes ends the walk by its own timeout.
    if (state.phase === 'route' && location.status === 'located' && !location.sure && observed?.move != null && observed.changed === false) {
      const here = state.route.rooms[state.at];
      if (here !== undefined && location.roomIds.includes(here)) return;
    }
    start(destination);
  }

  function attach(): () => void {
    const stops = [
      deps.position.onPlaced((location, _scope, observed) => onArrival(location, observed)),
      deps.destination.subscribe(() => {
        if (clearing) return;
        const destination = deps.destination.get();
        if (destination === null) publish(IDLE);
        else if (active()) start(destination);
      }),
      deps.settings.subscribe(() => {
        // the player switched the warm-up off: what is loading stops (what is held stays)
        if (!warmAllowed()) {
          warmController?.abort();
          warmController = null;
        }
        const destination = deps.destination.get();
        if (destination !== null && active()) start(destination);
      }),
      ...(deps.gates
        ? [
            deps.gates.subscribe(() => {
              const destination = deps.destination.get();
              if (destination !== null && active()) start(destination);
            }),
          ]
        : []),
      ...(deps.portals
        ? [
            deps.portals.subscribe((changed) => {
              const destination = deps.destination.get();
              if (changed === deps.world && destination !== null && active()) start(destination);
            }),
          ]
        : []),
      ...(deps.layer
        ? [
            deps.layer.subscribe((changed) => {
              if (changed !== deps.world) return;
              // the index held may lack an area the player's new room is in
              facts = null;
              const destination = deps.destination.get();
              if (destination !== null && active()) start(destination);
            }),
          ]
        : []),
      ...(deps.watchWorld
        ? [
            deps.watchWorld(() => {
              lastLocation = null;
              facts = null;
              blockedExits.clear();
              learnedLoaded = false;
              const destination = deps.destination.get();
              if (destination !== null && active()) start(destination);
            }),
          ]
        : []),
    ];
    return () => stops.forEach((stop) => stop());
  }

  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    bind() {
      bound += 1;
      if (bound === 1) {
        // arrivals were not heard while nobody held the service (a quest walk ended, the window was closed): what was remembered
        // is an old room, so the position service, which is always listening, says where the player is
        lastLocation = null;
        release = attach();
        // a destination chosen before anything was listening still gets its route
        const destination = deps.destination.get();
        if (destination !== null && active()) start(destination);
      }
      let done = false;
      return () => {
        if (done) return;
        done = true;
        bound -= 1;
        if (bound === 0) {
          release?.();
          release = null;
          lastLocation = null;
          warmController?.abort();
          warmController = null;
          controller?.abort();
          token += 1;
        }
      };
    },
    whenSettled: () => running,
    shortcutFailed(command) {
      const destination = deps.destination.get();
      if (destination === null) return;
      forDestination(destination);
      failed.set(command, now());
      if (bound > 0 && active()) start(destination);
    },
    portalFailed(from, command) {
      const destination = deps.destination.get();
      if (destination === null) return;
      forDestination(destination);
      failedPortals.add(portalKey(from, command));
      if (bound > 0 && active()) start(destination);
    },
    blockExit(roomId, dir) {
      const key = dir.trim().toLowerCase();
      if (key === '') return;
      const set = blockedExits.get(roomId) ?? new Set<string>();
      set.add(key);
      blockedExits.set(roomId, set);
      void deps.learned?.add(roomId, key);
      deps.findings?.exit('missing', roomId, key, titleHere());
      const destination = deps.destination.get();
      if (destination !== null && bound > 0 && active()) start(destination);
    },
    reportShut(roomId, dir) {
      deps.findings?.exit('shut', roomId, dir, titleHere());
    },
  };
}

function isOn(option: AvoidOption, settings: RouteSettings, meta: AreaMeta | null, kingdoms: string[]): boolean {
  switch (option) {
    case 'dangerous':
      return settings.avoidDangerous && meta !== null && meta.dangerous.size > 0;
    case 'kingdoms':
      return kingdoms.length > 0;
    case 'water':
      return settings.avoidWater;
    case 'oceans':
      return settings.avoidOceans;
    case 'air':
      return settings.avoidAir;
    case 'mazes':
      return settings.avoidMazes;
    case 'locked':
      return !settings.allowLocked;
  }
}

interface SearchOptions {
  avoidSectors: string[];
  avoidAreas: string[];
  avoidSubzoneKinds: SubzoneKind[];
  allowLocked: boolean;
  goalAreas: string[];
}

/** The areas the walk could need, plus those the way on from a gate's landing could need. Null: no limit but the cap. */
function corridorFor(
  index: WorldMapIndex,
  from: string,
  goals: readonly string[],
  gates: readonly Shortcut[],
  portals: readonly OwnPortal[],
): Set<string> | null {
  const links = withPortalLinks(index.areaLinks, portals);
  const walked = areaCorridor(links, [from], goals);
  if (walked === null || gates.length === 0) return walked;
  const landed = areaCorridor(links, [...new Set(gates.map((gate) => gate.areaId))], goals);
  return new Set([...walked, ...(landed ?? [])]);
}

/** What the site is asked. A continent is named as itself; a destination of more rooms than the site takes is asked for as its whole area. */
function routeQuery(from: string, destination: Destination, options: SearchOptions): RouteAreasQuery {
  const { areaId, continentId, roomIds } = destination;
  return {
    from,
    to:
      continentId !== undefined
        ? { continent: continentId }
        : roomIds.length > MAX_ROUTE_TARGETS && areaId !== undefined
          ? { area: areaId }
          : { rooms: roomIds.slice(0, MAX_ROUTE_TARGETS) },
    sectors: options.avoidSectors,
    kinds: options.avoidSubzoneKinds,
    avoidAreas: options.avoidAreas,
    locked: options.allowLocked,
  };
}

/** The search options for these settings, with one option lifted when asked. */
function optionsFor(
  settings: RouteSettings,
  meta: AreaMeta | null,
  kingdoms: string[],
  goalAreas: string[],
  lift: ReadonlySet<AvoidOption>,
): SearchOptions {
  const sectors = avoidedSectors({
    ...settings,
    avoidWater: settings.avoidWater && !lift.has('water'),
    avoidOceans: settings.avoidOceans && !lift.has('oceans'),
    avoidAir: settings.avoidAir && !lift.has('air'),
  });
  const avoidAreas = [
    ...(settings.avoidDangerous && meta !== null && !lift.has('dangerous') ? [...meta.dangerous] : []),
    ...(!lift.has('kingdoms') ? kingdoms : []),
  ];
  return {
    avoidSectors: sectors,
    avoidAreas,
    avoidSubzoneKinds: lift.has('mazes') ? [] : avoidedSubzoneKinds(settings),
    allowLocked: settings.allowLocked || lift.has('locked'),
    goalAreas,
  };
}
