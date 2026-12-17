const DIRECTIONS: Record<string, string> = {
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

const direction = (word: string): string => DIRECTIONS[word] ?? word;

/** One spelling per command, so `Open  East` and `open e` are the same thing: lower case, single spaces, a direction as its letters. */
export function normalizeCommand(command: string): string {
  return command.trim().toLowerCase().split(/\s+/).map(direction).join(' ');
}

/**
 * Drop `open <direction>` where that direction is a listed exit. On the Simulacrum the exit list leaves closed exits out (merc-mud
 * `gmcp_compose.c`), so a listed exit is already open and the command can only answer "It's already open.". Used for the Simulacrum only: what the
 * DSL lists has not been verified.
 */
export function dropOpenExits(commands: readonly string[], exits: readonly string[]): string[] {
  const listed = new Set(exits.map((e) => direction(e.trim().toLowerCase())));
  return commands.filter((command) => {
    const [verb, target, ...rest] = normalizeCommand(command).split(' ');
    return !(verb === 'open' && rest.length === 0 && target !== undefined && listed.has(target));
  });
}
