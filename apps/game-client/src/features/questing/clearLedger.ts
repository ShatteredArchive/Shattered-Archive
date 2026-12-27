// apps/game-client/src/features/questing/clearLedger.ts
//
// The game's backoff on clearing a quest (`help pquest`, read 2026-12-25): each character has three clears with no wait in a rolling
// 60 minutes; the fourth clear makes the next request wait 1 minute, the fifth 2 minutes, the sixth and later 5 minutes; each successful
// turn-in removes the most recent clear; each clear drops off an hour after it was made; the waits run while logged out.
// The engine keeps its own ledger of when it cleared, so it knows what the game will answer without asking. The game's answer ("Next
// quest in # min # sec.", "You can now quest again.", `pq info`) only corrects it after a disconnect or a lost run; it is never the clock.
// Pure: every function takes the time. The host keeps the list between page loads (`QuestHost.loadClears`, `saveClears`).

export const FREE_CLEARS = 3;
export const CLEAR_WINDOW_MS = 60 * 60_000;
/** The wait after the Nth clear in the window (index = N, capped): none for the first three, then 1, 2 and 5 minutes. */
const WAIT_AFTER_CLEAR_MS = [0, 0, 0, 0, 60_000, 120_000, 300_000];

export interface ClearLedger {
  /** Clears made in the last hour. */
  count(now: number): number;
  /** Clears that can still be made without a wait. */
  freeLeft(now: number): number;
  /** A clear was made: how long the game now makes the player wait before the next request (0: none). */
  record(now: number): number;
  /** The game said the next clear carries no wait: at most FREE_CLEARS - 1 clears can be in the window, so the oldest surplus ones are dropped. */
  assumeFree(now: number): void;
  /** A quest was turned in: the most recent clear is removed. */
  refund(now: number): void;
  /** The times kept, oldest first (what the host stores). */
  times(now: number): number[];
}

/** `initial` is what the host stored; anything that is not a time in the last hour is dropped. */
export function createClearLedger(initial: readonly unknown[] = [], now = Date.now()): ClearLedger {
  let list: number[] = [];
  const keep = (at: number): void => {
    list = list.filter((t) => at - t < CLEAR_WINDOW_MS && t <= at);
  };
  for (const t of initial) if (typeof t === 'number' && Number.isFinite(t)) list.push(t);
  list.sort((a, b) => a - b);
  keep(now);

  return {
    count(at) {
      keep(at);
      return list.length;
    },
    freeLeft(at) {
      keep(at);
      return Math.max(0, FREE_CLEARS - list.length);
    },
    record(at) {
      keep(at);
      list.push(at);
      return WAIT_AFTER_CLEAR_MS[Math.min(list.length, WAIT_AFTER_CLEAR_MS.length - 1)];
    },
    assumeFree(at) {
      keep(at);
      list = list.slice(Math.max(0, list.length - (FREE_CLEARS - 1)));
    },
    refund(at) {
      keep(at);
      list.pop();
    },
    times(at) {
      keep(at);
      return [...list];
    },
  };
}
