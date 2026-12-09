// apps/game-client/src/features/worldmap/api.ts
//
// Client of the C# site's world-map API (GET /api/world-map/index|area/{id}|search|room/{id}|room/{id}/look and GET /api/health). Production feature: it reads only the
// audited layer the site publishes. See docs/shattered-maps/world-map-api.md for the routes and docs/shattered-maps/surfaces.md for the pane.
//
// Rules: every call takes an AbortSignal and a cancelled call answers { kind: 'aborted' } (never an error the UI would show); a network
// failure is { kind: 'offline' }; the site's own { error } text is kept for http failures; a body that is not the documented shape is
// { kind: 'invalid' }. Whole areas are kept in memory. Revalidation by ETag is the BROWSER's job (a plain GET: no custom request header, so
// no CORS preflight, and the ETag header is not readable cross-origin anyway); this client adds the one thing the browser cannot know:
// /api/health says whether the site was restarted since it was last asked (at most every `freshnessMs`), and if so the memory is dropped
// and each URL is fetched once with cache: 'reload', past the browser's five-minute copy.

import {
  DIRECTIONS,
  type AreaLink,
  type BeyondRoom,
  type Link,
  type MapFile,
  type Room,
} from '@shatteredarchive/shattered-maps-core';

export interface WorldMapIndex {
  available: boolean;
  versionId: string;
  publishedAt?: string;
  credits: string[];
  continents: { id: string; name: string; areas: number; rooms: number }[];
  areas: { id: string; name: string; continentId: string; rooms: number; placement?: Placement | null }[];
  /** The exits between areas, for the continent picture. */
  areaLinks?: AreaLink[];
}

/** Where an area's box sits in its continent's picture, in cells. */
export interface Placement {
  x: number;
  y: number;
  w?: number;
  h?: number;
}

export interface SearchHit {
  roomId: string;
  title: string;
  areaId: string;
  areaName: string;
  subzoneId: string;
}

/** Which area a room is in (GET /api/world-map/room/{id}): how an exit that leaves the area is followed. */
export interface RoomArea {
  roomId: string;
  areaId: string;
  areaName: string;
}

/** What a room looks like (GET /api/world-map/room/{id}/look). The raw texts may carry the game's colour codes. */
export interface RoomLook {
  roomId: string;
  title: string;
  rawTitle?: string;
  rawDescription?: string;
  exitsLine?: string;
  /** `observed`: as the game printed it. `map`: the map's plain text. `mine`: a room the player added themselves (answered on this device). */
  source: 'observed' | 'map' | 'mine';
}

export interface SearchResult {
  versionId: string;
  q: string;
  total: number;
  results: SearchHit[];
  /** The offset of the next page; null (or absent) on the last one. */
  nextOffset?: number | null;
}

/** One row of GET /api/world-map/area-links: the DSL's own area id joined to the map area that shows it. */
export interface AreaMapLink {
  /** The DSL area id the agent API speaks of. */
  areaId: string;
  mapAreaId: string;
  mapAreaName?: string;
}

/** A creature a gate, portal or nexus can be cast at, as the agent API lists it for an area. */
export interface AgentGatepost {
  name: string;
  recommendedLevel?: number;
  notes?: string;
}

/** What a route needs of one area of GET /api/agent/areas: its flags (`IsKingdom`, `IsDangerous`, ...) and its gateposts. */
export interface AgentArea {
  id: string;
  name: string;
  flags: string[];
  gateposts: AgentGatepost[];
}

export interface AgentAreas {
  /** How many areas the site holds; more than `areas` when an entry was damaged or a page was cut. */
  total: number;
  areas: AgentArea[];
}

/** One whole area, its pages joined: a map file the shared slicer understands. */
export interface LoadedArea {
  id: string;
  name: string;
  continentId: string;
  versionId: string;
  credits: string[];
  map: MapFile;
  /** The rooms past the exits that leave the area; absent from a site or a source that does not say. */
  beyond?: BeyondRoom[];
}

