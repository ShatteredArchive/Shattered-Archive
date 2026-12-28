// apps/game-client/src/features/terminal/lineAssembler.ts
//
// Turns the game's raw output chunks into whole, plain-text lines. A chunk can end in the middle of a line, a colour code or a
// bell sequence, so the unfinished text is kept raw and cleaned only once it is joined.

/** Longest unfinished line kept; a longer one is dropped whole, up to its newline. */
export const MAX_PARTIAL_LINE = 4096;

// OSC (ended by BEL or ESC \) goes before the bell: its BEL is its terminator.
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
const CSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const NOISE = /[\u0007\r]/g;

export function cleanLine(line: string): string {
  return line.replace(OSC, '').replace(CSI, '').replace(NOISE, '');
}

export type LineAssembler = {
  /** The lines completed by this chunk. */
  push(chunk: string): string[];
  /** The text after the last newline (a prompt, or a line still arriving). */
  unfinished(): string;
  reset(): void;
};

export function createLineAssembler(maxPartial: number = MAX_PARTIAL_LINE): LineAssembler {
  let pending = '';
  let overflowed = false;

  return {
    push(chunk) {
      const parts = chunk.split('\n');
      const lines: string[] = [];

      for (let i = 0; i < parts.length; i += 1) {
        if (i > 0) {
          if (!overflowed) lines.push(cleanLine(pending));
          pending = '';
          overflowed = false;
        }
        if (overflowed) continue;

        pending += parts[i];
        if (pending.length > maxPartial) {
          pending = '';
          overflowed = true;
        }
      }

      return lines;
    },
    unfinished: () => cleanLine(pending),
    reset() {
      pending = '';
      overflowed = false;
    },
  };
}
