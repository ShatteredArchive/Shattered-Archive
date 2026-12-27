// apps/game-client/src/features/autoleveling/autoleveling-queue.ts

/**
 * The game's input queue, as automation has to reason about it. The MUD works through the character's commands strictly in order, and each cast
 * holds the queue for about three seconds, so a command sent behind a burst of casts is answered only when the queue reaches it. Two things follow:
 *
 *  - how long the game is still busy with what was sent (the command log: an estimate, used to lengthen a reply wait), and
 *  - when it has answered everything sent so far (the drain barrier: a cheap command whose answer, because the queue is in order, can only
 *    arrive after every command sent before it has been dealt with). A prompt count or a quiet clock cannot say that, because ticks, channel
 *    lines and other senders' answers arrive in the meantime (RUNLOOP-16).
 *
 * The quest bot uses this module. The Autopilot keeps its own queue handling (autoleveling-engine.ts, `hasQueueBuildup`).
 */

import { ListenEvent } from '../event-emitter/event-dispatcher';
import { BUFF_CATALOG } from './autoleveling-buff-catalog';
import { abilityNameFromCommand, lagAllowanceMs, type SentCommand } from './autoleveling-lag';

/** What a cast holds the game's queue for when nothing better is known: the measured median of every cast. */
export const DEFAULT_CAST_LAG_MS = 3_100;

/** The longest a barrier waits for its answer. A stall this long is not lag: the caller carries on in its checked way. */
export const BARRIER_CEILING_MS = 180_000;

/** The sentinel: a command that costs the game nothing and answers with a block whose first line is recognisable. Only a live run proves it is answered in order. */
export const BARRIER_COMMAND = 'worth';
export const BARRIER_REPLY = /^Your current worth:/i;

/** The event the connection dispatches once for every line that really reaches the game (hooks/useGameConnection.ts). */
export const COMMAND_SENT_EVENT = 'shatteredarchive:command-sent';

/** Only commands this recent can still be in the game's queue (the same horizon as `lagAllowanceMs`). */
const KEEP_MS = 30_000;

const CAST_COMMAND = /^(?:cast|c)\s+\S/i;

/**
 * How long a command keeps the game busy, in milliseconds. A cast: the buff catalog's measured figure for the spell, else DEFAULT_CAST_LAG_MS.
 * Everything else (moves, looks, the sentinel, unknown words) counts 0: a lag nobody measured is not guessed above the floor. The text may end
 * in CR LF; empty text (a hidden input) is 0.
 */
export function lagOfCommand(text: string): number {
  const cmd = String(text ?? '').trim();
  if (!cmd || !CAST_COMMAND.test(cmd)) return 0;
  const spell = abilityNameFromCommand(cmd);
  const entry = BUFF_CATALOG.find((e) => abilityNameFromCommand(e.cmd) === spell);
  return entry?.lagSec === undefined ? DEFAULT_CAST_LAG_MS : Math.round(entry.lagSec * 1000);
}

export interface CommandLog {
  /** Notes a command the game was sent. Commands that carry no lag are not kept. */
  record(text: string): void;
  /** How long the game is still expected to be busy, at most MAX_LAG_ALLOWANCE_MS. 0 when nothing is queued. */
  allowanceMs(): number;
  /** The game has answered everything sent so far: nothing is queued any more. */
  markDrained(): void;
  reset(): void;
}

export function createCommandLog(deps: { now?: () => number } = {}): CommandLog {
  const now = deps.now ?? Date.now;
  let sends: SentCommand[] = [];
  return {
    record(text) {
      const lagMs = lagOfCommand(text);
      if (lagMs <= 0) return;
      const at = now();
      sends = [...sends.filter((s) => at - s.at <= KEEP_MS), { at, lagMs }];
    },
    allowanceMs: () => lagAllowanceMs(sends, now()),
    markDrained() {
      sends = [];
    },
    reset() {
      sends = [];
    },
  };
}

let shared: { log: CommandLog; stop: () => void } | null = null;

/**
 * The one command log of the app, fed by the connection's `command-sent` event. Exactly one owner listens (EVENTBUS-02): the quest engine and
 * the route walker both read it. The listener has its own key, so an app listener with the default key still gets every event (EVENTBUS-01).
 */
