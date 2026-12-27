// apps/game-client/src/features/questing/recallKingdom.ts
//
// The name of the kingdom around the room the character's recall leads to, for the best-effort home of a renegade or loner
// (plan P6 step 3). The recall tracker only knows a room it was sure of (MAPID-02), the map says which area the room is in, and the
// site says which areas are kingdoms; any of the three missing means "not known", never a guess. The answer is fetched at most once
// per recall room, and a failed fetch is not repeated for RETRY_MS.

export interface RecallKingdomDeps {
  /** The recall room's map id, or null when it is not known for sure (never recalled, rebound, another world). */
  recallRoomId: () => string | null;
  /** The map area a room belongs to; null when the map has no such room or cannot be reached. */
  areaOfRoom: (roomId: string) => Promise<string | null>;
  /** The name of the kingdom a map area is; null when it is not one, or the site cannot say. */
  kingdomName: (mapAreaId: string) => Promise<string | null>;
  now?: () => number;
}

export interface RecallKingdom {
  /** The kingdom name found for the current recall room, or null. */
  name(): string | null;
  /** Looks again when the recall room changed. Never throws. */
  refresh(): Promise<void>;
  clear(): void;
}

export const RECALL_RETRY_MS = 60_000;

export function createRecallKingdom(deps: RecallKingdomDeps): RecallKingdom {
  const now = deps.now ?? Date.now;
  let value: string | null = null;
  let resolvedFor: string | null = null;
  let inFlightFor: string | null = null;
  let failed: { roomId: string; at: number } | null = null;
  let generation = 0;

  async function refresh(): Promise<void> {
    const roomId = deps.recallRoomId();
    if (roomId === null) {
      value = null;
      resolvedFor = null;
      return;
    }
    if (roomId === resolvedFor || roomId === inFlightFor) return;
    if (failed && failed.roomId === roomId && now() - failed.at < RECALL_RETRY_MS) return;

    const mine = ++generation;
    inFlightFor = roomId;
    try {
      const areaId = await deps.areaOfRoom(roomId);
      const name = areaId === null ? null : await deps.kingdomName(areaId);
      if (mine !== generation) return; // cleared, or a newer room was asked about meanwhile
      value = name;
      resolvedFor = roomId;
      failed = null;
    } catch {
      if (mine === generation) failed = { roomId, at: now() };
    } finally {
      if (mine === generation) inFlightFor = null;
    }
  }

  return {
    name: () => value,
    refresh,
    clear: () => {
      generation++;
      value = null;
      resolvedFor = null;
      inFlightFor = null;
      failed = null;
    },
  };
}

// ── the one the running client reads ──────────────────────────────────────────

let shared: RecallKingdom | null = null;

/** The hook sets the instance bound to the real map; the host reads it. With none set, nothing is known. */
export function setSharedRecallKingdom(instance: RecallKingdom | null): void {
  shared = instance;
}

export function sharedRecallKingdomName(): string | null {
  return shared?.name() ?? null;
}
