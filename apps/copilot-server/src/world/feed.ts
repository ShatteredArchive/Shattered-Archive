import type { FeedEvent } from '@shatteredarchive/copilot-core';
import { plainRoomText, roomViewLines, type Direction } from '@shatteredarchive/shattered-maps-core';
import { commandDirection } from './direction.js';
import type { ApplyContext, ViewStep } from './memory.js';
import { parseRoomView, type Labeler, type ParsedRoomView } from './parseRoom.js';

/** Where the room views go: the world memory in live play, and for a replay also the Azah tracer (core `AzahTracer`). */
export interface ViewSink {
  apply(view: ParsedRoomView, context: ApplyContext): Promise<unknown>;
  endSession(): void;
  noteRefused(): void;
}

export interface WorldFeedDeps {
  memory: ViewSink;
  /** The registered codename of the character being played (`Base-G`), or undefined when nobody is registered. */
  character: () => string | undefined;
  label: Labeler;
  /** Called on each room view so the label names can be (re)loaded in the background. */
  refreshNames?: () => void;
  /**
   * Called when a connection opens (with the `host:port` it went to, when the log said) or closes (no target), after the memory's session has
   * ended. This is how the sink learns which world the next views are from.
   */
  onSession?: (session: { state: 'connected' | 'closed'; target?: string }) => void;
}

export interface WorldFeed {
  /** Give the memory a batch of feed events. Resolves when every room view in it has been stored (or refused). */
  handle(events: readonly FeedEvent[]): Promise<void>;
}

/** Feed events kept while waiting for the room event that closes a view. Older ones are dropped. */
const MAX_WINDOW = 200;

/**
 * Commands that do not change where the character is: typed between moves they do not spoil a walk (`ApplyContext.steps`), and what they print is not part
 * of any room's text. A command that is not here (a gate, a portal, `flee`, an alias this file cannot know) may move the character, so it does.
 */
const STILL = new Set([
  'look',
  'l',
  'scan',
  'sc',
  'i',
  'inv',
  'inventory',
  'eq',
  'equipment',
  'score',
  'where',
  'who',
  'whois',
  'time',
  'aff',
  'affects',
  'gt',
  'gr',
  'group',
  'say',
  'imp',
  'improve',
  'get',
  'drink',
  'eat',
  'wear',
  'wield',
  'hold',
  'remove',
  'rem',
  'give',
  'drop',
  'put',
  'rest',
  'sleep',
  'sit',
  'stand',
  'wake',
  'land',
  'fly',
  'follow',
  'fol',
  'assist',
  'kill',
  'k',
  'buy',
  'sell',
  'list',
  'worth',
]);
const CASTING = new Set(['c', 'cast', 'ca']);
/** A spell that moves the character is not a still command. */
const CASTS_A_MOVE =
  /gate|teleport|portal|recall|summon|astral|transport|travel|shift|word|bamf|flee|pass|door|dimension|plane/i;

function isStill(command: string): boolean {
  const line = command.trim().toLowerCase();
  const first = line.split(/\s+/, 1).join('');
  return STILL.has(first) || (CASTING.has(first) && !CASTS_A_MOVE.test(line.slice(first.length)));
}

const DIRECTIONS: Readonly<Record<string, Direction>> = {
  north: 'N',
  south: 'S',
  east: 'E',
  west: 'W',
  up: 'U',
  down: 'D',
  northeast: 'NE',
  northwest: 'NW',
  southeast: 'SE',
  southwest: 'SW',
};
const DIRECTION_WORDS = Object.keys(DIRECTIONS).join('|');
/** "You follow <leader>." is what the game prints when the leader moved and the character went with them. */
const FOLLOWS = /^You follow (\S+?)\.$/;
/** Someone leaving the room the character is in: "Name floats north." (a title after the name and a leading "(Red Aura)" are allowed). */
const LEAVES = new RegExp(
  `^(?:\\([^)]*\\)\\s*)*(\\S+)(?: .*)? (?:floats|flies|leaves|walks|runs|rides|swims|sneaks|drifts|crawls|glides|slithers|hops|stumbles|strides|marches|climbs|wanders) (${DIRECTION_WORDS})\\.$`,
);
const ARRIVES =
  /^(?:\([^)]*\)\s*)*\S.* (?:floats|flies|walks|runs|rides|swims|drifts|glides|arrives|hops|crawls) in\.$/;