export type ApiError =
  | { kind: 'offline' }
  | { kind: 'http'; status: number; message: string }
  | { kind: 'invalid' }
  | { kind: 'aborted' };

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };

export interface WorldMapApiOptions {
  baseUrl: string;
  /** The route the map is served under (default `/api/world-map`, the DSL's). Only a local-only world module gives another one. */
  mapPrefix?: string;
  fetchFn?: typeof fetch;
  /** How often /api/health is asked to notice a redeploy. Default 5 minutes. */
  freshnessMs?: number;
  now?: () => number;
}

/** The most destination rooms one question to GET /route-areas may name (WorldMapApi.MaxRouteTargets on the site). */
export const MAX_ROUTE_TARGETS = 200;

/** What the site is asked about a route: where from, where to, and what it must go round. */
export interface RouteAreasQuery {
  from: string;
  to: { rooms: readonly string[] } | { area: string };
  sectors: readonly string[];
  kinds: readonly string[];
  avoidAreas: readonly string[];
  locked: boolean;
  /** Where the character’s recorded gates land: the site may start the way there instead. */
  via?: string[];
}

/** `found`: the published map has a way; `areas` are the ones its cheapest way passes through. */
export interface RouteAreas {
  found: boolean;
  areas: string[];
}

export interface WorldMapApi {
  getIndex(signal: AbortSignal): Promise<ApiResult<WorldMapIndex>>;
  getArea(areaId: string, signal: AbortSignal): Promise<ApiResult<LoadedArea>>;
  /** One page of at most 100 matches, from `offset`. */
  search(q: string, signal: AbortSignal, offset?: number): Promise<ApiResult<SearchResult>>;
  /** The area a room belongs to; an http 404 when the map has no such room. */
  getRoomArea(roomId: string, signal: AbortSignal): Promise<ApiResult<RoomArea>>;
  /** The room's text. Never kept here: what play has seen changes without the map being published again. */
  getLook(roomId: string, signal: AbortSignal): Promise<ApiResult<RoomLook>>;
  /** Drops cached answers when the site restarted since the last look. Cheap; safe to call before every use. */
  checkFresh(signal: AbortSignal): Promise<void>;
  /** The DSL area ids joined to map areas (GET /area-links). Absent on an api that was not built to route. */
  getAreaLinks?(signal: AbortSignal): Promise<ApiResult<AreaMapLink[]>>;
  /** Kingdom and danger flags and gateposts per DSL area (GET /api/agent/areas). The DSL site only: another world answers http 404. */
  getAreaMeta?(signal: AbortSignal): Promise<ApiResult<AgentAreas>>;
  /** Which areas the cheapest route crosses (GET /route-areas), so only those are loaded. An http 404 from a site without the route. */
  getRouteAreas?(query: RouteAreasQuery, signal: AbortSignal): Promise<ApiResult<RouteAreas>>;
}

const PAGE = 300;
const MAX_PAGES = 400; // 120,000 rooms: far above the schema's cap; stops a server that never ends its paging
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);

const finiteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A box the renderer can draw, else null: the area is then named under the picture instead of failing it. */
function asPlacement(v: unknown): Placement | null {
  if (!isObject(v) || !finiteNumber(v.x) || !finiteNumber(v.y)) return null;
  return {
    x: v.x,
    y: v.y,
    ...(finiteNumber(v.w) && v.w > 0 ? { w: v.w } : {}),
    ...(finiteNumber(v.h) && v.h > 0 ? { h: v.h } : {}),
  };
}

/** The exits between areas only decorate the continent picture, so an entry that is not as documented is left out. */
function asAreaLinks(v: unknown): AreaLink[] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (l) => isObject(l) && isString(l.from) && isString(l.to) && isDirection(l.dir) && finiteNumber(l.count),
  ) as AreaLink[];
}

