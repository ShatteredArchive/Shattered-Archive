// apps/game-client/src/features/questing/questStatus.ts
//
// What the quest engine is doing, as a store a window can subscribe to (useSyncExternalStore). The engine itself holds the
// state; the hook copies its snapshot here after every event it forwards and once a second, so a wait that ends on a timer shows.
// Gold and QP carry the time they were read, and `ageOf` turns that into "as of 40 s ago": a figure from before a drop is never
// shown as current (GAMETEXT-01, CONNLIFE-02).

import type { QuestSnapshot } from './questEngine';
import type { HomeResolution } from './questHome';

export interface QuestStatus extends QuestSnapshot {
  /** The home this character quests from and where that came from; `{ home: null }` when none can be told. */
  home: HomeResolution;
  /** Why the last start did not happen, for a line next to the button; cleared by the next start or stop. */
  refusal: string | null;
}

export const IDLE_STATUS: QuestStatus = Object.freeze({
  running: false,
  active: false,
  state: 'idle',
  item: null,
  area: null,
  room: null,
  attempt: 0,
  gold: 0,
  goldAt: 0,
  qp: 0,
  qpAt: 0,
  sessionQuests: 0,
  sessionQp: 0,
  sessionGold: 0,
  sessionStartedAt: 0,
  sessionQpPerHour: null,
  nextQuestAt: null,
  home: Object.freeze({ home: null }),
  refusal: null,
});

let current: QuestStatus = IDLE_STATUS;
const listeners = new Set<() => void>();

export function getQuestStatus(): QuestStatus {
  return current;
}

export function subscribeQuestStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const sameHome = (a: HomeResolution, b: HomeResolution): boolean =>
  a.home === b.home && (a.home === null || (b.home !== null && a.source === b.source && a.recallHome === b.recallHome));

const sameStatus = (a: QuestStatus, b: QuestStatus): boolean =>
  (Object.keys(a) as (keyof QuestStatus)[]).every((key) =>
    key === 'home' ? sameHome(a.home, b.home) : a[key] === b[key],
  );

/** Replaces the status when something differs; the same object stays in place otherwise, so a subscriber does not re-render. */
export function setQuestStatus(next: Partial<QuestStatus>): void {
  const merged = { ...current, ...next };
  if (sameStatus(merged, current)) return;
  current = merged;
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      console.warn('Quest status: a listener failed.');
    }
  }
}

export function resetQuestStatus(): void {
  setQuestStatus(IDLE_STATUS);
}

/** Milliseconds since a reading, or null when it was never read. */
export function ageOf(at: number, now = Date.now()): number | null {
  return at > 0 ? Math.max(0, now - at) : null;
}

/** "as of 40 s ago" for a figure with an age; "not read yet" for none. */
export function asOf(at: number, now = Date.now()): string {
  const age = ageOf(at, now);
  if (age === null) return 'not read yet';
  const s = Math.round(age / 1000);
  if (s < 5) return 'just now';
  if (s < 90) return `as of ${s} s ago`;
  if (s < 5400) return `as of ${Math.round(s / 60)} min ago`;
  return `as of ${Math.round(s / 3600)} h ago`;
}
