import type { FeedEvent } from '@shatteredarchive/copilot-core';
import { Pipeline } from '../tail/pipeline.js';
import { playDay } from './feed.js';
import { connectTarget, DSL_TARGET } from './replay.js';

const CONNECT = '"type":"game:remote-server:connect"';
const CLOSED = '"type":"game:server:connection:client-closed"';
const BATCH = 2000;

/** The typed verbs counted. A typed exit is a verb and the words after it (`enter tempest`); a bare compass move is the replay's business. */
export const TYPED_VERBS: readonly string[] = ['enter'];
/** A typed exit is offered for publication only when seen at least this often, on at least this many separate days (E8, MAPID-11). */
export const MIN_SIGHTINGS = 3;
export const MIN_DAYS = 2;
/** The longest words a typed command may have: the map file's own limit (`LIMITS.command`). */
const MAX_COMMAND = 80;
const WORDS = /^[a-z][a-z0-9'-]*( [a-z0-9'-]+)*$/;

export interface TypedExitCounters {
  /** Records read. */
  lines: number;
  /** Connections seen, by `host:port`. Printed before anything is used, so a wrong target is seen at once (E20). */
  connections: Record<string, number>;
  /** DSL connections that were counted. */
  counted: number;
}

/** One typed exit: where it was typed, where the character stood afterwards, and how often. Nothing else is kept. */
export interface TypedExit {
  from: string;
  to: string;
  /** The longest form seen (`enter tempest` when `enter t` and `enter tem` were also seen): the form the owner confirms. */
  command: string;
  count: number;
  /** Separate play days it was seen on. */
  days: number;
  firstDay: string;
  /** `YYYY-MM`: the month is enough to tell a live exit from a retired one. */
  lastMonth: string;
  /** Every spelling seen with its count (the abbreviations). */
  variants: { command: string; count: number }[];
  meetsThreshold: boolean;
}

interface Seen {
  count: number;
  days: Set<string>;
}

interface Stand {
  title: string;
  key: string;
}

/** The typed command a player's line is, lower-cased with single spaces, or undefined when it is anything else (a compass move, a chat line). */
export function typedCommand(line: string): string | undefined {
  const text = line.trim().toLowerCase().replace(/\s+/g, ' ');
  if (text.length === 0 || text.length > MAX_COMMAND || !WORDS.test(text)) return undefined;
  const [verb, ...rest] = text.split(' ');
  return TYPED_VERBS.includes(verb) && rest.length > 0 ? text : undefined;
}

/**
 * Counts the typed exits of the DSL's players from the OFFLINE game-server logs (the same jsonl `Replay` reads): `enter tempest` typed in one room
 * and a different room shown next. The replay never makes a link of these (only a bare compass move does), so this is where they are found.
 *
 * Rules: only a connection to the DSL's own port is read; nothing before the login counts (a name and a password are typed there); a typed command
 * counts only when it was the ONE command since the previous room and the room shown afterwards differs from the one it was typed in (a refused
 * `enter` shows the same room, or none); the result holds room titles, the command, counts and days. No character name and no line of text.
 */
export class TypedExitCounter {
  readonly counters: TypedExitCounters = { lines: 0, connections: {}, counted: 0 };
  /** `from|to|verb` to the spellings of its words. */
  private readonly seen = new Map<string, { from: string; to: string; verb: string; words: Map<string, Seen> }>();
  private inTarget = false;
  private batch: string[] = [];
  private pipeline: Pipeline = this.newPipeline();
  private loggedIn = false;
  private stand: Stand | undefined;
  private commands: string[] = [];

  /** One record of a jsonl file, oldest first. */
  async line(raw: string): Promise<void> {
    this.counters.lines += 1;
    if (raw.includes(CONNECT)) {
      await this.finish();
      const target = connectTarget(raw);
      this.counters.connections[target] = (this.counters.connections[target] ?? 0) + 1;
      this.inTarget = target === DSL_TARGET;
      if (this.inTarget) {
        this.counters.counted += 1;
        this.pipeline = this.newPipeline();
      }
    }
    if (!this.inTarget || !raw.startsWith('{"type":"game:')) return;
    this.batch.push(raw);
    if (raw.includes(CLOSED)) await this.finish();
    else if (this.batch.length >= BATCH) await this.drain();
  }

