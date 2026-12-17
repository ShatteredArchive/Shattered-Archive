import { stripAnsi } from '../color/ansi.js';
import type { FeedEvent } from '../log/reducer.js';
import type { AuditStep } from './types.js';

export interface RecordOptions {
  /** Applied to every recorded line, for example the privacy scrub. Default: none. */
  scrub?: (line: string) => string;
  /** Most lines kept for one step; a longer answer keeps its first lines. Default 200. */
  maxLines?: number;
}

export const DEFAULT_MAX_STEP_LINES = 200;

/**
 * Turns an ordered feed of ONE connection to the DSL into recorded steps: each command the player sent, with the room before it and the room and
 * lines after it (up to the next command).
 *
 * Nothing before the `login` event is recorded: what a player types there is a name and a password, and the name itself is never kept (the event's
 * `name` is not read). A connect or a close ends the play, so a later reconnect records nothing until its own login. A bare Enter is not a step.
 */
export function recordSteps(events: readonly FeedEvent[], options: RecordOptions = {}): AuditStep[] {
  const scrub = options.scrub ?? ((line: string) => line);
  const maxLines = options.maxLines ?? DEFAULT_MAX_STEP_LINES;
  const steps: AuditStep[] = [];
  let playing = false;
  let room: string | undefined;
  let current: AuditStep | undefined;

  const close = (): void => {
    if (current) steps.push(current);
    current = undefined;
  };

  for (const event of events) {
    switch (event.type) {
      case 'session':
        close();
        playing = false;
        room = undefined;
        break;
      case 'login':
        close();
        playing = true;
        break;
      case 'command': {
        if (!playing) break;
        close();
        const command = event.command.trim();
        if (command === '') break;
        current = { index: steps.length, at: event.at, world: 'dsl', command, expected: { lines: [] } };
        if (room !== undefined) current.roomBefore = room;
        break;
      }
      case 'room':
        room = event.room;
        if (current) current.expected.room = event.room;
        break;
      case 'lines':
        if (!current) break;
        for (const raw of event.lines) {
          if (current.expected.lines.length >= maxLines) break;
          current.expected.lines.push(scrub(stripAnsi(raw)));
        }
        break;
      default:
        break;
    }
  }
  close();
  return steps;
}
