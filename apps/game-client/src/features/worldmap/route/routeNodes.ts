// apps/game-client/src/features/worldmap/route/routeNodes.ts
//
// One room of a loaded area as the route search sees it: the same RouteNode whether the graph just loaded the area page or the route skeleton
// kept it from an earlier look. One builder, so a kept room and a freshly loaded room can never disagree about their exits.

import { buildIndex, type MapIndex, type RouteEdge, type RouteNode, type TypedLink } from '@shatteredarchive/shattered-maps-core';
import type { LoadedArea } from '../api';

/** An area page indexed for the search: its rooms by id, its exits by room, and the typed exits ("enter tempest") by the room they start in. */
export interface IndexedArea {
  area: LoadedArea;
  index: MapIndex;
  typedFrom: Map<string, TypedLink[]>;
}

export function indexArea(area: LoadedArea): IndexedArea {
  const typedFrom = new Map<string, TypedLink[]>();
  for (const t of area.map.typedLinks ?? []) {
    const list = typedFrom.get(t.from);
    if (list) list.push(t);
    else typedFrom.set(t.from, [t]);
  }
  return { area, index: buildIndex(area.map), typedFrom };
}

type FoundRoom = NonNullable<ReturnType<MapIndex['rooms']['get']>>;

/** The room as a search node, with every exit the map has (a refused exit is left out by the graph, not here). Undefined for a room the area lacks. */
export function nodeOf(indexed: IndexedArea, roomId: string): RouteNode | undefined {
  const at = indexed.index.rooms.get(roomId);
  return at ? nodeFrom(indexed, roomId, at) : undefined;
}

/** Every room of the area as a search node. */
export function nodesOf(indexed: IndexedArea): RouteNode[] {
  return [...indexed.index.rooms].map(([roomId, at]) => nodeFrom(indexed, roomId, at));
}

function nodeFrom(indexed: IndexedArea, roomId: string, at: FoundRoom): RouteNode {
  const edges: RouteEdge[] = [];
  for (const link of indexed.index.linksFrom.get(roomId) ?? []) {
    // a link with no target cannot be walked; the others keep their state so the search can refuse the ones the map is unsure of
    if (link.to === null) continue;
    edges.push({
      to: link.to,
      dir: link.dir,
      kind: 'exit',
      state: link.state,
      ...(link.door ? { door: link.door } : {}),
    });
  }
  // a typed exit is an edge of its own room that sends its command; one the map does not know the target of cannot be walked
  for (const typed of indexed.typedFrom.get(roomId) ?? []) {
    if (typed.to === null) continue;
    edges.push({ to: typed.to, dir: null, kind: 'typed', command: typed.command, state: typed.state });
  }
  const z = at.room.coords?.z;
  return {
    id: roomId,
    areaId: indexed.area.id,
    edges,
    ...(at.room.sector ? { sector: at.room.sector } : {}),
    // buildIndex records the kind of every subzone it indexes a room under, so a found room always has one
    subzoneKind: indexed.index.subzoneKinds.get(at.subzoneId),
    ...(z !== undefined ? { z } : {}),
  };
}

/** The same node without the exits `blocked` names (a way the game has shown not to exist); the node itself when none is named. */
export function withoutBlocked(
  node: RouteNode,
  blocked: ((roomId: string, dir: string) => boolean) | undefined,
): RouteNode {
  if (!blocked) return node;
  const edges = node.edges.filter((edge) => !(edge.kind === 'exit' && edge.dir && blocked(node.id, String(edge.dir))));
  return edges.length === node.edges.length ? node : { ...node, edges };
}
