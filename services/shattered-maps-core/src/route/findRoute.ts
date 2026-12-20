/**
 * The cheapest way between rooms of a `RouteGraph`: Dijkstra on a binary heap, lazy (a room is asked for only when it is the cheapest one
 * not yet settled), with several start rooms and several goal rooms, avoid rules, door costs and a cap on how many rooms may be expanded.
 *
 * What it never does: cross a link the map is unsure of (`unknown-target`, `conflict`; MAPID-06), use a shortcut that does not leave a start
 * room (MAPID-07), or treat a missing sector or subzone kind as one an avoid rule matches (unknown is neutral). The start rooms are exempt
 * from the avoid rules, and so are the sector, subzone kind and area they stand in (a player in the water must be able to swim out), and the
 * goal rooms and the areas the caller names for them (a goal in a kingdom the player avoids is still reachable; the route avoids crossing
 * the rest of it).
 *
 * A goal is a listed room, or any room of an area in `goalWithin`. The second kind has to be read before it is known to be a goal, so at the
 * expansion cap it gives `limit` where a listed goal would still be found. The search ends in the first one it reaches and never crosses such an area.
 */

import { ROUTE_LIMITS } from './graph.js';
import type {
  RouteEdge,
  RouteGraph,
  RouteHop,
  RouteNode,
  RouteOptions,
  RouteResult,
  RouteSignal,
  RouteSkips,
} from './graph.js';

interface HeapItem {
  cost: number;
  seq: number;
  id: string;
}

/** A binary min-heap on (cost, insertion order), so equal costs settle in the order they were found and the result is deterministic. */
class Heap {
  private readonly items: HeapItem[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: HeapItem): void {
    const items = this.items;
    items.push(item);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!Heap.before(items[i], items[parent])) break;
      [items[i], items[parent]] = [items[parent], items[i]];
      i = parent;
    }
  }

  /** The cheapest item; the caller checks `size` first. */
  pop(): HeapItem {
    const items = this.items;
    const top = items[0];
    const last = items.pop() as HeapItem;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let best = i;
        if (left < items.length && Heap.before(items[left], items[best])) best = left;
        if (right < items.length && Heap.before(items[right], items[best])) best = right;
        if (best === i) break;
        [items[i], items[best]] = [items[best], items[i]];
        i = best;
      }
    }
    return top;
  }

  private static before(a: HeapItem, b: HeapItem): boolean {
    return a.cost < b.cost || (a.cost === b.cost && a.seq < b.seq);
  }
}

function noSkips(): RouteSkips {
  return { sector: 0, area: 0, subzone: 0, locked: 0, unreliable: 0 };
}

