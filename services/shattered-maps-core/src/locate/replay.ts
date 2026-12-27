/**
 * Measures the locator on the game-server logs: plays the jsonl records back the way the game client would see them and counts how many
 * candidate rooms each arrival leaves, next to the title-and-exits rule the client used before.
 *
 * Only counts come out. No title, description, command or name is kept in the report.
 *
 * The logs hold no room numbers, so no claim can be checked against the truth. What can be checked: when a later room has a title only one
 * map room carries, the map's links are walked backwards from it, and an earlier "sure" claim that cannot have led there is counted.
 *
 * Pure: the caller reads the files and the published map. The movement rules copy the client's movement tracker
 * (`apps/game-client/src/features/movement/movementTracker.ts`): change them together.
 */

import { buildIndex } from '../hierarchy.js';
import { normalizeTitle, roomTitleKeys } from '../identity.js';
import { isDirection, type Direction, type LinkState, type MapFile } from '../schema.js';
import { exitMask, hashText, normalizeDescription } from './fingerprint.js';
import {
  DEFAULT_RULES,
  EMPTY_LOCATOR_STATE,
  locate,
  type LocatorLookups,
  type LocatorMatch,
  type LocatorRules,
  type LocatorState,
} from './locator.js';
import { plainRoomText, readRoomText, roomViewLines } from './roomText.js';
import { lookAlikeShare, trailDepth } from './trail.js';
import { isExitVariant, seeVariant, variantsFor, type ExitSighting } from './variants.js';

/** A game-server log file (`.jsonl` only: the plain text twin beside it holds the same play and must not be read twice). */
export function isReplayLogFile(name: string): boolean {
  return /^server\.log-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name);
}

export interface CandidateHistogram {
  one: number;
  few: number;
  several: number;
  many: number;
}

/** What one area (or all play) had, in one half of the days. */
export interface ReplayCounts {
  arrivals: number;
  /** Arrivals whose room text carried a description. */
  described: number;
  /** Arrivals that left exactly one candidate. */
  one: number;
  sure: number;
  contradicted: number;
  refined: number;
  capped: number;
  sureChecked: number;
  sureContradicted: number;
}

/** Odd and even days of the month apart, so a rule can be judged on play it was not chosen from. */
export interface ReplayHalves {
  odd: ReplayCounts;
  even: ReplayCounts;
}

/** The rules of a replay: the defaults with the given numbers in their place. Throws on a name or a value the locator does not have. */
export function locatorRules(partial: unknown): LocatorRules {
  if (typeof partial !== 'object' || partial === null || Array.isArray(partial))
    throw new Error('rules must be an object');
  const rules: LocatorRules = { ...DEFAULT_RULES, linkTrust: { ...DEFAULT_RULES.linkTrust } };
  const merge = (target: Record<string, unknown>, source: object, at: string): void => {
    for (const [name, value] of Object.entries(source)) {
      if (!Object.prototype.hasOwnProperty.call(target, name)) throw new Error(`unknown rule: ${at}${name}`);
      if (typeof target[name] === 'object') {
        if (typeof value !== 'object' || value === null) throw new Error(`rule ${at}${name} must be an object`);
        merge(target[name] as Record<string, unknown>, value, `${at}${name}.`);
      } else {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`rule ${at}${name} must be a number`);
        target[name] = value;
      }
    }
  };
  merge(rules as unknown as Record<string, unknown>, partial, '');
  return rules;
}

export interface ReplayReport {
  /** Records that were not JSON (the last line of a file still being written, for one). */
  unreadable: number;
  /** Room views where something happened: a move was waiting, or the room data changed. */
  arrivals: number;
  offMap: number;
  onMap: number;
  darkness: number;
  movementFailures: number;
  withMove: number;
  withoutMove: number;
  /** Arrivals on the map where no room of that title had the same exit set. */
  noExactExits: number;
  /** Candidates per arrival on the map, by the locator and by the old rule. */
  locator: CandidateHistogram;
  titleRule: CandidateHistogram;
  sure: number;
  /** Arrivals the trail answered, and arrivals where it met a bound. */
  refined: number;
  capped: number;
  /** Arrivals where a move from known candidates led nowhere that fits. */
  contradictions: number;
  /** Times a sure position came back after a contradiction. */
  recoveries: number;
  /** Earlier "sure" claims a later one-title room could be checked against, and how many it contradicted. */
  sureChecked: number;
  sureContradicted: number;
  /** All arrivals on the map, odd and even days apart. */
  halves: ReplayHalves;
  /** By area id: the area of the sure room, else the only area among the rooms of the title. Other arrivals are in no area. */
  areas: Record<string, ReplayHalves>;
}

