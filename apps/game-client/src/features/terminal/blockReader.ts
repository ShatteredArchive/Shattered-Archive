// apps/game-client/src/features/terminal/blockReader.ts
//
// Reads a multi-line answer from the game, line by line, and hands it over only once it is complete: the game's pager can
// cut it into pages, and the player can quit the pager before the end.

const PAUSE = /^\s*\[(?:Hit Return to continue|Push Enter to Continue)\]/i;

export type Block<T> = {
  /** The line opens a block; anything collected before it is dropped. */
  starts(line: string, reading: boolean): boolean;
  /** Takes a line of the block; false when the line is not part of it. */
  take(line: string): boolean;
  /** Whether an unfinished line may still turn out to belong. */
  mayContinue(unfinished: string): boolean;
  /** The finished block, or null when there is nothing worth keeping. */
  result(): T | null;
  clear(): void;
};

export type BlockReader<T> = {
  /** A whole line. Returns the block when this line ends it. */
  line(line: string): T | null;
  /** The text after the last newline: a prompt ends a block the game did not close with a blank line. */
  idle(unfinished: string): T | null;
  /** A command typed at the pager quits it, so the rest never comes. */
  commandSent(text: string): void;
  reset(): void;
  reading(): boolean;
};

export function createBlockReader<T>(block: Block<T>): BlockReader<T> {
  let state: 'off' | 'on' | 'paused' = 'off';

  const reset = (): void => {
    state = 'off';
    block.clear();
  };

  const finish = (): T | null => {
    const result = block.result();
    reset();
    return result;
  };

  return {
    line(raw) {
      // the pager's prompt has no newline of its own, so the next page starts on the same line
      let text = raw.trimEnd();
      if (PAUSE.test(text)) {
        if (state === 'off') return null;
        state = 'paused';
        text = text.replace(PAUSE, '');
        if (!text) return null;
      }

      if (block.starts(text, state !== 'off')) {
        block.clear();
        state = 'on';
        block.take(text);
        return null;
      }
      if (state === 'off') return null;

      if (block.take(text)) {
        state = 'on';
        return null;
      }
      return state === 'paused' && !text ? null : finish();
    },
    idle(unfinished) {
      if (state === 'off' || !unfinished.trim()) return null;
      if (PAUSE.test(unfinished)) {
        // the rest of the line, if any, is the next page still arriving
        state = 'paused';
        return null;
      }
      return block.mayContinue(unfinished) ? null : finish();
    },
    commandSent(text) {
      if (state === 'paused' && text.trim()) reset();
    },
    reset,
    reading: () => state !== 'off',
  };
}
