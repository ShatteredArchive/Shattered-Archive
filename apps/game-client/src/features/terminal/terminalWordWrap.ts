// apps/game-client/src/features/terminal/terminalWordWrap.ts
// Word-boundary wrapping for the terminal: turns each chunk of game output into the text to give `xterm.write`.
//
// xterm.js has no word wrap, it always breaks at the last column. This module counts the cursor column from the text it passes on and,
// when a word runs into the last column, moves the word to the next line with xterm's own cursor controls (go to the word's column,
// erase to the end of the line, newline, replay the word with its colours). Nothing is held back: text is returned as it arrives, so a
// prompt with no newline still shows at once. Text that needs no change comes out byte for byte as it went in.
//
// Only what takes a cell counts: colours, bells, other control characters and every escape sequence are zero width. Anything the
// counter cannot follow (cursor movement, backspace, tab, a character it cannot measure, a resize) makes the column unknown until the
// next newline, and while it is unknown the text passes unchanged. See docs/standards/edge-cases/terminal-write-path.md (TERMW).

/** An unfinished escape sequence is carried to the next chunk; past this many characters it is released as text. */
export const MAX_PENDING_ESCAPE = 64;
/** A word whose replay text is longer than this (zero-width colour codes included) is broken, not moved. */
export const MAX_WORD_REPLAY = 512;
/** Colour codes kept since the last reset; past this only the latest code is kept. */
export const MAX_STYLE = 512;

const ESC = 0x1b;
/** Characters of the Latin range are one cell wide; anything from here up (wide, combining, emoji) is not measured. */
const FIRST_UNMEASURED = 0x300;

type Word = {
  /** Printable characters and colour codes of the word so far: what is replayed when the word is moved. */
  replay: string;
  width: number;
  startCol: number;
  /** The colour codes that were active before the word's first character. */
  styleBefore: string;
  movable: boolean;
  /** Length of `replay` when the word ended at a space held at the last column; -1 while the word is open. Colour codes after it come last. */
  cut: number;
};

/**
 * Where the escape sequence that starts at `at` ends (exclusive), or -1 when the text stops before its end.
 * A malformed sequence ends where it goes wrong, so the scan always makes progress.
 */
function scanEscape(text: string, at: number): number {
  const n = text.length;
  if (at + 1 >= n) return -1;
  const kind = text.charCodeAt(at + 1);

  if (kind === 0x5b) {
    // CSI: parameters 0x30-0x3F, intermediates 0x20-0x2F, one final byte 0x40-0x7E
    let j = at + 2;
    while (j < n && text.charCodeAt(j) >= 0x30 && text.charCodeAt(j) <= 0x3f) j++;
    while (j < n && text.charCodeAt(j) >= 0x20 && text.charCodeAt(j) <= 0x2f) j++;
    if (j >= n) return -1;
    const final = text.charCodeAt(j);
    return final >= 0x40 && final <= 0x7e ? j + 1 : j;
  }

  if (kind === 0x5d) {
    // OSC: ends at BEL or at ESC \
    for (let j = at + 2; j < n; j++) {
      const c = text.charCodeAt(j);
      if (c === 0x07) return j + 1;
      if (c === ESC) {
        if (j + 1 >= n) return -1;
        return text.charCodeAt(j + 1) === 0x5c ? j + 2 : j;
      }
    }
    return -1;
  }

  // Any other form: intermediates 0x20-0x2F, then one final character (ESC ( B, ESC c, ESC M ...)
  let j = at + 1;
  while (j < n && text.charCodeAt(j) >= 0x20 && text.charCodeAt(j) <= 0x2f) j++;
  return j >= n ? -1 : j + 1;
}

