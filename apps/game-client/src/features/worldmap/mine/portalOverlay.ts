// apps/game-client/src/features/worldmap/mine/portalOverlay.ts
//
// The player's own portals as the route search sees them: laid over each room when it is read, never written into a page or the route skeleton, so an
// added or removed portal counts from the next search whatever is cached. The player's own portal replaces a published one with the same command.

import type { AreaLink, RouteEdge, RouteNode } from '@shatteredarchive/shattered-maps-core';
import type { WorldMapIndex } from '../api';
import type { OwnPortal } from './portalStore';

/** The portals that lead to an area the map (with the player's own rooms) has: the others cannot be routed through until the player fixes them. */
export function usablePortals(portals: readonly OwnPortal[], index: WorldMapIndex): OwnPortal[] {
  const areas = new Set(index.areas.map((a) => a.id));
  return portals.filter((p) => areas.has(p.toAreaId));
}

/** A function giving a room its portals' exits; a room with none comes back as it was. */
export function portalOverlay(portals: readonly OwnPortal[]): (node: RouteNode) => RouteNode {
  const from = new Map<string, OwnPortal[]>();
  for (const portal of portals) from.set(portal.from, [...(from.get(portal.from) ?? []), portal]);
  return (node) => {
    const own = from.get(node.id);
    if (!own) return node;
    const commands = new Set(own.map((p) => p.command));
    const kept = node.edges.filter((e) => !(e.kind === 'typed' && e.command !== undefined && commands.has(e.command)));
    const added: RouteEdge[] = own.map((p) => ({ to: p.to, dir: null, kind: 'typed', command: p.command, state: 'confirmed' }));
    return { ...node, edges: [...kept, ...added] };
  };
}

/** How a portal that did not work is remembered: the room it was taken from and its command. */
export const portalKey = (from: string, command: string): string => `${from}|${command}`;

/** Leaves out the typed exits that did not work, the map's own as well as the player's. */
export function withoutFailedPortals(
  shape: (node: RouteNode) => RouteNode,
  failed: ReadonlySet<string>,
): (node: RouteNode) => RouteNode {
  if (failed.size === 0) return shape;
  return (node) => {
    const shaped = shape(node);
    const edges = shaped.edges.filter((e) => !(e.kind === 'typed' && failed.has(portalKey(shaped.id, String(e.command)))));
    return edges.length === shaped.edges.length ? shaped : { ...shaped, edges };
  };
}

/** The index's exits between areas with one more for each portal, for working out which areas a route could need. Undefined when the index has none. */
export function withPortalLinks(
  areaLinks: readonly AreaLink[] | undefined,
  portals: readonly OwnPortal[],
): readonly AreaLink[] | undefined {
  if (!areaLinks || portals.length === 0) return areaLinks;
  // the direction is not read when areas are counted: a portal has none
  return [...areaLinks, ...portals.map((p): AreaLink => ({ from: p.fromAreaId, to: p.toAreaId, dir: 'N', count: 1 }))];
}
