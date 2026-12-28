// apps/game-client/src/features/questMasterPath.ts
//
// The one place the route feature can read the quest bot's walk from the recall room to the task master (the path the bot walks before `pq complete`),
// for the home the player chose, with their own route edits applied. The plugin registers a provider when it first sees an event; nothing here
// sends anything. Only a path made of moves (a direction, or an `open <direction>` before it) can be followed over the map: a spell, `stand` or an `enter`
// in the list means the path cannot be read as a place, so there is none.

export interface QuestMasterPath {
  /** The home the path belongs to, as the plugin names it. */
  home: string;
  /** The directions to take from the recall room, one per move (`open <direction>` is not a move). */
  directions: string[];
}

const SHORT: Readonly<Record<string, string>> = {
  n: 'n',
  s: 's',
  e: 'e',
  w: 'w',
  u: 'u',
  d: 'd',
  ne: 'ne',
  nw: 'nw',
  se: 'se',
  sw: 'sw',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  up: 'u',
  down: 'd',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
};
const OPEN = /^open\s+\S+$/i;

/** The directions of a command list (short names: `n`, `ne`, `u`), or null when it holds anything but moves and doors to open (or holds no move at all). */
export function directionsOf(commands: readonly string[]): string[] | null {
  const directions: string[] = [];
  for (const raw of commands) {
    const command = raw.trim();
    if (OPEN.test(command)) continue;
    const short = SHORT[command.toLowerCase()];
    if (short === undefined) return null;
    directions.push(short);
  }
  return directions.length > 0 ? directions : null;
}

type Provider = () => QuestMasterPath | null;
let provider: Provider | null = null;

/** The latest registration wins (a plugin reloaded replaces the old one). */
export function setQuestMasterPathProvider(next: Provider | null): void {
  provider = next;
}

/** The path for the home in use now, or null when no plugin has registered or its path is not a walk of moves. */
export function questMasterPath(): QuestMasterPath | null {
  return provider === null ? null : provider();
}
