// apps/game-client/src/features/autoleveling/autoleveling-queue.testkit.ts
//
// Test helper only (nothing in the product imports it). A stand-in for the game's input queue: it works through the commands it is sent strictly
// in order, a cast holds the queue for about 3.1 s and a move for about 0.5 s (both times `scale`), the reply to a command appears when the queue
// reaches it, and a prompt follows each reply. Unrelated prompts, lines and failing casts can be injected. It runs on jest's fake timers.

import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { COMMAND_SENT_EVENT } from './autoleveling-queue';

const CAST = /^(?:cast|c)\s+\S/i;
const MOVE = /^(?:n|s|e|w|u|d|north|south|east|west|up|down|recall)$/i;

/** What the stand-in answers to `worth`: the first line is the one the barrier looks for. */
export const WORTH_LINES = ['Your current worth:', '  Gold: 100', '  Bank: 200', '  Quest points: 3'];

export interface GameQueueSim {
  /**
   * The line reaches the game, as through the connection: the `command-sent` event is dispatched, then the game queues it. `announce` false skips the
   * event, for a sender whose own host already dispatches it (the quest engine test kit).
   */
  send(text: string, announce?: boolean): void;
  /** A tick prompt, as arrives whenever the game feels like it. */
  injectPrompt(): void;
  /** A line nobody here asked for (a channel line, an immortal's line). */
  injectLine(text: string): void;
  /** The `index`-th cast sent (counting from 0, in the order the game gets them) answers "You lost your concentration." */
  failCast(index: number): void;
  /** Every command the game has been sent, in order. */
  readonly sent: string[];
  /** Commands the game has reached (replied to), in order. */
  readonly reached: string[];
  /** How many commands are waiting behind the one being worked on. */
  waiting(): number;
  /** Stops the clock of the queue: nothing more is answered. */
  stop(): void;
}

export interface GameQueueSimOptions {
  /** 1 is the logged game; 2 to 4 stretch every lag. */
  scale?: number;
  /** What a cast holds the queue for at scale 1 (the logged median is about 3.3 s); the default is the engine's 3.1 s. */
  castMs?: number;
  onLine: (text: string) => void;
  onPrompt: () => void;
  /** The answer lines to a command the sim does not know (a gate cast, `pq info`); the default is none. */
  answer?: (command: string) => string[];
  /** Listeners of the host's `onCommandSent`, called with every line sent. */
  onSent?: (text: string) => void;
}

export function createGameQueueSim(options: GameQueueSimOptions): GameQueueSim {
  const scale = options.scale ?? 1;
  const queue: string[] = [];
  const sent: string[] = [];
  const reached: string[] = [];
  const failing = new Set<number>();
  let castsReached = 0;
  let busy = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const lagOf = (cmd: string): number => (CAST.test(cmd) ? (options.castMs ?? 3_100) * scale : MOVE.test(cmd) ? 500 * scale : 0);

  const reply = (cmd: string): void => {
    reached.push(cmd);
    let lines: string[];
    if (/^worth$/i.test(cmd)) lines = WORTH_LINES;
    else if (CAST.test(cmd)) {
      const index = castsReached++;
      lines = failing.has(index) ? ['You lost your concentration.'] : (options.answer?.(cmd) ?? []);
    } else lines = options.answer?.(cmd) ?? [];
    for (const line of lines) options.onLine(line);
    options.onPrompt();
  };

  const pump = (): void => {
    if (busy || stopped) return;
    const cmd = queue.shift();
    if (cmd === undefined) return;
    busy = true;
    reply(cmd);
    const lag = lagOf(cmd);
    const next = (): void => {
      busy = false;
      timer = null;
      pump();
    };
    if (lag <= 0) next();
    else timer = setTimeout(next, lag);
  };

  return {
    send(text, announce = true) {
      const cmd = text.trim();
      sent.push(cmd);
      if (announce) DispatchEvent(COMMAND_SENT_EVENT, { text });
      options.onSent?.(text);
      queue.push(cmd);
      pump();
    },
    injectPrompt: () => options.onPrompt(),
    injectLine: (text) => options.onLine(text),
    failCast: (index) => void failing.add(index),
    sent,
    reached,
    waiting: () => queue.length,
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
