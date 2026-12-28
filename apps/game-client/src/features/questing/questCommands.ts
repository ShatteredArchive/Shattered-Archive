// apps/game-client/src/features/questing/questCommands.ts
//
// The typed `pq` lines: start, resume, stop, status, stats, route, debug, areas. The user-script alias fallback calls this after the
// user's own aliases, so a typed line, an alias body and a timer all arrive the same way. A line that is not one of these is not
// taken and goes to the game untouched: `pq request`, `pq info`, `pq complete` and the rest of the game's own words (E7, E44).

import { getActiveQuestController } from './questController';

/** True when the line was a quest command and has been handled. False with no controller running, or for any other line. */
export function tryQuestCommand(input: string): boolean {
  const controller = getActiveQuestController();
  if (!controller) return false;
  return controller.command(input);
}