export async function findRoute(
  graph: RouteGraph,
  starts: readonly string[],
  goals: readonly string[],
  options: RouteOptions = {},
  signal?: RouteSignal,
): Promise<RouteResult> {
  const skips = noSkips();
  let expanded = 0;
  const maxExpanded = options.maxExpanded ?? ROUTE_LIMITS.maxExpanded;
  const doorCost = options.doorCost ?? ROUTE_LIMITS.doorCost;
  const avoidSectors = new Set(options.avoidSectors ?? []);
  const avoidAreas = new Set(options.avoidAreas ?? []);
  const avoidKinds = new Set<string>(options.avoidSubzoneKinds ?? []);
  const startSet = new Set(starts);
  const goalSet = new Set(goals);
  const goalWithin = new Set(options.goalWithin ?? []);
  const exemptAreas = new Set(options.goalAreas ?? []);
  const exemptSectors = new Set<string>();
  const exemptKinds = new Set<string>();

  const fail = (reason: 'no-route' | 'limit' | 'start-unmapped' | 'error' | 'aborted'): RouteResult => ({
    ok: false,
    reason,
    expanded,
    skips,
  });

  const nodes = new Map<string, RouteNode>();
  const dist = new Map<string, number>();
  const prev = new Map<string, RouteHop>();
  const heap = new Heap();
  let seq = 0;

  /** The route that ends in `goal`, read back along the hops that reached it cheapest. */
  function found(goal: string, cost: number): RouteResult {
    const hops: RouteHop[] = [];
    let at = goal;
    for (let hop = prev.get(at); hop !== undefined; hop = prev.get(at)) {
      hops.push(hop);
      at = hop.from;
    }
    hops.reverse();
    return { ok: true, path: { start: at, goal, hops }, cost, expanded, skips };
  }

  for (const id of startSet) {
    if (goalSet.has(id)) return found(id, 0);
  }

  async function load(id: string): Promise<RouteNode | 'aborted' | 'error' | 'unmapped' | 'limit'> {
    const known = nodes.get(id);
    if (known) return known;
    if (signal?.aborted) return 'aborted';
    expanded += 1;
    try {
      const result = await graph.expand(id, signal);
      if (signal?.aborted) return 'aborted';
      if (!result.ok) return result.reason;
      nodes.set(id, result.node);
      return result.node;
    } catch {
      return signal?.aborted ? 'aborted' : 'error';
    }
  }

  // The starts first: what they stand in is exempt from the avoid rules before any other room is judged.
  let mapped = 0;
  for (const id of startSet) {
    const loaded = await load(id);
    if (loaded === 'aborted') return fail('aborted');
    if (loaded === 'error') return fail('error');
    if (loaded === 'limit') return fail('limit');
    if (loaded === 'unmapped') continue;
    if (goalWithin.has(loaded.areaId)) return found(id, 0);
    mapped += 1;
    exemptAreas.add(loaded.areaId);
    if (loaded.sector !== undefined) exemptSectors.add(loaded.sector);
    if (loaded.subzoneKind !== undefined) exemptKinds.add(loaded.subzoneKind);
    dist.set(id, 0);
    heap.push({ cost: 0, seq: (seq += 1), id });
  }
  if (mapped === 0) return fail('start-unmapped');

  /** Which avoid rule keeps the route out of this room, when one does. */
  function avoidedBy(node: RouteNode): keyof RouteSkips | null {
    if (node.sector !== undefined && avoidSectors.has(node.sector) && !exemptSectors.has(node.sector)) return 'sector';
    if (avoidAreas.has(node.areaId) && !exemptAreas.has(node.areaId)) return 'area';
    if (node.subzoneKind !== undefined && avoidKinds.has(node.subzoneKind) && !exemptKinds.has(node.subzoneKind))
      return 'subzone';
    return null;
  }

  function edgesOf(node: RouteNode): readonly RouteEdge[] {
    if (!startSet.has(node.id)) return node.edges;
    const extra = (options.shortcuts ?? []).map(
      (s): RouteEdge => ({ to: s.to, dir: null, kind: 'shortcut', cost: s.cost, shortcut: s.shortcut }),
    );
    return extra.length === 0 ? node.edges : [...node.edges, ...extra];
  }

  while (heap.size > 0) {
    const top = heap.pop();
    const { id } = top;
    if (top.cost > (dist.get(id) as number)) continue; // a dearer entry of a room already settled

    if (goalSet.has(id)) return found(id, top.cost);

    if (!nodes.has(id) && expanded >= maxExpanded) return fail('limit');
    const loaded = await load(id);
    if (loaded === 'aborted') return fail('aborted');
    if (loaded === 'error') return fail('error');
    if (loaded === 'limit') return fail('limit');
    if (loaded === 'unmapped') continue;
    const node = loaded;
    // before the avoid rules: a room arrived in is a goal whatever it is, as a listed goal is
    if (goalWithin.has(node.areaId)) return found(id, top.cost);

    // where a shortcut lands is the player's own choice of spot; the avoid rules judge every room walked into after it
    if (!startSet.has(id) && prev.get(id)?.edge.kind !== 'shortcut') {
      const rule = avoidedBy(node);
      if (rule !== null) {
        skips[rule] += 1;
        continue;
      }
    }

    for (const edge of edgesOf(node)) {
      // shortcuts leave a start room only (MAPID-07); a graph that offers one elsewhere is ignored
      if (edge.kind === 'shortcut' && !startSet.has(id)) continue;
      if (edge.state === 'unknown-target' || edge.state === 'conflict') {
        skips.unreliable += 1;
        continue;
      }
      if (edge.door === 'locked' && !options.allowLocked) {
        skips.locked += 1;
        continue;
      }
      const base = edge.kind === 'shortcut' ? 0 : 1 + (edge.door !== undefined ? doorCost : 0);
      const next = top.cost + base + (edge.cost ?? 0);
      if (next < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, next);
        prev.set(edge.to, { from: id, to: edge.to, edge });
        heap.push({ cost: next, seq: (seq += 1), id: edge.to });
      }
    }
  }

  return fail('no-route');
}