function asIndex(v: unknown): WorldMapIndex | null {
  if (!isObject(v) || typeof v.available !== 'boolean' || !isString(v.versionId)) return null;
  const continents = Array.isArray(v.continents) ? v.continents : [];
  const areas = Array.isArray(v.areas) ? v.areas : [];
  const okContinents = continents.every(
    (c) =>
      isObject(c) && isString(c.id) && isString(c.name) && typeof c.areas === 'number' && typeof c.rooms === 'number',
  );
  const okAreas = areas.every(
    (a) => isObject(a) && isString(a.id) && isString(a.name) && isString(a.continentId) && typeof a.rooms === 'number',
  );
  if (!okContinents || !okAreas) return null;
  return {
    available: v.available,
    versionId: v.versionId,
    publishedAt: isString(v.publishedAt) ? v.publishedAt : undefined,
    credits: isStringArray(v.credits) ? v.credits : [],
    continents: continents as WorldMapIndex['continents'],
    areas: (areas as WorldMapIndex['areas']).map((a) => ({ ...a, placement: asPlacement(a.placement) })),
    areaLinks: asAreaLinks(v.areaLinks),
  };
}

interface AreaPage {
  versionId: string;
  area: {
    id: string;
    name: string;
    continentId: string;
    placement: unknown;
    subzones: { id: string; name: string; kind: string; rooms: Room[] }[];
  };
  links: Link[];
  nextOffset: number | null;
  credits: string[];
  beyond: BeyondRoom[];
}

const isDirection = (v: unknown): boolean => (DIRECTIONS as readonly unknown[]).includes(v);

/** The page's rooms past the edge. They only decorate the picture, so an entry that is not as documented is left out, not an error. */
function asBeyond(v: unknown): BeyondRoom[] {
  if (!Array.isArray(v)) return [];
  const rooms: BeyondRoom[] = [];
  for (const r of v) {
    if (!isObject(r) || !isString(r.id) || !isString(r.title) || !isString(r.areaName)) continue;
    const next = Array.isArray(r.next) ? r.next : [];
    rooms.push({
      id: r.id,
      title: r.title,
      areaName: r.areaName,
      ...(isString(r.continentName) ? { continentName: r.continentName } : {}),
      next: next.filter((n) => isObject(n) && isDirection(n.dir) && isString(n.title)) as BeyondRoom['next'],
    });
  }
  return rooms;
}

function asLook(v: unknown, wanted: string): RoomLook | null {
  if (!isObject(v) || v.roomId !== wanted || !isString(v.title)) return null;
  if (v.source !== 'observed' && v.source !== 'map') return null;
  return {
    roomId: wanted,
    title: v.title,
    ...(isString(v.rawTitle) ? { rawTitle: v.rawTitle } : {}),
    ...(isString(v.rawDescription) ? { rawDescription: v.rawDescription } : {}),
    ...(isString(v.exitsLine) ? { exitsLine: v.exitsLine } : {}),
    source: v.source,
  };
}

function asAreaPage(v: unknown): AreaPage | null {
  if (!isObject(v) || !isString(v.versionId) || !isObject(v.area) || !Array.isArray(v.links)) return null;
  const area = v.area;
  if (!isString(area.id) || !isString(area.name) || !isString(area.continentId) || !Array.isArray(area.subzones))
    return null;
  const subzonesOk = area.subzones.every(
    (s) =>
      isObject(s) &&
      isString(s.id) &&
      isString(s.name) &&
      isString(s.kind) &&
      Array.isArray(s.rooms) &&
      s.rooms.every((r) => isObject(r) && isString(r.id)),
  );
  const next = v.nextOffset;
  if (!subzonesOk || !(next === null || (typeof next === 'number' && Number.isInteger(next) && next > 0))) return null;
  return {
    versionId: v.versionId,
    area: area as AreaPage['area'],
    links: v.links as Link[],
    nextOffset: next,
    credits: isStringArray(v.credits) ? v.credits : [],
    beyond: asBeyond(v.beyond),
  };
}

const ROOM_ID = /^[a-z0-9][a-z0-9._:-]{0,63}$/;

function asRoomArea(v: unknown, wanted: string): RoomArea | null {
  if (!isObject(v) || v.roomId !== wanted || !isString(v.areaId) || !isString(v.areaName) || !ID.test(v.areaId))
    return null;
  return { roomId: wanted, areaId: v.areaId, areaName: v.areaName };
}

