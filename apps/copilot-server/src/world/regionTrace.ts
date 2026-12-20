import { createHash } from 'node:crypto';
import {
  CONFIRMED_CONFIDENCE,
  DIRECTIONS,
  LIMITS,
  MAP_SCHEMA_VERSION,
  OPPOSITE,
  SINGLE_TRAVERSAL_CONFIDENCE,
  type Direction,
  type Link,
  type MapFile,
  type Room,
} from '@shatteredarchive/shattered-maps-core';
import type { ViewSink } from './feed.js';
import type { ApplyContext } from './memory.js';
import type { ParsedRoomView } from './parseRoom.js';

/**
 * A second target must have been walked this often, and make up this share of the walks of its exit, before the exit is called a conflict. A
 * single odd arrival (a look-alike room that was collapsed) is noise and the report still lists it.
 */
export const CONFLICT_MIN_COUNT = 2;
export const CONFLICT_MIN_SHARE = 0.1;

export const flat = (text: string): string => text.toLowerCase().replace(/\s+/g, ' ').trim();
export const hash = (text: string): string => createHash('sha1').update(text).digest('hex').slice(0, 10);

/** One place the logs show: a room title with its exits and description. Rooms that look the same are one node (that is all the logs can say). */
export interface Node {
  id: string;
  title: string;
  sector: string;
  exits: Direction[];
  description: string | undefined;
  /** In the region (its title was asked for), as opposed to a neighbour met on the way in or out. */
  region: boolean;
  views: number;
  days: Set<string>;
  firstDay: string;
  lastDay: string;
}

export interface Walk {
  count: number;
  days: Set<string>;
}

/** What the report says about one node: titles and numbers, never the description. */
export interface TraceNode {
  id: string;
  title: string;
  sector: string;
  exits: Direction[];
  region: boolean;
  hasDescription: boolean;
  views: number;
  days: number;
  firstDay: string;
  lastDay: string;
}

/** One exit of a node and where it was walked to. */
export interface TraceEdge {
  from: string;
  dir: Direction;
  /** Every target seen, most walked first. More than one means look-alike rooms share a node, or a way that moves. */
  targets: { to: string; count: number; days: number }[];
}

export interface RegionTrace {
  /** The walked layer: a room per node, a link per exit. Descriptions are in it, so it belongs outside the repository. */
  map: MapFile;
  nodes: TraceNode[];
  edges: TraceEdge[];
  /** Views read, and views that were of the region. */
  counters: { views: number; regionViews: number; steps: number };
  /** More counts a tracer may add (the path tracer says how many moves were typed, refused, passed through). */
  detail?: Record<string, number>;
}

/**
 * Counts, for a chosen set of room titles, the compass moves between rooms, from the same room views the replay reads (`createWorldFeed`), but with
 * a room identified by its title, its exits and its description. The replay joins a move only when it can tell WHICH of the rooms it has seen the
 * character stands in, so a region of look-alike rooms comes out with its exits unjoined; here look-alike rooms are one node, so every move between
 * nodes is counted. What it cannot tell is two different rooms that look the same (they are one node and the walks that leave it may disagree).
 *
 * A move counts only as the replay counts one: exactly one movement command since the previous room, in one session, with the previous room read.
 * Typed exits (`enter tempest`) are not compass moves and are counted by `TypedExitCounter`.
 */
export class RegionTracer implements ViewSink {
  private readonly region: ReadonlySet<string>;
  private readonly nodes = new Map<string, Node>();
  /** `from id|dir` to the targets walked. */
  private readonly walks = new Map<string, Map<string, Walk>>();
  private previous: { session: string; node: Node } | undefined;
  private views = 0;
  private regionViews = 0;
  private steps = 0;

  constructor(titles: readonly string[]) {
    this.region = new Set(titles.map(flat).filter((t) => t !== ''));
  }

