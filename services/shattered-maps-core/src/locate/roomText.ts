/**
 * What the game's own text says about the room just printed: the title line, the description and the `[Exits: ...]` line.
 *
 * The room data (GMCP) arrives AFTER the room's text and just before the prompt, so a view is the lines that came since the previous
 * prompt, command or room. The text is trusted only when it can be tied to the room data: a line equal to its title, then an exits line.
 * Otherwise nothing is read and the result says why, so a wrong parse never describes a room.
 *
 * Shared by the Copilot world memory (log feed), the game client (live lines) and the log replay, so all three read a room the same way.
 */

import { LIMITS } from '../schema.js';

export type RoomTextKind =
  /** The title and the exits line were found. */
  | 'ok'
  /** No text came before the room data (brief mode, a run of identical rooms). */
  | 'absent'
  /** The text says the room is too dark to see, and has no exits line. */
  | 'dark'
  /** There was text, but no title line equal to the room name, or no exits line: ignored, not guessed. */
  | 'disagrees';

export interface RoomText {
  text: RoomTextKind;
  /** Set only when `text` is `ok` and something is printed between the title and the exits line. */
  description?: string;
  /** The exits line as printed (trimmed), when `text` is `ok`. */
  exitsLine?: string;
  /** Positions of the title and exits lines in the lines given, when `text` is `ok`. */
  titleAt?: number;
  exitsAt?: number;
}

/** Lines kept for one view at most (a very long text is cut at the start). */
export const MAX_VIEW_LINES = 400;

const PROMPT = /^<\s*\d+\/\d+\s*hp\b/;
const EXITS_LINE = /^\s*\[\s*Exits:/i;
const DARK = /pitch black|too dark|it is dark|can'?t see|cannot see/i;

const CSI_WITH_BREAKS = /\u001b\[[0-9;\r\n]*[A-Za-z]/g;
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
const CSI = /\u001b\[[0-9;?]*[A-Za-z]/g;
const BELL_AND_RETURN = /[\u0007\r]/g;

/**
 * The visible text: a colour code cut by a line wrap is rejoined first, then operating-system commands (which END with the bell
 * character) are removed before any bell on its own, then colour codes and carriage returns. The input is not changed: keep it for display.
 */
export function plainRoomText(text: string): string {
  return text
    .replace(CSI_WITH_BREAKS, (sequence) => sequence.replace(/[\r\n]+/g, ''))
    .replace(OSC, '')
    .replace(CSI, '')
    .replace(BELL_AND_RETURN, '');
}

/** The lines of one view: plain text, only what follows the last prompt, trailing empty lines dropped. */
export function roomViewLines(raw: readonly string[]): string[] {
  // a line with only blanks is kept as it is (an indented blank line means something); any other line loses its trailing blanks
  let lines = raw.map((line) => {
    const text = plainRoomText(line);
    return text.trim() === '' ? text : text.trimEnd();
  });
  if (lines.length > MAX_VIEW_LINES) lines = lines.slice(lines.length - MAX_VIEW_LINES);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (PROMPT.test(lines[i].trim())) {
      lines = lines.slice(i + 1);
      break;
    }
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop(); // an indented blank line at the end still counts
  return lines;
}

function lastIndexWhere(lines: readonly string[], test: (line: string) => boolean, before = lines.length): number {
  for (let i = Math.min(before, lines.length) - 1; i >= 0; i -= 1) if (test(lines[i])) return i;
  return -1;
}

function sameTitle(a: string, b: string): boolean {
  return a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** The description's lines, trimmed, runs of empty lines made one, cut at the schema's limit. */
function describe(lines: readonly string[]): string | undefined {
  const out: string[] = [];
  for (const line of lines) {
    const text = line.trim();
    if (text === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(text);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  const joined = out.join('\n');
  return joined === '' ? undefined : joined.slice(0, LIMITS.description);
}

/** Reads the view lines (from `roomViewLines`) of the room called `title`. */
export function readRoomText(lines: readonly string[], title: string): RoomText {
  if (lines.length === 0) return { text: 'absent' };
  const exitsAt = lastIndexWhere(lines, (line) => EXITS_LINE.test(line));
  if (exitsAt < 0) return { text: lines.some((line) => DARK.test(line)) ? 'dark' : 'disagrees' };
  const titleAt = lastIndexWhere(lines, (line) => sameTitle(line, title), exitsAt);
  if (titleAt < 0) return { text: 'disagrees' };
  const result: RoomText = { text: 'ok', titleAt, exitsAt, exitsLine: lines[exitsAt].trim() };
  const description = describe(lines.slice(titleAt + 1, exitsAt));
  if (description !== undefined) result.description = description;
  return result;
}