export function sharedCommandLog(): CommandLog {
  if (shared) return shared.log;
  const log = createCommandLog();
  const stop = ListenEvent<{ text?: unknown }>(COMMAND_SENT_EVENT, (payload) => log.record(String(payload?.text ?? '')), {
    key: 'commandLog::command-sent',
  });
  shared = { log, stop };
  return log;
}

/** Test seam: drops the shared log and its listener, so a test starts from an empty queue. */
export function __resetSharedCommandLogForTests(): void {
  shared?.stop();
  shared = null;
}

export type DrainResult = 'drained' | 'ceiling';

export interface DrainBarrier {
  /**
   * Sends the sentinel and calls `done` when the game answers it ('drained') or after the ceiling ('ceiling'). A drain asked for while one is
   * pending joins it: one sentinel is in flight at a time.
   */
  drain(done: (result: DrainResult) => void): void;
  /** Every plain game line goes here. The answer closes a pending barrier; with none open it does nothing (the player typed `worth`, a plugin asked). */
  note(plain: string): void;
  /** Drops a pending barrier without calling `done`: stop, emergency stop, connection close. Its sentinel's answer, and any stray's, is still counted off (see `stray`). */
  cancel(): void;
  pending(): boolean;
  /**
   * The owner sent a `worth` of its own that is not a sentinel (the hand-in's, which reads the quest points). The game answers in order, so its answer
   * comes BEFORE the answer of a sentinel sent after it, and would close that barrier while the commands sent in between are still queued (a walk
   * back started with the whole gem-store walk queued, 2026-12-26). The next answer is taken as the stray's and closes nothing. A stray whose answer
   * has not come in STRAY_MS is forgotten, so a lost answer cannot hold a barrier until its ceiling.
   */
  stray(): void;
  /** Forgets every stray: a new connection starts with an empty queue. */
  reset(): void;
}

/** How long a stray `worth` is waited for: the longest queue the quest bot sends (a home path and a hand-in) is answered well inside it. */
export const STRAY_WORTH_MS = 30_000;

export interface DrainBarrierDeps {
  send: (command: string) => void;
  /** Told when the game has answered everything sent so far. */
  log: Pick<CommandLog, 'markDrained'>;
  ceilingMs?: number;
  /** The clock the strays are aged by. Default `Date.now`. */
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

export function createDrainBarrier(deps: DrainBarrierDeps): DrainBarrier {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((id) => clearTimeout(id));
  const ceilingMs = deps.ceilingMs ?? BARRIER_CEILING_MS;
  const now = deps.now ?? (() => Date.now());
  let waiting: Array<(result: DrainResult) => void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** When each stray `worth` was sent, oldest first. */
  let strays: number[] = [];

  const stopTimer = (): void => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const finish = (callbacks: Array<(result: DrainResult) => void>, result: DrainResult): void => {
    waiting = null;
    stopTimer();
    if (result === 'drained') deps.log.markDrained();
    // a sentinel given up on may still be answered: that answer is not the next sentinel's
    else strays.push(now());
    for (const done of callbacks) done(result);
  };

  return {
    drain(done) {
      if (waiting) {
        waiting.push(done);
        return;
      }
      const callbacks = [done];
      waiting = callbacks;
      timer = setTimer(() => finish(callbacks, 'ceiling'), ceilingMs);
      deps.send(BARRIER_COMMAND);
    },
    note(plain) {
      if (!BARRIER_REPLY.test(plain)) return;
      strays = strays.filter((at) => now() - at < STRAY_WORTH_MS);
      if (strays.length > 0) {
        strays.shift(); // the answer of a worth that was sent before the sentinel: it says nothing about what came after it
        return;
      }
      if (waiting) finish(waiting, 'drained');
    },
    cancel() {
      stopTimer();
      // the sentinel is still in the game's queue: its answer will come, and it must not close the next barrier (which sends its own, behind more commands)
      if (waiting !== null) strays.push(now());
      waiting = null;
    },
    pending: () => waiting !== null,
    stray() {
      strays.push(now());
    },
    reset() {
      strays = [];
    },
  };
}