  /** Ends the connection being read (call after the last record of the last file). */
  async finish(): Promise<void> {
    if (!this.inTarget) return;
    await this.drain();
    this.inTarget = false;
    this.loggedIn = false;
    this.stand = undefined;
    this.commands = [];
  }

  private newPipeline(): Pipeline {
    return new Pipeline({ onFeed: (events) => this.handle(events), ringMaxEvents: 1 });
  }

  private async drain(): Promise<void> {
    const lines = this.batch;
    this.batch = [];
    await this.pipeline.ingest(lines);
  }

  private handle(events: readonly FeedEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'login':
          this.loggedIn = true;
          this.stand = undefined;
          this.commands = [];
          break;
        case 'session':
          this.loggedIn = false;
          this.stand = undefined;
          this.commands = [];
          break;
        case 'command':
          if (this.loggedIn) this.commands.push(event.command);
          break;
        case 'room': {
          if (!this.loggedIn) break;
          const key = `${event.room}|${[...event.exits]
            .map((e) => e.trim().toUpperCase())
            .sort()
            .join(',')}`;
          const typed = this.commands.length === 1 ? typedCommand(this.commands[0]) : undefined;
          if (typed !== undefined && this.stand !== undefined && this.stand.key !== key)
            this.count(this.stand.title, typed, event.room, playDay(event.at));
          this.stand = { title: event.room, key };
          this.commands = [];
          break;
        }
        default:
          break;
      }
    }
  }

  private count(from: string, command: string, to: string, day: string): void {
    const [verb, ...rest] = command.split(' ');
    const words = rest.join(' ');
    const id = `${from}|${to}|${verb}`;
    let entry = this.seen.get(id);
    if (entry === undefined) {
      entry = { from, to, verb, words: new Map() };
      this.seen.set(id, entry);
    }
    const spelling = entry.words.get(words) ?? { count: 0, days: new Set<string>() };
    spelling.count += 1;
    spelling.days.add(day);
    entry.words.set(words, spelling);
  }

  /** The typed exits found, most seen first. A spelling that begins another spelling of the same exit (`t`, `tem`, `tempest`) is counted with the longest. */
  exits(): TypedExit[] {
    const out: TypedExit[] = [];
    for (const { from, to, verb, words } of this.seen.values()) {
      const spellings = [...words.keys()].sort((a, b) => b.length - a.length || a.localeCompare(b));
      const groups = new Map<string, string[]>();
      for (const spelling of spellings) {
        const head = spellings.find((longer) => longer.startsWith(spelling) && groups.has(longer));
        if (head === undefined) groups.set(spelling, [spelling]);
        else groups.get(head)!.push(spelling);
      }
      for (const [head, members] of groups) {
        const days = new Set<string>();
        let count = 0;
        for (const member of members) {
          const spelling = words.get(member)!;
          count += spelling.count;
          for (const day of spelling.days) days.add(day);
        }
        const sorted = [...days].sort();
        out.push({
          from,
          to,
          command: `${verb} ${head}`,
          count,
          days: days.size,
          firstDay: sorted[0],
          lastMonth: sorted[sorted.length - 1].slice(0, 7),
          variants: members
            .map((member) => ({ command: `${verb} ${member}`, count: words.get(member)!.count }))
            .sort((a, b) => b.count - a.count || a.command.localeCompare(b.command)),
          meetsThreshold: count >= MIN_SIGHTINGS && days.size >= MIN_DAYS,
        });
      }
    }
    return out.sort((a, b) => b.count - a.count || a.from.localeCompare(b.from) || a.command.localeCompare(b.command));
  }
}