/** A creature starts with an article, a player or an unseen leader ("Someone") with a name. */
/** The status line the game prints before each output. */
const PROMPT_LINE = /^<\d+\/\d+hp\b/;
const PLAYER_NAME = /^(?!(?:A|An|The|Some)$)[A-Z][A-Za-z'-]*$/;

/** The play day of an event time: the UTC calendar date. */
export function playDay(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

/**
 * Connects the log feed to the world memory. A room view is the text before a `room` event (the GMCP arrives after the room text, just
 * before the prompt), so this keeps the events since the last view and parses them when the `room` event comes.
 *
 * A move is followed (a link is recorded) only when exactly ONE movement command was typed since the previous room event. Several
 * mean a move failed or the character passed through rooms that look alike (the game sends identical room data once, and the feed
 * collapses repeats), so the way the character arrived is not known and no link is guessed.
 *
 * Nothing is stored without a registered character: the memory is per session (the play day plus the codename). A login or a closed
 * connection ends the session.
 */
export function createWorldFeed(deps: WorldFeedDeps): WorldFeed {
  let window: FeedEvent[] = [];
  let moves: Direction[] = [];
  /** The movement commands since the last room event, each with the lines printed after it. */
  let steps: { dir: Direction; chunks: string[][]; followed?: true }[] = [];
  /** A command that was neither a movement nor a look came since the last room event: the steps are not a clean walk. */
  let mixed = false;
  /** The latest command only looked: what it prints belongs to no room. */
  let muted = false;
  /** Players seen leaving the room since the last followed move, by first name (lower case) and the exit they took. */
  let leaving: { who: string; dir: Direction }[] = [];

  /**
   * The exit a followed move took: the leader's own leaving line, else the exit every player seen leaving took. Unknown (undefined) when the leaders left
   * by something that is not an exit (a portal) or the players went different ways.
   */
  const followedExit = (leader: string): Direction | undefined => {
    const own = leaving.filter((l) => l.who === leader.toLowerCase());
    const pool = own.length > 0 ? own.slice(-1) : leaving;
    leaving = [];
    const dirs = new Set(pool.map((l) => l.dir));
    return dirs.size === 1 ? [...dirs][0] : undefined;
  };
  /** The latest command was a movement (so a failed move followed by `recall` is not an arrival by that exit). */
  let lastWasMove = false;

  const reset = (): void => {
    window = [];
    moves = [];
    steps = [];
    mixed = false;
    muted = false;
    leaving = [];
    lastWasMove = false;
    deps.memory.endSession();
  };

  return {
    async handle(events) {
      for (const event of events) {
        switch (event.type) {
          case 'lines': {
            window.push(event);
            // the lines belong to the latest step unless a command that only looked printed them; a followed move starts a step of its own, and the
            // lines of other people leaving or arriving are no part of a room's text
            let owner = steps.length > 0 && !muted ? steps[steps.length - 1] : undefined;
            let chunk: string[] = [];
            const close = (): void => {
              if (owner !== undefined && chunk.length > 0) owner.chunks.push(chunk);
              chunk = [];
            };
            for (const raw of event.lines) {
              const line = plainRoomText(raw).trim(); // colours and aura tags must not hide a line from the patterns
              if (owner?.followed === true && PROMPT_LINE.test(line)) {
                close(); // the next output starts here: what came after the room text of a followed move is not part of it
                owner = undefined;
              }
              const follow = FOLLOWS.exec(line);
              const left = follow === null ? LEAVES.exec(line) : null;
              if (follow !== null) {
                close();
                const dir = followedExit(follow[1]);
                if (dir === undefined) {
                  mixed = true; // the character moved and the way is not known
                  lastWasMove = false;
                  owner = undefined;
                } else {
                  moves.push(dir);
                  owner = { dir, chunks: [], followed: true };
                  steps.push(owner);
                  muted = false;
                  lastWasMove = true;
                }
              } else if (left !== null && PLAYER_NAME.test(left[1])) {
                leaving.push({ who: left[1].toLowerCase(), dir: DIRECTIONS[left[2]] });
              } else if (left === null && !ARRIVES.test(line)) chunk.push(raw);
            }
            close();
            break;
          }
          case 'command': {
            window.push(event);
            const dir = commandDirection(event.command);
            if (dir !== undefined) {
              moves.push(dir);
              steps.push({ dir, chunks: [] });
            } else if (!isStill(event.command)) mixed = true;
            muted = dir === undefined;
            lastWasMove = dir !== undefined;
            break;
          }
          case 'login':
            reset();
            break;
          case 'session':
            reset();
            deps.onSession?.(
              event.target === undefined ? { state: event.state } : { state: event.state, target: event.target },
            );
            break;
          case 'room': {
            window.push(event);
            const view = parseRoomView(window, deps.label);
            const arrivalDir = moves.length === 1 && lastWasMove ? moves[0] : undefined;
            const walked: ViewStep[] | undefined =
              !mixed && steps.length > 0
                ? steps.map((step) => ({ dir: step.dir, lines: roomViewLines(step.chunks.flat()) }))
                : undefined;
            window = [];
            moves = [];
            steps = [];
            mixed = false;
            muted = false;
            leaving = [];
            lastWasMove = false;
            deps.refreshNames?.();
            const character = deps.character();
            if (view === undefined || character === undefined) {
              deps.memory.noteRefused();
              break;
            }
            const day = playDay(event.at);
            await deps.memory.apply(view, {
              day,
              session: `${day}:${character}`,
              ...(arrivalDir === undefined ? {} : { arrivalDir }),
              ...(walked === undefined ? {} : { steps: walked }),
            });
            break;
          }
          default:
            break;
        }
        if (window.length > MAX_WINDOW) window = window.slice(window.length - MAX_WINDOW);
        if (steps.length > MAX_WINDOW) steps = steps.slice(steps.length - MAX_WINDOW);
      }
    },
  };
}