function asSearch(v: unknown): SearchResult | null {
  if (
    !isObject(v) ||
    !isString(v.versionId) ||
    !isString(v.q) ||
    typeof v.total !== 'number' ||
    !Array.isArray(v.results)
  )
    return null;
  const ok = v.results.every(
    (r) =>
      isObject(r) &&
      isString(r.roomId) &&
      isString(r.title) &&
      isString(r.areaId) &&
      isString(r.areaName) &&
      isString(r.subzoneId),
  );
  if (!ok) return null;
  const next =
    typeof v.nextOffset === 'number' && Number.isInteger(v.nextOffset) && v.nextOffset > 0 ? v.nextOffset : null;
  return { versionId: v.versionId, q: v.q, total: v.total, results: v.results as SearchHit[], nextOffset: next };
}

const MAX_AGENT_PAGES = 20;
const AGENT_PAGE = 500;
const MAX_GATEPOSTS = 64;

/** A row that does not say which map area it is for is left out: it cannot be used, and it must not spoil the others. */
function asAreaMapLinks(v: unknown): AreaMapLink[] | null {
  if (!isObject(v) || !Array.isArray(v.links)) return null;
  const rows: AreaMapLink[] = [];
  for (const r of v.links) {
    if (!isObject(r) || !isString(r.areaId) || !isString(r.mapAreaId) || !ID.test(r.mapAreaId)) continue;
    rows.push({
      areaId: r.areaId,
      mapAreaId: r.mapAreaId,
      ...(isString(r.mapAreaName) ? { mapAreaName: r.mapAreaName } : {}),
    });
  }
  return rows;
}

function asGatepost(v: unknown): AgentGatepost | null {
  if (!isObject(v) || !isString(v.name) || v.name.trim() === '') return null;
  return {
    name: v.name,
    ...(finiteNumber(v.recommendedLevel) ? { recommendedLevel: v.recommendedLevel } : {}),
    ...(isString(v.notes) ? { notes: v.notes.slice(0, 300) } : {}),
  };
}

/** One page of the agent's areas: a damaged entry is dropped, a damaged page is null. */
function asAgentPage(v: unknown): { total: number; areas: AgentArea[]; nextOffset: number | null } | null {
  if (!isObject(v) || !Array.isArray(v.areas)) return null;
  const areas: AgentArea[] = [];
  for (const a of v.areas) {
    if (!isObject(a) || !isString(a.id) || !isString(a.name)) continue;
    const gateposts = Array.isArray(a.gateposts)
      ? a.gateposts
          .slice(0, MAX_GATEPOSTS)
          .map(asGatepost)
          .filter((g): g is AgentGatepost => g !== null)
      : [];
    areas.push({ id: a.id, name: a.name, flags: isStringArray(a.flags) ? a.flags : [], gateposts });
  }
  const next =
    typeof v.nextOffset === 'number' && Number.isInteger(v.nextOffset) && v.nextOffset > 0 ? v.nextOffset : null;
  return { total: finiteNumber(v.total) ? v.total : areas.length, areas, nextOffset: next };
}