  async apply(view: ParsedRoomView, context: ApplyContext): Promise<void> {
    this.views += 1;
    const inRegion = this.region.has(flat(view.title));
    const previous = this.previous;
    // A room outside the region is only kept when a move joins it to one inside, so it is read lazily.
    const node = this.read(view, context.day, inRegion);
    if (inRegion) this.regionViews += 1;
    if (
      previous !== undefined &&
      previous.session === context.session &&
      context.arrivalDir !== undefined &&
      (inRegion || previous.node.region)
    ) {
      this.keep(previous.node, context.day);
      this.keep(node, context.day);
      const key = `${previous.node.id}|${context.arrivalDir}`;
      const targets = this.walks.get(key) ?? new Map<string, Walk>();
      const walk = targets.get(node.id) ?? { count: 0, days: new Set<string>() };
      walk.count += 1;
      walk.days.add(context.day);
      targets.set(node.id, walk);
      this.walks.set(key, targets);
      this.steps += 1;
    }
    this.previous = { session: context.session, node };
  }

  endSession(): void {
    this.previous = undefined;
  }

  /** A view that could not be read: where the character is is no longer known, so the next move joins nothing. */
  noteRefused(): void {
    this.previous = undefined;
  }

  /** The node of a view. Only a region room is stored at once; any other is held on `previous` and stored when a move joins it to the region. */
  private read(view: ParsedRoomView, day: string, inRegion: boolean): Node {
    const description = view.text === 'ok' && view.description !== undefined ? view.description : undefined;
    const exits = [...view.exits];
    const id = `t${hash([flat(view.title), exits.join(','), description === undefined ? '' : flat(description)].join('|'))}`;
    const held = this.nodes.get(id);
    if (held !== undefined) {
      if (inRegion) this.touch(held, day);
      return held;
    }
    const node: Node = {
      id,
      title: view.title.trim(),
      sector: view.sector,
      exits,
      description,
      region: inRegion,
      views: 0,
      days: new Set<string>(),
      firstDay: day,
      lastDay: day,
    };
    if (inRegion) {
      this.nodes.set(id, node);
      this.touch(node, day);
    }
    return node;
  }

  /** A neighbour room is stored the first time a move joins it to the region. */
  private keep(node: Node, day: string): void {
    if (!this.nodes.has(node.id)) {
      node.firstDay = day;
      this.nodes.set(node.id, node);
    }
    if (!node.region) this.touch(node, day);
  }

  private touch(node: Node, day: string): void {
    node.views += 1;
    node.days.add(day);
    if (day < node.firstDay) node.firstDay = day;
    if (day > node.lastDay) node.lastDay = day;
  }

  /**
   * The result. A node with no description is folded into the one described node that has its title and exits (a view whose text could not be
   * tied to the GMCP), when there is exactly one; its walks go with it.
   */
  result(): RegionTrace {
    const into = new Map<string, string>();
    const described = new Map<string, Node[]>();
    for (const node of this.nodes.values()) {
      if (node.description === undefined) continue;
      const key = `${flat(node.title)}|${node.exits.join(',')}`;
      described.set(key, [...(described.get(key) ?? []), node]);
    }
    for (const node of this.nodes.values()) {
      if (node.description !== undefined) continue;
      const twins = described.get(`${flat(node.title)}|${node.exits.join(',')}`) ?? [];
      if (twins.length === 1) into.set(node.id, twins[0].id);
    }
    const idOf = (id: string): string => into.get(id) ?? id;
    const nodes = new Map<string, Node>();
    for (const node of this.nodes.values()) nodes.set(node.id, { ...node, days: new Set(node.days) });
    for (const [from, to] of into) {
      const source = nodes.get(from) as Node;
      const target = nodes.get(to) as Node;
      target.views += source.views;
      for (const day of source.days) target.days.add(day);
      if (source.firstDay < target.firstDay) target.firstDay = source.firstDay;
      if (source.lastDay > target.lastDay) target.lastDay = source.lastDay;
      nodes.delete(from);
    }
    const edges = new Map<string, Map<string, Walk>>();
    for (const [key, targets] of this.walks) {
      const at = key.lastIndexOf('|');
      const from = idOf(key.slice(0, at));
      const merged = edges.get(`${from}${key.slice(at)}`) ?? new Map<string, Walk>();
      for (const [to, walk] of targets) {
        const held = merged.get(idOf(to)) ?? { count: 0, days: new Set<string>() };
        held.count += walk.count;
        for (const day of walk.days) held.days.add(day);
        merged.set(idOf(to), held);
      }
      edges.set(`${from}${key.slice(at)}`, merged);
    }
    return assembleTrace([...nodes.values()], edges, {
      views: this.views,
      regionViews: this.regionViews,
      steps: this.steps,
    });
  }
}