const MOVES = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'u', 'd']);
const HEAD_TIMEOUT_MS = 1200;
const FAILURE_STARTS = [
  'Alas, you cannot go that way.',
  'You are too exhausted.',
  "You aren't allowed in there.",
  "You can't fly.",
  'You need a boat to go there.',
  'What?  And leave your beloved master?',
];
const DOOR_CLOSED = /^The .+ is closed\.$/;
const EXIT_NAMES: Readonly<Record<string, Direction>> = {
  north: 'N',
  south: 'S',
  east: 'E',
  west: 'W',
  northeast: 'NE',
  northwest: 'NW',
  southeast: 'SE',
  southwest: 'SW',
  up: 'U',
  down: 'D',
};
/** Steps kept for the backward check. */
const MAX_CHAIN = 200;
const MAX_BUFFER_LINES = 1000;

interface ChainStep {
  matches: readonly string[];
  /** The move that led to this step. */
  move: Direction | null;
  claim: string | null;
  /** Where a later check of the claim is counted. */
  counted: readonly ReplayCounts[];
}

function directionOf(name: unknown): Direction | undefined {
  const text = String(name ?? '').trim();
  const upper = text.toUpperCase();
  if (isDirection(upper)) return upper;
  return EXIT_NAMES[text.toLowerCase()];
}

function bucket(histogram: CandidateHistogram, count: number): void {
  if (count <= 1) histogram.one += 1;
  else if (count <= 3) histogram.few += 1;
  else if (count <= 10) histogram.several += 1;
  else histogram.many += 1;
}

function emptyHistogram(): CandidateHistogram {
  return { one: 0, few: 0, several: 0, many: 0 };
}

function emptyCounts(): ReplayCounts {
  const counts = { arrivals: 0, described: 0, one: 0, sure: 0, contradicted: 0, refined: 0, capped: 0 };
  return { ...counts, sureChecked: 0, sureContradicted: 0 };
}

function emptyHalves(): ReplayHalves {
  return { odd: emptyCounts(), even: emptyCounts() };
}

function copyHalves(halves: ReplayHalves): ReplayHalves {
  return { odd: { ...halves.odd }, even: { ...halves.even } };
}

interface RoomRow extends LocatorMatch {
  areaId: string;
}

/** One arrival as the replay read it, for a caller that wants more than the counts. */
export interface ReplayView {
  /** `YYYY-MM-DD` of the record. */
  day: string;
  /** The title as the room data gave it. */
  title: string;
  exits: readonly Direction[];
  /** The description, only when the title and the exits line were both read in the text. */
  description?: string;
  /** The room, when the locator is sure of it. */
  sureRoomId: string | null;
  /** The rooms of the map that carry the title. */
  titled: readonly string[];
  /** A move or changed room data: the replay counts it. False for the repeat the game prints before every prompt. */
  arrival: boolean;
  /** The move that led here as the replay matched it to the typed commands (null: none, or the room was dark). */
  move?: Direction | null;
}

/** A move the game refused, as the replay matched it to the typed commands. */
export interface ReplayFailure {
  /** `YYYY-MM-DD` of the record. */
  day: string;
  /** The move that was refused, or null when no typed move was waiting for an answer. */
  move: Direction | null;
  /** `no-exit`: "Alas, you cannot go that way."; `shut`: "The <thing> is closed."; `other`: any other refusal in the list. */
  kind: 'no-exit' | 'shut' | 'other';
}

export interface LocatorReplay {
  /** One record of a jsonl file, oldest first. */
  line(raw: string): void;
  report(): ReplayReport;
}

export interface ReplayOptions {
  targets: readonly string[];
  onView?: (view: ReplayView) => void;
  /** Called for every refused move, before the next arrival (a refusal is followed by a repeat of the room data, which is no arrival). */
  onFailure?: (failure: ReplayFailure) => void;
  /** Other numbers for the locator. */
  rules?: Readonly<LocatorRules>;
  /** As the game client may do: a printed description that differs from the one before it makes the view a changed one. */
  descriptionChanges?: boolean;
  /** As the game client does: remember the exit lists a room shows when it is the only one that fits, and count them from then on. */
  variants?: boolean;
  /** As the game client does: keep the last arrivals and follow them when one is not enough. */
  trail?: boolean;
}