export function createWorldMapApi(options: WorldMapApiOptions): WorldMapApi {
  const base = options.baseUrl.replace(/\/+$/, '');
  const prefix = options.mapPrefix ?? '/api/world-map';
  const doFetch = options.fetchFn ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const now = options.now ?? Date.now;
  const freshnessMs = options.freshnessMs ?? 5 * 60 * 1000;

  const areas = new Map<string, LoadedArea>();
  const roomAreas = new Map<string, RoomArea>();
  let areaLinks: AreaMapLink[] | null = null;
  let areaMeta: AgentAreas | null = null;
  /** Bumped when the site restarted; a URL is fetched past the browser cache once per generation. */
  let generation = 0;
  const fetchedIn = new Map<string, number>();
  let startedAt: string | null = null;
  let lastHealthAt = Number.NEGATIVE_INFINITY;

  async function get(path: string, signal: AbortSignal): Promise<ApiResult<unknown>> {
    const url = `${base}${path}`;
    const reload = generation > 0 && fetchedIn.get(url) !== generation;
    let response: Response;
    try {
      response = await doFetch(url, {
        headers: { Accept: 'application/json' },
        signal,
        ...(reload ? { cache: 'reload' as RequestCache } : {}),
      });
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError'))
        return { ok: false, error: { kind: 'aborted' } };
      return { ok: false, error: { kind: 'offline' } };
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === 'AbortError'))
        return { ok: false, error: { kind: 'aborted' } };
      body = null;
    }
    if (!response.ok) {
      const message =
        isObject(body) && isString(body.error) ? body.error.slice(0, 200) : `The server answered ${response.status}.`;
      return { ok: false, error: { kind: 'http', status: response.status, message } };
    }
    if (body === null) return { ok: false, error: { kind: 'invalid' } };
    fetchedIn.set(url, generation);
    return { ok: true, value: body };
  }

  async function checkFresh(signal: AbortSignal): Promise<void> {
    if (now() - lastHealthAt < freshnessMs) return;
    lastHealthAt = now();
    let response: Response;
    try {
      response = await doFetch(`${base}/api/health`, {
        headers: { Accept: 'application/json' },
        signal,
        cache: 'no-store',
      });
    } catch {
      return; // health unreachable: keep what is cached, the next real call reports the failure
    }
    if (!response.ok) return;
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return;
    }
    const started = isObject(body) && isString(body.startedAt) ? body.startedAt : null;
    if (started === null) return;
    if (startedAt !== null && started !== startedAt) {
      generation += 1;
      areas.clear();
      roomAreas.clear();
      areaLinks = null;
      areaMeta = null;
    }
    startedAt = started;
  }

  return {
    checkFresh,

    async getIndex(signal) {
      const r = await get(`${prefix}/index`, signal);
      if (!r.ok) return r;
      const index = asIndex(r.value);
      return index ? { ok: true, value: index } : { ok: false, error: { kind: 'invalid' } };
    },

    async search(q, signal, offset = 0) {
      const from = offset > 0 ? `&offset=${offset}` : '';
      const r = await get(`${prefix}/search?q=${encodeURIComponent(q)}&limit=100${from}`, signal);
      if (!r.ok) return r;
      const result = asSearch(r.value);
      return result ? { ok: true, value: result } : { ok: false, error: { kind: 'invalid' } };
    },

    async getRoomArea(roomId, signal) {
      if (!ROOM_ID.test(roomId)) return { ok: false, error: { kind: 'invalid' } };
      const known = roomAreas.get(roomId);
      if (known) return { ok: true, value: known };
      const r = await get(`${prefix}/room/${encodeURIComponent(roomId)}`, signal);
      if (!r.ok) return r;
      const found = asRoomArea(r.value, roomId);
      if (!found) return { ok: false, error: { kind: 'invalid' } };
      roomAreas.set(roomId, found);
      return { ok: true, value: found };
    },

    async getAreaLinks(signal) {
      if (areaLinks) return { ok: true, value: areaLinks };
      const r = await get(`${prefix}/area-links`, signal);
      if (!r.ok) return r;
      const rows = asAreaMapLinks(r.value);
      if (!rows) return { ok: false, error: { kind: 'invalid' } };
      areaLinks = rows;
      return { ok: true, value: rows };
    },

    // never kept: the question carries where the player is and the options in force
    async getRouteAreas(query, signal) {
      const list = (name: string, values: readonly string[]): string =>
        values.length > 0 ? `&${name}=${values.map(encodeURIComponent).join(',')}` : '';
      const to = 'area' in query.to ? `&toArea=${encodeURIComponent(query.to.area)}` : list('to', query.to.rooms);
      const avoid = list('sectors', query.sectors) + list('kinds', query.kinds) + list('avoid', query.avoidAreas);
      const via = list('via', query.via ?? []);
      const r = await get(
        `${prefix}/route-areas?from=${encodeURIComponent(query.from)}${to}${avoid}${query.locked ? '&locked=true' : ''}${via}`,
        signal,
      );
      if (!r.ok) return r;
      const body = r.value;
      return isObject(body) && typeof body.found === 'boolean' && isStringArray(body.areas)
        ? { ok: true, value: { found: body.found, areas: body.areas.filter((id) => ID.test(id)) } }
        : { ok: false, error: { kind: 'invalid' } };
    },

    async getAreaMeta(signal) {
      if (areaMeta) return { ok: true, value: areaMeta };
      // the agent routes belong to the DSL site: another world's prefix has none
      if (prefix !== '/api/world-map')
        return { ok: false, error: { kind: 'http', status: 404, message: 'This world has no area facts.' } };
      const found: AgentArea[] = [];
      let total = 0;
      let offset = 0;
      for (let page = 0; page < MAX_AGENT_PAGES; page += 1) {
        const from = offset > 0 ? `&offset=${offset}` : '';
        const r = await get(`/api/agent/areas?limit=${AGENT_PAGE}${from}`, signal);
        if (!r.ok) return r;
        const body = asAgentPage(r.value);
        if (!body) return { ok: false, error: { kind: 'invalid' } };
        found.push(...body.areas);
        total = body.total;
        if (body.nextOffset === null || body.areas.length === 0) break;
        offset = body.nextOffset;
      }
      areaMeta = { total, areas: found };
      return { ok: true, value: areaMeta };
    },

    async getLook(roomId, signal) {
      if (!ROOM_ID.test(roomId)) return { ok: false, error: { kind: 'invalid' } };
      const r = await get(`${prefix}/room/${encodeURIComponent(roomId)}/look`, signal);
      if (!r.ok) return r;
      const look = asLook(r.value, roomId);
      return look ? { ok: true, value: look } : { ok: false, error: { kind: 'invalid' } };
    },

    async getArea(areaId, signal) {
      if (!ID.test(areaId) || areaId.length > 64) return { ok: false, error: { kind: 'invalid' } };
      const known = areas.get(areaId);
      if (known) return { ok: true, value: known };
      const subzones: { id: string; name: string; kind: string; rooms: Room[] }[] = [];
      const byId = new Map<string, (typeof subzones)[number]>();
      const links: Link[] = [];
      const beyond = new Map<string, BeyondRoom>();
      let head: AreaPage | null = null;
      let offset = 0;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const r = await get(`${prefix}/area/${encodeURIComponent(areaId)}?limit=${PAGE}&offset=${offset}`, signal);
        if (!r.ok) return r;
        const body = asAreaPage(r.value);
        if (!body || body.area.id !== areaId || (head && body.versionId !== head.versionId))
          return { ok: false, error: { kind: 'invalid' } };
        head ??= body;
        for (const sz of body.area.subzones) {
          let into = byId.get(sz.id);
          if (!into) {
            into = { id: sz.id, name: sz.name, kind: sz.kind, rooms: [] };
            byId.set(sz.id, into);
            subzones.push(into);
          }
          into.rooms.push(...sz.rooms);
        }
        links.push(...body.links);
        for (const room of body.beyond) beyond.set(room.id, room);
        if (body.nextOffset === null) {
          const map = {
            version: 1,
            continents: [
              {
                id: head.area.continentId,
                name: head.area.continentId,
                areas: [{ id: head.area.id, name: head.area.name, placement: head.area.placement, subzones }],
              },
            ],
            links,
          } as unknown as MapFile;
          const loaded: LoadedArea = {
            id: head.area.id,
            name: head.area.name,
            continentId: head.area.continentId,
            versionId: head.versionId,
            credits: head.credits,
            map,
            beyond: [...beyond.values()],
          };
          areas.set(areaId, loaded);
          return { ok: true, value: loaded };
        }
        if (body.nextOffset <= offset) return { ok: false, error: { kind: 'invalid' } }; // a server that does not move forward
        offset = body.nextOffset;
      }
      return { ok: false, error: { kind: 'invalid' } };
    },
  };
}
