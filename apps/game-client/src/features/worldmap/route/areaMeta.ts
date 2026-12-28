// apps/game-client/src/features/worldmap/route/areaMeta.ts
//
// What the site says about an area beyond its rooms: whether it is a kingdom, whether it is dangerous, and which creatures a gate, portal or
// nexus can be cast at. The agent API speaks of the DSL's own area ids; the map speaks of map area ids; /area-links joins the two. An area with
// no map area is counted and left out (12 of the 13 kingdoms are on the map today). A site without the agent routes, or a world that has none,
// answers `unavailable`: routing still works, and the screens that need these facts say so.

import type { AgentGatepost, AgentGateRules, ApiError, AreaMapLink, WorldMapApi } from '../api';

const KINGDOM = 'IsKingdom';
const DANGEROUS = 'IsDangerous';

export interface AreaMeta {
  /** Kingdoms that have a map area, by map area id. */
  kingdoms: { mapAreaId: string; name: string }[];
  /** Kingdoms the agent API lists that no map area shows. */
  unmappedKingdoms: number;
  /** Map area ids of dangerous areas. */
  dangerous: ReadonlySet<string>;
  /** Agent areas with no map area. */
  unmappedAreas: number;
  /** The gateposts listed for a map area; empty when it has none. */
  gatepostsOf(mapAreaId: string): readonly AgentGatepost[];
  /** Map area ids that list at least one gatepost. */
  gatepostAreas: ReadonlySet<string>;
  /** What was seen of gates to a map area's gateposts; undefined when the site says nothing of it. */
  gateRulesOf(mapAreaId: string): AgentGateRules | undefined;
}

export type AreaMetaState =
  | { status: 'ready'; meta: AreaMeta }
  /** The site or the world has no such facts. Not an error: the route works without them. */
  | { status: 'unavailable'; reason: 'no-agent-api' | 'no-area-links' }
  | { status: 'error'; error: ApiError };

export interface AgentAreaInput {
  id: string;
  name: string;
  flags: readonly string[];
  gateposts: readonly AgentGatepost[];
  gateRules?: AgentGateRules;
}

/** Joins the agent's areas to map areas through the area-links rows. The first row of an area id wins. */
export function joinAreaMeta(links: readonly AreaMapLink[], agentAreas: readonly AgentAreaInput[]): AreaMeta {
  const mapOf = new Map<string, AreaMapLink>();
  for (const row of links) if (!mapOf.has(row.areaId)) mapOf.set(row.areaId, row);

  const kingdoms = new Map<string, string>();
  const dangerous = new Set<string>();
  const posts = new Map<string, AgentGatepost[]>();
  const rules = new Map<string, AgentGateRules>();
  let unmappedKingdoms = 0;
  let unmappedAreas = 0;

  for (const area of agentAreas) {
    const row = mapOf.get(area.id);
    const isKingdom = area.flags.includes(KINGDOM);
    if (!row) {
      unmappedAreas += 1;
      if (isKingdom) unmappedKingdoms += 1;
      continue;
    }
    if (isKingdom && !kingdoms.has(row.mapAreaId)) kingdoms.set(row.mapAreaId, row.mapAreaName ?? area.name);
    if (area.flags.includes(DANGEROUS)) dangerous.add(row.mapAreaId);
    if (area.gateRules && !rules.has(row.mapAreaId)) rules.set(row.mapAreaId, area.gateRules);
    if (area.gateposts.length > 0) {
      const list = posts.get(row.mapAreaId) ?? [];
      for (const post of area.gateposts) if (!list.some((p) => p.name === post.name)) list.push(post);
      posts.set(row.mapAreaId, list);
    }
  }

  return {
    kingdoms: [...kingdoms]
      .map(([mapAreaId, name]) => ({ mapAreaId, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    unmappedKingdoms,
    dangerous,
    unmappedAreas,
    gatepostsOf: (mapAreaId) => posts.get(mapAreaId) ?? [],
    gatepostAreas: new Set(posts.keys()),
    gateRulesOf: (mapAreaId) => rules.get(mapAreaId),
  };
}

function unavailable(error: ApiError): boolean {
  return error.kind === 'http' && error.status === 404;
}

/** Reads both answers and joins them. Never throws; every failure is a state. */
export async function loadAreaMeta(api: WorldMapApi, signal: AbortSignal): Promise<AreaMetaState> {
  if (!api.getAreaLinks || !api.getAreaMeta) return { status: 'unavailable', reason: 'no-agent-api' };
  const agent = await api.getAreaMeta(signal);
  if (!agent.ok) {
    return unavailable(agent.error)
      ? { status: 'unavailable', reason: 'no-agent-api' }
      : { status: 'error', error: agent.error };
  }
  const links = await api.getAreaLinks(signal);
  if (!links.ok) {
    return unavailable(links.error)
      ? { status: 'unavailable', reason: 'no-area-links' }
      : { status: 'error', error: links.error };
  }
  return { status: 'ready', meta: joinAreaMeta(links.value, agent.value.areas) };
}
