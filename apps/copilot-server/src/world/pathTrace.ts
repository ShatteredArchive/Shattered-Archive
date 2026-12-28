import type { Direction } from '@shatteredarchive/shattered-maps-core';
import type { ViewSink } from './feed.js';
import type { ApplyContext } from './memory.js';
import { readViewText, type ParsedRoomView } from './parseRoom.js';
import { assembleTrace, flat, hash, type Node, type RegionTrace, type Walk } from './regionTrace.js';

/** A step of each direction on a grid: a walk that goes north then south is back where it was. */
const VECTOR: Record<Direction, readonly [number, number, number]> = {
  N: [0, 1, 0],
  NE: [1, 1, 0],
  E: [1, 0, 0],
  SE: [1, -1, 0],
  S: [0, -1, 0],
  SW: [-1, -1, 0],
  W: [-1, 0, 0],
  NW: [-1, 1, 0],
  U: [0, 0, 1],
  D: [0, 0, -1],
};

/** Two stretches of walking are joined into one picture only when at least this many different looks agree where they lie. */
export const MIN_ANCHORS = 2;
/** Stretches are tried against a frame at most this many offsets deep. */
const OFFSETS_TRIED = 6;

/** One room as the character saw it, on one walk. */
interface Obs {
  title: string;
  sector: string;
  exits: Direction[];
  description: string | undefined;
  /** Names of what the room listed after its exits, people left out: things and creatures. */
  things: ReadonlySet<string>;
  /** The way the character came from the room before, in the same stretch (the first of a stretch has none). */
  dir: Direction | undefined;
  day: string;
  region: boolean;
  /** Title, exits and description: what two rooms that look alike share. */
  base: string;
  /** What makes the room one of a kind though it looks like its neighbours: an altar fixed in it (`#altar-spring`), or nothing. */
  anchor: string;
  /** The base plus the anchor: two rooms are alike only when this is the same. */
  look: string;
}

interface Point {
  look: string;
  at: readonly [number, number, number];
  things: ReadonlySet<string>;
}

interface Frame {
  id: number;
  /** A picture of the rooms found so far, by place. */
  points: Point[];
  members: { stretch: number; offset: readonly [number, number, number] }[];
}

