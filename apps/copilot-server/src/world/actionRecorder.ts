import { recordSteps, type AuditStep, type FeedEvent } from '@shatteredarchive/copilot-core';
import { Pipeline } from '../tail/pipeline.js';
import { connectTarget, DSL_TARGET } from './replay.js';

const CONNECT = '"type":"game:remote-server:connect"';
const CLOSED = '"type":"game:server:connection:client-closed"';
const BATCH = 2000;

export interface RecorderCounters {
  /** Records read. */
  lines: number;
  /** Connections seen, by `host:port`. */
  connections: Record<string, number>;
  /** DSL connections that were recorded. */
  recorded: number;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Records what a player did on the DSL from the OFFLINE game-server logs (the same jsonl `Replay` reads), one connection at a time, into
 * `AuditStep`s (auditing mode, docs/copilot/auditing.md). Only a connection to the DSL's own port is recorded; a connection to the Simulacrum or
 * any other target adds nothing, and nothing here talks to a game.
 *
 * Privacy: nothing typed before the login is kept (a name and a password), and the character's name, read from the login event, is replaced by
 * `<name>` in every recorded line before the connection's steps are handed out.
 */
export class ActionRecorder {
  readonly steps: AuditStep[] = [];
  readonly counters: RecorderCounters = { lines: 0, connections: {}, recorded: 0 };
  private inTarget = false;
  private batch: string[] = [];
  private events: FeedEvent[] = [];
  private pipeline: Pipeline | undefined;

  /** One record of a jsonl file, oldest first. */
  async line(raw: string): Promise<void> {
    this.counters.lines += 1;
    if (raw.includes(CONNECT)) {
      await this.finish();
      const target = connectTarget(raw);
      this.counters.connections[target] = (this.counters.connections[target] ?? 0) + 1;
      this.inTarget = target === DSL_TARGET;
      if (this.inTarget) this.pipeline = new Pipeline({ onFeed: (events) => void this.events.push(...events), ringMaxEvents: 1 });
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
    const events = this.events;
    this.events = [];
    this.pipeline = undefined;
    this.inTarget = false;
    const login = events.find((e): e is Extract<FeedEvent, { type: 'login' }> => e.type === 'login');
    const name = login?.name;
    // no login means nothing was played, so there is nothing to scrub: the pattern then matches nothing
    const pattern = new RegExp(name === undefined ? '(?!)' : escapeRegExp(name), 'gi');
    const steps = recordSteps(events, { scrub: (line) => line.replace(pattern, '<name>') });
    if (steps.length > 0) this.counters.recorded += 1;
    for (const step of steps) this.steps.push({ ...step, index: this.steps.length });
  }

  private async drain(): Promise<void> {
    // a batch only fills while a DSL connection is being read, which is when the pipeline exists
    if (this.batch.length === 0) return;
    const lines = this.batch;
    this.batch = [];
    await this.pipeline!.ingest(lines);
  }
}
