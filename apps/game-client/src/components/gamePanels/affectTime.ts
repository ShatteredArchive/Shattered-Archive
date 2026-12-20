// apps/game-client/src/components/gamePanels/affectTime.ts

/** An effect's duration as the panels word it: the game counts in ticks, and sends a negative number for no end. */
export function ticksLeft(ticks: number): string {
  if (ticks < 0) return 'permanent';
  if (ticks === 0) return 'last tick';
  return ticks === 1 ? '1 tick' : `${ticks} ticks`;
}