const key = (at: readonly [number, number, number]): string => at.join(',');
const plus = (a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
const minus = (
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Two lists of things disagree when both name something and share nothing: the room is not the one seen before. */
function contradict(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  for (const name of a) if (b.has(name)) return false;
  return true;
}

/**
 * Counts the compass moves of a region from what the character TYPED and SAW, room by room, instead of from the room data alone. The game sends
 * the same room data once for a run of rooms that look alike, so a corridor of identical rooms is one room view but several moves, each of which
 * printed the room text. The tracer reads those texts (`ApplyContext.steps`): a move whose text is a room is a room passed through, a refused move
 * prints a sentence with no exits line and moves nobody. A walk is therefore a list of rooms with the way between them.
 *
 * Which rooms are the same room: each stretch of unbroken walking is laid on a grid by its moves (north then south returns to the same room).
 * Stretches are joined into one picture where at least two different looks lie in the same places; what is at one place is one room, and the
 * same look at another place is another room. A room whose things differ completely from the one already at that place does not support a join.
 * A gate, a portal or any command that is not a compass move breaks the stretch: only walked paths are followed, and the way a shortcut leads is
 * never taken as a step.
 */
export class PathTracer implements ViewSink {
  private readonly region: ReadonlySet<string>;
  private readonly stretches: Obs[][] = [];
  private current: Obs[] = [];
  private sawRegion = false;
  private gap = 0;
  private previous: { session: string; title: string; sector: string; exits: Direction[] } | undefined;
  private views = 0;
  private regionViews = 0;
  private typed = 0;
  private refused = 0;
  private through = 0;
  private unreadable = 0;

  constructor(titles: readonly string[]) {
    this.region = new Set(titles.map(flat).filter((t) => t !== ''));
  }

  async apply(view: ParsedRoomView, context: ApplyContext): Promise<void> {
    this.views += 1;
    const prev = this.previous;
    const steps =
      context.steps ?? (context.arrivalDir === undefined ? undefined : [{ dir: context.arrivalDir, lines: [] }]);
    let arrivedBy: Direction | undefined; // the first room of a stretch ignores it, so a cut before the arrival does no harm
    if (prev !== undefined && prev.session === context.session && steps !== undefined && steps.length > 0) {
      arrivedBy = steps[steps.length - 1].dir;
      for (const step of steps.slice(0, -1)) {
        this.typed += 1;
        const read = readViewText(step.lines, prev.title);
        if (read.text === 'disagrees') {
          this.refused += 1; // a sentence and no exits line: the move did not happen
        } else if (read.text === 'ok') {
          this.through += 1;
          this.push(this.observe(prev, read.description, read.contents, step.dir, context.day));
        } else {
          // no text at all, or too dark to read: what the move did is not known, so the way is not followed through it
          this.unreadable += 1;
          this.cut();
        }
      }
      this.typed += 1;
    } else this.cut();
    if (this.region.has(flat(view.title))) this.regionViews += 1;
    const description = view.text === 'ok' ? view.description : undefined;
    this.push(this.observe(view, description, view.contents, arrivedBy, context.day));
    this.previous = { session: context.session, title: view.title, sector: view.sector, exits: [...view.exits] };
  }

  endSession(): void {
    this.cut();
    this.previous = undefined;
  }

  /** A view that could not be read: where the character is is no longer known. */
  noteRefused(): void {
    this.cut();
    this.previous = undefined;
  }

  private observe(
    room: { title: string; sector: string; exits: readonly Direction[] },
    description: string | undefined,
    contents: readonly { label: string; kind: string }[],
    dir: Direction | undefined,
    day: string,
  ): Obs {
    const exits = [...room.exits];
    const things = new Set(contents.filter((c) => c.kind !== 'player').map((c) => flat(c.label)));
    const base = lookOf(room.title, exits, description);
    const anchor = anchorOf(things);
    return {
      title: room.title.trim(),
      sector: room.sector,
      exits,
      description,
      things,
      dir,
      day,
      region: this.region.has(flat(room.title)),
      base,
      anchor,
      look: base + anchor,
    };
  }

  /**
   * Keeps what is of the region: its rooms, with the one room before and the one after as neighbours. A longer walk away ends the stretch, and
   * the next one starts from the last room seen outside.
   */
  private push(obs: Obs): void {
    if (obs.region) {
      this.current.push(obs);
      this.sawRegion = true;
      this.gap = 0;
      return;
    }
    this.gap += 1;
    if (this.sawRegion && this.gap <= 1) {
      this.current.push(obs);
      return;
    }
    this.cut();
    this.current = [obs];
    this.gap = 1;
  }

  /** The walk is broken here: what was kept is finished, and the next room starts a new stretch. */
  private cut(): void {
    if (this.sawRegion) this.stretches.push(this.current);
    this.current = [];
    this.sawRegion = false;
    this.gap = 0;
  }

  result(): RegionTrace {
    this.cut();
    const stretches = this.stretches.map((s) => s.map((o) => ({ ...o })));
    this.adoptDescriptions(stretches);
    const coords = stretches.map((s) => {
      let at: [number, number, number] = [0, 0, 0];
      return s.map((o, i) => {
        if (i > 0 && o.dir !== undefined) at = plus(at, VECTOR[o.dir]);
        return at;
      });
    });
    const frames = this.join(stretches, coords);
    return this.build(stretches, coords, frames);
  }

  /**
   * A room whose text could not be tied to its room data has no description. When exactly one described look has its title and exits, that is
   * the room it is.
   */
  private adoptDescriptions(stretches: Obs[][]): void {
    const described = new Map<string, Set<string>>();
    for (const o of stretches.flat()) {
      if (o.description === undefined) continue;
      const k = `${flat(o.title)}|${o.exits.join(',')}`;
      described.set(k, (described.get(k) ?? new Set<string>()).add(o.base));
    }
    for (const o of stretches.flat()) {
      if (o.description !== undefined) continue;
      const twins = described.get(`${flat(o.title)}|${o.exits.join(',')}`);
      if (twins?.size === 1) {
        o.base = [...twins][0];
        o.look = o.base + o.anchor;
      }
    }
  }

  /** Lays the stretches in common pictures (frames): longest first, then frames that turn out to overlap are joined. */
  private join(stretches: Obs[][], coords: [number, number, number][][]): Frame[] {
    const points = (i: number): Point[] =>
      stretches[i].map((o, j) => ({ look: o.look, at: coords[i][j], things: o.things }));
    const frames: Frame[] = [];
    const order = stretches.map((_, i) => i).sort((a, b) => stretches[b].length - stretches[a].length || a - b);
    for (const i of order) {
      const mine = points(i);
      let best: { frame: Frame; offset: [number, number, number]; score: number } | undefined;
      for (const frame of frames) {
        const fit = alignment(frame.points, mine);
        if (fit !== undefined && (best === undefined || fit.score > best.score)) best = { frame, ...fit };
      }
      if (best === undefined) {
        frames.push({ id: frames.length, points: mine, members: [{ stretch: i, offset: [0, 0, 0] }] });
      } else {
        best.frame.members.push({ stretch: i, offset: best.offset });
        best.frame.points.push(...mine.map((p) => ({ ...p, at: plus(p.at, best.offset) })));
      }
    }
    // frames made early may overlap once later stretches have filled them in
    for (let merged = true; merged; ) {
      merged = false;
      frames.sort((a, b) => b.members.length - a.members.length || a.id - b.id);
      for (let a = 0; a < frames.length && !merged; a += 1) {
        for (let b = frames.length - 1; b > a && !merged; b -= 1) {
          const fit = alignment(frames[a].points, frames[b].points);
          if (fit === undefined) continue;
          const [keep, drop] = [frames[a], frames[b]];
          for (const m of drop.members) keep.members.push({ stretch: m.stretch, offset: plus(m.offset, fit.offset) });
          keep.points.push(...drop.points.map((p) => ({ ...p, at: plus(p.at, fit.offset) })));
          frames.splice(b, 1);
          merged = true;
        }
      }
    }
    return frames;
  }

  private build(stretches: Obs[][], coords: [number, number, number][][], frames: Frame[]): RegionTrace {
    const nodes = new Map<string, Node>();
    const edges = new Map<string, Map<string, Walk>>();
    const placeCount = new Map<string, Set<string>>();
    for (const frame of frames) {
      for (const member of frame.members) {
        const obs = stretches[member.stretch];
        let before: Node | undefined;
        for (const [j, o] of obs.entries()) {
          const at = plus(coords[member.stretch][j], member.offset);
          const place = `${frame.id}|${key(at)}`;
          placeCount.set(place, (placeCount.get(place) ?? new Set<string>()).add(o.look));
          const id = `t${hash(`${place}|${o.look}`)}`;
          let node = nodes.get(id);
          if (node === undefined) {
            node = {
              id,
              title: o.title,
              sector: o.sector,
              exits: o.exits,
              description: o.description,
              region: o.region,
              views: 0,
              days: new Set<string>(),
              firstDay: o.day,
              lastDay: o.day,
            };
            nodes.set(id, node);
          }
          node.description ??= o.description;
          node.views += 1;
          node.days.add(o.day);
          if (o.day < node.firstDay) node.firstDay = o.day;
          if (o.day > node.lastDay) node.lastDay = o.day;
          if (before !== undefined && j > 0 && o.dir !== undefined) {
            const edge = `${before.id}|${o.dir}`;
            const targets = edges.get(edge) ?? new Map<string, Walk>();
            const walk = targets.get(id) ?? { count: 0, days: new Set<string>() };
            walk.count += 1;
            walk.days.add(o.day);
            targets.set(id, walk);
            edges.set(edge, targets);
          }
          before = node;
        }
      }
    }
    let overlaps = 0;
    for (const looks of placeCount.values()) if (looks.size > 1) overlaps += 1;
    const steps = [...edges.values()].reduce((sum, t) => sum + [...t.values()].reduce((s, w) => s + w.count, 0), 0);
    return assembleTrace(
      [...nodes.values()],
      edges,
      { views: this.views, regionViews: this.regionViews, steps },
      {
        typed: this.typed,
        refused: this.refused,
        passedThrough: this.through,
        unreadable: this.unreadable,
        stretches: stretches.length,
        pictures: frames.length,
        placesWithTwoLooks: overlaps,
      },
    );
  }
}

/**
 * An altar floats in some rooms (`The vernal altar of Spring floats here`): fixed places in a maze of rooms that otherwise look alike, so a walk
 * that passes one can be laid against another walk that passes it.
 */
function anchorOf(things: ReadonlySet<string>): string {
  for (const thing of things) {
    const altar = /\baltar of (\w+)/.exec(thing);
    if (altar !== null) return `#altar-${altar[1]}`;
  }
  return '';
}

function lookOf(title: string, exits: readonly Direction[], description: string | undefined): string {
  return `${flat(title)}|${exits.join(',')}|${description === undefined ? '' : flat(description)}`;
}

/**
 * Where `mine` lies against `known`, when it can be said: the offset that puts the most different looks in the same places, with no more
 * disagreements than agreements. A single shared look is enough only when it is the one room of that look on both sides.
 */
function alignment(
  known: readonly Point[],
  mine: readonly Point[],
): { offset: [number, number, number]; score: number } | undefined {
  const knownByLook = new Map<string, Point[]>();
  for (const p of known) knownByLook.set(p.look, [...(knownByLook.get(p.look) ?? []), p]);
  const votes = new Map<string, { offset: [number, number, number]; looks: Set<string> }>();
  for (const p of mine) {
    for (const q of knownByLook.get(p.look) ?? []) {
      const offset = minus(q.at, p.at);
      const k = key(offset);
      const vote = votes.get(k) ?? { offset, looks: new Set<string>() };
      vote.looks.add(p.look);
      votes.set(k, vote);
    }
  }
  const knownAt = new Map<string, Point[]>();
  for (const p of known) knownAt.set(key(p.at), [...(knownAt.get(key(p.at)) ?? []), p]);
  const candidates = [...votes.values()].sort((a, b) => b.looks.size - a.looks.size).slice(0, OFFSETS_TRIED);
  const fits: { offset: [number, number, number]; score: number }[] = [];
  for (const { offset } of candidates) {
    const agree = new Set<string>();
    let disagree = 0;
    for (const p of mine) {
      const here = knownAt.get(key(plus(p.at, offset)));
      if (here === undefined) continue;
      const same = here.filter((q) => q.look === p.look);
      if (same.length === 0) disagree += 1;
      else if (same.every((q) => contradict(q.things, p.things))) disagree += 1;
      else agree.add(p.look);
    }
    let single = false;
    if (agree.size === 1 && disagree === 0) {
      const look = [...agree][0];
      const placesKnown = new Set((knownByLook.get(look) as Point[]).map((q) => key(q.at)));
      const placesMine = new Set(mine.filter((p) => p.look === look).map((p) => key(p.at)));
      single = placesKnown.size === 1 && placesMine.size === 1;
    }
    if ((agree.size >= MIN_ANCHORS && disagree < agree.size) || single) {
      fits.push({ offset, score: agree.size - disagree });
    }
  }
  const top = Math.max(...fits.map((fit) => fit.score));
  return fits.find((fit) => fit.score === top);
}