const SGR = /^\u001b\[[0-9;]*m$/;

export class WordWrapper {
  /** Cells used on the cursor's line; `cols` means the last cell is filled and xterm wraps on the next character. null = unknown. */
  private col: number | null = 0;
  private word: Word | null = null;
  /** Colour codes active now (since the last reset). */
  private style = '';
  /** Spaces that did not fit and are not written yet: dropped when text follows, written back when a newline follows. */
  private held = 0;
  private carry = '';

  /** The column can no longer be trusted (resize, width or mode change): text passes unchanged until the next newline. */
  public invalidate(): void {
    this.held = 0;
    this.col = null;
    this.word = null;
  }

  public write(chunk: string, cols: number): string {
    const text = this.carry + chunk;
    this.carry = '';

    if (!Number.isFinite(cols) || cols < 2) return this.lose() + text;

    let out = '';
    if (this.col !== null && this.col > cols) out += this.lose();

    const n = text.length;
    let i = 0;
    while (i < n) {
      const code = text.charCodeAt(i);

      if (code === ESC) {
        const end = scanEscape(text, i);
        if (end < 0) {
          const rest = text.slice(i);
          if (rest.length > MAX_PENDING_ESCAPE) out += this.lose() + rest;
          else this.carry = rest;
          break;
        }
        out += this.escape(text.slice(i, end));
        i = end;
        continue;
      }

      const ch = text[i];
      i++;

      if (code === 0x0a || code === 0x0d) {
        out += this.flushHeld() + ch;
        this.word = null;
        this.col = 0;
      } else if (code === 0x08 || code === 0x09 || code >= FIRST_UNMEASURED) {
        // backspace, tab, or a character whose width is not known here: the real cursor may now be anywhere
        out += this.lose() + ch;
      } else if (code < 0x20 || (code >= 0x7f && code < 0xa0)) {
        out += ch; // bell and the other control characters take no cell
      } else if (code === 0x20) {
        out += this.space(cols);
      } else if (this.col === null) {
        out += ch;
      } else {
        if (this.col >= cols) out += this.overflow(cols);
        out += this.place(ch, this.col);
      }
    }
    return out;
  }

  private escape(seq: string): string {
    const kind = seq.charCodeAt(1);
    if (kind === 0x5b) {
      if (!SGR.test(seq)) return this.lose() + seq; // cursor movement, erase, modes: the column is unknown now
      this.applyStyle(seq);
      if (this.word) this.remember(this.word, seq);
      return seq;
    }
    // OSC (a title) and character-set selects take no cell and move nothing; any other form may move the cursor
    if (kind === 0x5d || kind === 0x28 || kind === 0x29 || kind === 0x2a || kind === 0x2b) return seq;
    return this.lose() + seq;
  }

  private applyStyle(seq: string): void {
    const params = seq.slice(2, -1).split(';');
    const first = params[0] === '' ? 0 : Number(params[0]);
    if (first === 0) this.style = params.length > 1 ? seq : '';
    else this.style += seq;
    if (this.style.length > MAX_STYLE) this.style = seq;
  }

  private remember(word: Word, text: string): void {
    if (!word.movable) return;
    word.replay += text;
    if (word.replay.length > MAX_WORD_REPLAY) {
      word.movable = false;
      word.replay = '';
    }
  }

  private space(cols: number): string {
    if (this.col !== null && this.col >= cols) {
      // The word before it ends in the last column. It stays known: if text follows, it is moved too, so a break never leaves a word
      // against the right edge (a line the game ended there itself is not touched, a newline writes the spaces back).
      if (this.word && this.word.cut < 0) this.word.cut = this.word.replay.length;
      this.held++;
      return '';
    }
    this.word = null;
    if (this.col === null) return ' ';
    this.col++;
    return ' ';
  }

  /** What has to be written before a character that would pass the last column: the break, and the word moved when it can be. */
  private overflow(cols: number): string {
    const spaces = this.held;
    this.held = 0;
    const word = this.word;
    // a word that ended in the last column moves only when the line it lands on has room for the space after it
    if (word && word.movable && word.startCol > 0 && word.width < cols && (word.cut < 0 || word.width < cols - 1)) {
      const head = `\u001b[0m\u001b[${word.startCol + 1}G\u001b[K\r\n${word.styleBefore}`;
      if (word.cut < 0) {
        // the character that does not fit belongs to this word: it moves whole
        this.col = word.width;
        word.startCol = 0;
        return head + word.replay;
      }
      // the word ended in the last column and text follows: it moves too, with the spaces that came after it (one column stays free)
      const kept = Math.min(spaces, cols - word.width - 1);
      this.col = word.width + kept;
      this.word = null;
      return head + word.replay.slice(0, word.cut) + ' '.repeat(kept) + word.replay.slice(word.cut);
    }
    // the word starts the line, or it is longer than a line, or it cannot be replayed: break where xterm would
    this.word = null;
    this.col = 0;
    return '\r\n';
  }

  private place(ch: string, col: number): string {
    if (!this.word) {
      this.word = { replay: '', width: 0, startCol: col, styleBefore: this.style, movable: true, cut: -1 };
    }
    this.remember(this.word, ch);
    this.word.width++;
    this.col = col + 1;
    return ch;
  }

  private flushHeld(): string {
    const spaces = ' '.repeat(this.held);
    this.held = 0;
    return spaces;
  }

  /** The column is unknown from here; gives back the spaces that were being held, so the text stays as it came. */
  private lose(): string {
    const spaces = this.flushHeld();
    this.col = null;
    this.word = null;
    return spaces;
  }
}
