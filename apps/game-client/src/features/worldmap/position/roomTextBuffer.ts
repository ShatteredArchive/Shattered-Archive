// apps/game-client/src/features/worldmap/position/roomTextBuffer.ts
//
// The game's text since the last command or room arrival, as plain lines. The room's description is printed BEFORE the room data
// arrives, so this is what the arrival is read against (shattered-maps-core readRoomText). Only used to tell rooms apart: it is never
// shown, stored or sent.

import { plainRoomText } from '@shatteredarchive/shattered-maps-core';

export const MAX_BUFFERED_LINES = 400;
/** An unfinished line is not allowed to grow without end. */
const MAX_PARTIAL_CHARS = 4_000;

export interface RoomTextBuffer {
  /** One chunk of game text; chunks are not line-aligned. */
  push(chunk: string): void;
  /** The finished lines so far, which are then forgotten. The unfinished line (usually the prompt) stays. */
  take(): string[];
  /** Forget everything: a command was sent, or the connection dropped. */
  clear(): void;
}

export function createRoomTextBuffer(): RoomTextBuffer {
  let lines: string[] = [];
  let partial = '';

  return {
    push(chunk) {
      // plain before splitting: a colour code cut by a line wrap is rejoined first
      const joined = plainRoomText(partial + chunk);
      const lastBreak = joined.lastIndexOf('\n');
      partial = joined.slice(lastBreak + 1).slice(-MAX_PARTIAL_CHARS);
      if (lastBreak < 0) return;
      lines = lines.concat(joined.slice(0, lastBreak).split('\n'));
      if (lines.length > MAX_BUFFERED_LINES) lines = lines.slice(-MAX_BUFFERED_LINES);
    },
    take() {
      const taken = lines;
      lines = [];
      return taken;
    },
    clear() {
      lines = [];
      partial = '';
    },
  };
}