export function createLocatorReplay(map: MapFile, options: ReplayOptions): LocatorReplay {
  const index = buildIndex(map);
  const rules = options.rules ?? DEFAULT_RULES;
  const byTitle = new Map<string, RoomRow[]>();
  for (const { room, areaId } of index.rooms.values()) {
    if (room.aliasOf !== undefined) continue;
    const row: RoomRow = { id: room.id, areaId, exits: Object.keys(room.exits).filter(isDirection) };
    if (room.description !== undefined) row.description = room.description;
    // a room answers to its older titles too: the game may print one again
    for (const key of roomTitleKeys(room)) {
      const list = byTitle.get(key);
      if (list) list.push(row);
      else byTitle.set(key, [row]);
    }
  }

  const link = (from: string, dir: Direction): { to: string; state: LinkState } | undefined => {
    const found = index.links.get(index.rooms.get(from)?.room.exits[dir] ?? '');
    return found && found.to !== null ? { to: found.to, state: found.state } : undefined;
  };
  const lookups: LocatorLookups = { link, learned: () => undefined };
  if (options.trail === true) {
    const kinds = new Map<string, string>();
    const looks = new Map<string, { title: string; mask: number; description?: string }[]>();
    for (const continent of map.continents)
      for (const area of continent.areas)
        for (const subzone of area.subzones)
          for (const room of subzone.rooms) {
            if (room.aliasOf !== undefined) continue;
            kinds.set(room.id, subzone.kind);
            const list = looks.get(area.id) ?? [];
            list.push({
              title: room.title,
              mask: exitMask(Object.keys(room.exits).filter(isDirection)),
              ...(room.description === undefined ? {} : { description: room.description }),
            });
            looks.set(area.id, list);
          }
    const depths = new Map([...looks].map(([id, rooms]) => [id, trailDepth(lookAlikeShare(rooms))]));
    lookups.kindOf = (id) => kinds.get(id);
    lookups.depthFor = (ids) => Math.max(4, ...ids.map((id) => depths.get(index.rooms.get(id)?.areaId ?? '') ?? 4));
  }
  /** What each room has shown, kept across connections as the client keeps it. */
  const sightings = new Map<string, ExitSighting[]>();
  /** The same for descriptions (the hash takes the place of the exit mask). */
  const texts = new Map<string, ExitSighting[]>();

  function withVariants(rows: RoomRow[], day: string): RoomRow[] {
    if (sightings.size === 0 && texts.size === 0) return rows;
    return rows.map((row) => {
      const list = sightings.get(row.id);
      const said = texts.get(row.id);
      if (list === undefined && said === undefined) return row;
      return {
        ...row,
        ...(list === undefined ? {} : { variants: variantsFor(list, day) }),
        ...(said === undefined
          ? {}
          : { texts: variantsFor(said, day).map((v) => ({ hash: v.mask, weight: v.weight })) }),
      };
    });
  }

  const report: ReplayReport = {
    unreadable: 0,
    arrivals: 0,
    offMap: 0,
    onMap: 0,
    darkness: 0,
    movementFailures: 0,
    withMove: 0,
    withoutMove: 0,
    noExactExits: 0,
    locator: emptyHistogram(),
    titleRule: emptyHistogram(),
    sure: 0,
    refined: 0,
    capped: 0,
    contradictions: 0,
    recoveries: 0,
    sureChecked: 0,
    sureContradicted: 0,
    halves: emptyHalves(),
    areas: {},
  };

  let inTarget = false;
  let queue: Direction[] = [];
  let headSince = 0;
  let partial = '';
  let buffer: string[] = [];
  let previousKey: string | undefined;
  let previousDescription: string | undefined;
  let dark = false;
  let state: LocatorState = EMPTY_LOCATOR_STATE;
  let lastArea: string | undefined;
  let chain: ChainStep[] = [];
  let lost = false;

  function reset(): void {
    queue = [];
    partial = '';
    buffer = [];
    previousKey = undefined;
    previousDescription = undefined;
    dark = false;
    state = EMPTY_LOCATOR_STATE;
    lastArea = undefined;
    chain = [];
    lost = false;
  }

  function expire(at: number): void {
    while (queue.length > 0 && at - headSince >= HEAD_TIMEOUT_MS) {
      queue.shift();
      headSince += HEAD_TIMEOUT_MS;
    }
  }

  function text(data: string, at: number): void {
    const joined = partial + data;
    const lastBreak = joined.lastIndexOf('\n');
    partial = joined.slice(lastBreak + 1);
    if (lastBreak < 0) return;
    for (const line of joined.slice(0, lastBreak).split('\n')) {
      buffer.push(line);
      const plain = plainRoomText(line).trim();
      if (queue.length > 0 && (FAILURE_STARTS.some((f) => plain.startsWith(f)) || DOOR_CLOSED.test(plain))) {
        const refused = queue.shift() ?? null;
        headSince = at; // the next command in line waits from now
        report.movementFailures += 1;
        options.onFailure?.({
          day: new Date(at).toISOString().slice(0, 10),
          move: refused,
          kind: DOOR_CLOSED.test(plain) ? 'shut' : plain.startsWith(FAILURE_STARTS[0]) ? 'no-exit' : 'other',
        });
      }
    }
    if (buffer.length > MAX_BUFFER_LINES) buffer = buffer.slice(-MAX_BUFFER_LINES);
  }

  function command(data: string, at: number): void {
    buffer = [];
    for (const part of data.split(';')) {
      const word = part.trim().split(/\s+/)[0].toLowerCase();
      if (!MOVES.has(word)) continue;
      if (queue.length === 0) headSince = at;
      queue.push(word.toUpperCase() as Direction);
    }
  }

  /** How many rooms the rule before this one would have marked: the last area first, then the whole map. */
  function titleRuleCount(rows: readonly RoomRow[], exits: readonly Direction[]): number {
    const wanted = new Set(exits);
    const same = (r: RoomRow): boolean => r.exits.length === wanted.size && r.exits.every((d) => wanted.has(d));
    const here = rows.filter((r) => r.areaId === lastArea);
    const pool = here.length > 0 ? here : rows;
    const exact = pool.filter(same);
    const marked = exact.length > 0 ? exact : pool;
    lastArea = marked.every((r) => r.areaId === marked[0].areaId) ? marked[0].areaId : undefined;
    return marked.length;
  }

  /** From a room only one title names, back along the moves: was each earlier "sure" claim a room that could have led here? */
  function checkBack(end: string): void {
    let reachable = new Set([end]);
    for (let i = chain.length - 2; i >= 0 && reachable.size > 0; i -= 1) {
      const dir = chain[i + 1].move as Direction;
      reachable = new Set(chain[i].matches.filter((id) => reachable.has(link(id, dir)?.to ?? '')));
      const claim = chain[i].claim;
      if (reachable.size === 0 || claim === null) continue;
      report.sureChecked += 1;
      for (const counts of chain[i].counted) counts.sureChecked += 1;
      if (!reachable.has(claim)) {
        report.sureContradicted += 1;
        for (const counts of chain[i].counted) counts.sureContradicted += 1;
      }
      chain[i].claim = null;
    }
  }

  /** The counters an arrival belongs to: all play, and its area when that is not a guess. */
  function countersFor(at: number, claim: string | null, rows: readonly RoomRow[]): ReplayCounts[] {
    const half = new Date(at).getUTCDate() % 2 === 1 ? 'odd' : 'even';
    const sure = claim === null ? undefined : index.rooms.get(claim)?.areaId;
    const areaId = sure ?? (rows.every((r) => r.areaId === rows[0].areaId) ? rows[0].areaId : undefined);
    if (areaId === undefined) return [report.halves[half]];
    report.areas[areaId] ??= emptyHalves();
    return [report.halves[half], report.areas[areaId][half]];
  }

  function room(data: string, at: number): void {
    const open = data.indexOf('{');
    let body: { room?: unknown; sector?: unknown; exits?: unknown };
    try {
      body = JSON.parse(data.slice(open)) as typeof body;
    } catch {
      report.unreadable += 1;
      return;
    }
    if (typeof body.room !== 'string') return;
    if (body.room === 'darkness') {
      report.darkness += 1;
      dark = true;
      buffer = [];
      return;
    }
    const exits = (Array.isArray(body.exits) ? body.exits : [])
      .map(directionOf)
      .filter((d): d is Direction => d !== undefined);
    const key = JSON.stringify([body.room, body.sector, body.exits]);
    const newData = key !== previousKey;
    previousKey = key;
    const queued = queue.shift() ?? null;
    if (queued !== null) headSince = at;
    const move = dark ? null : queued;
    dark = false;

    const read = readRoomText(roomViewLines(buffer), body.room);
    buffer = [];
    const printed = read.description === undefined ? undefined : normalizeDescription(read.description);
    // a view with no text says nothing about the description; with new room data the old text belongs to another view
    const newText = printed !== undefined && previousDescription !== undefined && printed !== previousDescription;
    previousDescription = printed ?? (newData ? undefined : previousDescription);
    const changed = newData || (options.descriptionChanges === true && newText);
    const rows = byTitle.get(normalizeTitle(body.room)) ?? [];
    const day = new Date(at).toISOString().slice(0, 10);
    const located = locate(
      state,
      { exits, move, changed, ...(read.description === undefined ? {} : { description: read.description }) },
      withVariants(rows, day),
      lookups,
      rules,
    );
    state = located.state;
    if (options.variants === true && located.result.kind === 'unique') {
      const id = located.result.rooms[0].id;
      const known = rows.find((r) => r.id === id) as RoomRow;
      if (isExitVariant(exits, known.exits))
        sightings.set(id, seeVariant(sightings.get(id) ?? [], exitMask(exits), day));
      const printedText = read.description === undefined ? '' : normalizeDescription(read.description);
      // only a room that has a description of its own to differ from
      if (
        printedText !== '' &&
        known.description !== undefined &&
        normalizeDescription(known.description) !== printedText
      )
        texts.set(id, seeVariant(texts.get(id) ?? [], hashText(printedText), day));
    }

    // before the arrival filter: a `look` prints the room again, and its text counts even when nothing moved
    options.onView?.({
      day,
      title: body.room,
      exits,
      ...(read.description === undefined ? {} : { description: read.description }),
      sureRoomId: located.result.sure ? located.result.rooms[0].id : null,
      titled: rows.map((r) => r.id),
      arrival: move !== null || changed,
      move,
    });

    if (move === null && !changed) return; // the game repeats the room data before every prompt: not an arrival
    report.arrivals += 1;
    if (move === null) report.withoutMove += 1;
    else report.withMove += 1;
    if (move === null) chain = [];
    if (rows.length === 0) {
      report.offMap += 1;
      lastArea = undefined;
      chain = [];
      return;
    }
    report.onMap += 1;
    if (!rows.some((r) => r.exits.length === exits.length && r.exits.every((d) => exits.includes(d))))
      report.noExactExits += 1;
    bucket(report.titleRule, titleRuleCount(rows, exits));
    bucket(report.locator, located.result.rooms.length);
    if (located.result.contradicted) {
      report.contradictions += 1;
      lost = true;
    }
    if (located.result.sure) {
      report.sure += 1;
      if (lost) report.recoveries += 1;
      lost = false;
    }
    const claim = located.result.sure ? located.result.rooms[0].id : null;
    if (located.result.refined) report.refined += 1;
    if (located.result.capped) report.capped += 1;
    const counted = countersFor(at, claim, rows);
    for (const counts of counted) {
      counts.arrivals += 1;
      if (read.description !== undefined) counts.described += 1;
      if (located.result.rooms.length === 1) counts.one += 1;
      if (claim !== null) counts.sure += 1;
      if (located.result.contradicted) counts.contradicted += 1;
      if (located.result.refined) counts.refined += 1;
      if (located.result.capped) counts.capped += 1;
    }
    chain.push({ matches: rows.map((r) => r.id), move, claim, counted });
    if (chain.length > MAX_CHAIN) chain.shift();
    if (rows.length === 1) checkBack(rows[0].id);
  }

  return {
    line(raw) {
      if (raw.trim() === '') return;
      let record: { type?: unknown; timestamp?: unknown; payload?: unknown };
      try {
        record = JSON.parse(raw) as typeof record;
      } catch {
        report.unreadable += 1;
        return;
      }
      const at = Date.parse(String(record.timestamp));
      const payload = record.payload as { host?: unknown; port?: unknown; data?: unknown } | string | undefined;
      if (record.type === 'game:remote-server:connect') {
        reset();
        inTarget =
          typeof payload === 'object' && options.targets.includes(`${String(payload.host)}:${String(payload.port)}`);
        return;
      }
      if (record.type === 'game:server:connection:client-closed') {
        reset();
        inTarget = false;
        return;
      }
      if (!inTarget || !Number.isFinite(at)) return;
      expire(at);
      if (record.type === 'game:client:input') {
        try {
          const body = JSON.parse(String(payload)) as { type?: unknown; data?: unknown };
          if (body.type === 'data' && typeof body.data === 'string') command(body.data, at);
        } catch {
          report.unreadable += 1;
        }
        return;
      }
      if (typeof payload !== 'object' || typeof payload.data !== 'string') return;
      if (record.type === 'game:remote-server:raw') text(payload.data, at);
      else if (record.type === 'game:remote-server:gmcp' && payload.data.startsWith('room_data'))
        room(payload.data, at);
    },
    report: () => ({
      ...report,
      locator: { ...report.locator },
      titleRule: { ...report.titleRule },
      halves: copyHalves(report.halves),
      areas: Object.fromEntries(Object.entries(report.areas).map(([id, halves]) => [id, copyHalves(halves)])),
    }),
  };
}