export function assembleTrace(
  nodes: Node[],
  edges: Map<string, Map<string, Walk>>,
  counters: RegionTrace['counters'],
  detail?: Record<string, number>,
): RegionTrace {
  nodes.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  const ordered = (targets: Map<string, Walk>): [string, Walk][] =>
    [...targets].sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
  const reportEdges: TraceEdge[] = [];
  const linkOf = (from: string, dir: Direction): string => `l${hash(`${from}|${dir}`)}`;
  const links: Link[] = [];
  const rooms: Room[] = nodes.map((node) => {
    const slots = new Set<Direction>(node.exits);
    for (const dir of DIRECTIONS) if (edges.has(`${node.id}|${dir}`)) slots.add(dir);
    const exits: Partial<Record<Direction, string>> = {};
    for (const dir of DIRECTIONS) {
      if (!slots.has(dir)) continue;
      const id = linkOf(node.id, dir);
      exits[dir] = id;
      const targets = edges.get(`${node.id}|${dir}`);
      if (targets === undefined) {
        links.push({
          id,
          from: node.id,
          dir,
          to: null,
          state: 'unknown-target',
          confidence: 0,
          offPage: false,
          traversals: 0,
          reverse: false,
        });
        continue;
      }
      const list = ordered(targets);
      const total = list.reduce((sum, [, walk]) => sum + walk.count, 0);
      reportEdges.push({
        from: node.id,
        dir,
        targets: list.map(([to, walk]) => ({ to, count: walk.count, days: walk.days.size })),
      });
      const [best, bestWalk] = list[0];
      const rivals = list
        .slice(1)
        .filter(([, walk]) => walk.count >= CONFLICT_MIN_COUNT && walk.count / total >= CONFLICT_MIN_SHARE);
      const back = edges.get(`${best}|${OPPOSITE[dir]}`)?.has(node.id) === true;
      const link: Link = {
        id,
        from: node.id,
        dir,
        to: best,
        state: rivals.length > 0 ? 'conflict' : back ? 'confirmed' : 'candidate',
        confidence: rivals.length > 0 ? 0 : back ? CONFIRMED_CONFIDENCE : SINGLE_TRAVERSAL_CONFIDENCE,
        offPage: false,
        traversals: bestWalk.count,
        reverse: back,
      };
      if (rivals.length > 0) link.conflictTo = rivals.slice(0, LIMITS.maxConflictTargets).map(([to]) => to);
      link.lastWalked = [...bestWalk.days].sort().at(-1) as string;
      links.push(link);
    }
    const room: Room = {
      id: node.id,
      title: node.title,
      sector: node.sector,
      exits,
      sources: [{ kind: 'walked', date: node.lastDay }],
      history: [{ at: node.firstDay, op: 'create' }],
    };
    if (node.description !== undefined) room.description = node.description;
    return room;
  });
  const map: MapFile = {
    version: MAP_SCHEMA_VERSION,
    continents: [
      {
        id: 'walked',
        name: 'Walked',
        areas: [
          {
            id: 'walked',
            name: 'Walked',
            placement: null,
            subzones: [{ id: 'walked-main', name: 'Walked', kind: 'consistent', rooms }],
          },
        ],
      },
    ],
    links,
  };
  return {
    map,
    nodes: nodes.map((n) => ({
      id: n.id,
      title: n.title,
      sector: n.sector,
      exits: n.exits,
      region: n.region,
      hasDescription: n.description !== undefined,
      views: n.views,
      days: n.days.size,
      firstDay: n.firstDay,
      lastDay: n.lastDay,
    })),
    edges: reportEdges,
    counters,
    ...(detail === undefined ? {} : { detail }),
  };
}
