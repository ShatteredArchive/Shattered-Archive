import type { FeedEvent } from '@shatteredarchive/copilot-core';
import {
  DIRECTIONS,
  isDirection,
  readRoomText,
  roomViewLines,
  type ContentKind,
  type Direction,
  type RoomTextKind,
  type VisitEntry,
} from '@shatteredarchive/shattered-maps-core';

/**
 * Turns the feed around one room event into what the room showed.
 *
 * The game sends the room text first (title, description, an `[Exits: ...]` line, the things in the room) and then, just before
 * the prompt, the GMCP `room_data` that the feed reports as a `room` event. So a view is the text lines that came before that
 * event, after the previous prompt and the last command. The GMCP part is exact (title, sector, exits); the text is trusted only
 * when it can be tied to it: a line equal to the GMCP title, then an exits line. Otherwise the text is ignored and the view says why
 * (`text`), so a wrong parse can never put a thing into a room.
 */

/** How the text was read (the shared reader's answer): the description and contents come only from `ok`. */
export type ViewText = RoomTextKind;

export interface ParsedRoomView {
  at: number;
  /** The GMCP room name: the identity key's title. */
  title: string;
  sector: string;
  /** The GMCP exits the map has a slot for, in direction order. */
  exits: Direction[];
  /** GMCP exit names that are not one of the ten slots (kept so a new kind of exit is seen, not lost). */
  unknownExits: string[];
  text: ViewText;
  description?: string;
  /** What the text listed after the exits line. `player` entries are people: callers must not store them. */
  contents: VisitEntry[];
  /** The text had a blank indented line, which the game prints for an object it does not name. */
  unlisted: boolean;
}

/** Where on the screen a line was printed: an indented object line, or an unindented line for a creature or a person. */
export type Placement = 'object' | 'creature';

/** Says what a label is. The default says nothing: every label is `unknown`. */
export type Labeler = (label: string, placement: Placement) => ContentKind;

const LEADING_TAGS = /^(?:\([^)]*\)\s*)+/;
/** Tags only a person can carry. */
const PLAYER_TAG = /\((?:WANTED|KILLER|THIEF|AFK)\)/i;
const ARTICLE = /^(?:a|an|the|some|several|many|two|three|four|five|six)\b/i;
const NAME_SHAPED =
  /^[A-Z][a-z'-]+(?: [A-Z][a-z'-]+){0,2} (?:is|stands|sits|rests|lies|sleeps|floats|hovers|waits|meditates)\b/;
/** The text lines of the view: those since the last command, room or connection change, cleaned by the shared reader. */
function viewLines(events: readonly FeedEvent[], roomAt: number): string[] {
  const collected: string[][] = [];
  for (let i = roomAt - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event.type === 'lines') collected.unshift(event.lines);
    else if (event.type === 'command' || event.type === 'room' || event.type === 'session' || event.type === 'login')
      break;
  }
  return roomViewLines(collected.flat());
}

function lastRoomEvent(events: readonly FeedEvent[]): number {
  for (let i = events.length - 1; i >= 0; i -= 1) if (events[i].type === 'room') return i;
  return -1;
}

function playerLike(raw: string, label: string): boolean {
  if (PLAYER_TAG.test(raw)) return true;
  return !ARTICLE.test(label) && NAME_SHAPED.test(label);
}

export function parseRoomView(
  events: readonly FeedEvent[],
  label: Labeler = () => 'unknown',
): ParsedRoomView | undefined {
  const roomAt = lastRoomEvent(events);
  if (roomAt < 0) return undefined;
  const room = events[roomAt] as Extract<FeedEvent, { type: 'room' }>;

  const wanted = new Set<string>();
  const unknownExits: string[] = [];
  for (const exit of room.exits) {
    const upper = exit.trim().toUpperCase();
    if (isDirection(upper)) wanted.add(upper);
    else unknownExits.push(exit);
  }
  const view: ParsedRoomView = {
    at: room.at,
    title: room.room,
    sector: room.sector,
    exits: DIRECTIONS.filter((d) => wanted.has(d)),
    unknownExits,
    text: 'absent',
    contents: [],
    unlisted: false,
  };

  const read = readViewText(viewLines(events, roomAt), room.room, label);
  view.text = read.text;
  if (read.description !== undefined) view.description = read.description;
  view.contents = read.contents;
  view.unlisted = read.unlisted;
  return view;
}

/** What the text of one view says, for a room whose title is known. */
export interface ViewTextRead {
  text: ViewText;
  description?: string;
  contents: VisitEntry[];
  unlisted: boolean;
}

/**
 * Reads the printed text of a room view (already cleaned by `roomViewLines`) against the room's title: whether it is a room text at all (a
 * refused move prints a sentence with no exits line), its description, and what it lists after the exits line. Used for every view, and by the
 * region tracer for the rooms passed through between two room events.
 */
export function readViewText(lines: readonly string[], title: string, label: Labeler = () => 'unknown'): ViewTextRead {
  const result: ViewTextRead = { text: 'absent', contents: [], unlisted: false };
  const read = readRoomText(lines, title);
  result.text = read.text;
  if (read.exitsAt === undefined) return result;
  if (read.description !== undefined) result.description = read.description;
  for (const raw of lines.slice(read.exitsAt + 1)) {
    if (raw.trim() === '') {
      if (raw.length >= 2) result.unlisted = true; // an indented line with nothing on it: an object the game does not name
      continue;
    }
    const placement: Placement = /^\s{2,}\S/.test(raw) ? 'object' : 'creature';
    const text = raw.trim().replace(LEADING_TAGS, '').trim();
    if (text === '') continue;
    let kind = label(text, placement);
    if (kind === 'unknown' && placement === 'creature' && playerLike(raw, text)) kind = 'player';
    result.contents.push({ label: text, kind });
  }
  return result;
}
