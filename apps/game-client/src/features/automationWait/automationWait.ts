// apps/game-client/src/features/automationWait/automationWait.ts
// A script that does work over time (a buff run, a long cast chain) says so, and automation that must not start until it is
// done (the quest bot) waits for it. No imports on purpose, like the emergency stop: plugins, hooks and the Globals scripts
// (through window events only) can use it without pulling anything in.
//
// The contract for a script is two window events, so it needs no import:
//   window.dispatchEvent(new CustomEvent('shatteredarchive:automation-hold', { detail: { key: 'buffs', label: 'buffs', timeoutMs: 90000 } }));
//   window.dispatchEvent(new CustomEvent('shatteredarchive:automation-release', { detail: { key: 'buffs', cancelled: false } }));
// A hold that is never released ends by itself after its timeout (default 2 minutes, at most 10), so a broken script cannot stall
// the quest bot for good.

export const AUTOMATION_HOLD_EVENT = 'shatteredarchive:automation-hold';
export const AUTOMATION_RELEASE_EVENT = 'shatteredarchive:automation-release';
/** Sent when the player's typed line clears the stack ("~" by default, and the emergency stop): scripts cancel their queued work on it. */
export const CLEAR_STACK_EVENT = 'shatteredarchive:clear-stack';

export const DEFAULT_HOLD_TIMEOUT_MS = 120_000;
export const MAX_HOLD_TIMEOUT_MS = 600_000;

/** How the wait ended: a hold released with `cancelled`, a hold that timed out, or neither (everything finished). */
export type AutomationClearOutcome = { cancelled: boolean; timedOut: boolean };

type Hold = { label: string; timer: ReturnType<typeof setTimeout> };

const holds = new Map<string, Hold>();
const waiters = new Set<(outcome: AutomationClearOutcome) => void>();
let sawCancel = false;
let sawTimeout = false;

function finishIfClear(): void {
  if (holds.size > 0) return;
  const outcome: AutomationClearOutcome = { cancelled: sawCancel, timedOut: sawTimeout };
  sawCancel = false;
  sawTimeout = false;
  const pending = Array.from(waiters);
  waiters.clear();
  for (const waiter of pending) {
    try {
      waiter(outcome);
    } catch {
      console.warn('Automation wait: a waiter failed.');
    }
  }
}

function clampTimeout(timeoutMs: unknown): number {
  const n = Number(timeoutMs);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_HOLD_TIMEOUT_MS;
  return Math.min(Math.round(n), MAX_HOLD_TIMEOUT_MS);
}

/** Start (or restart) a hold. The same key replaces its earlier hold and its timer. */
export function holdAutomation(key: string, label?: string, timeoutMs?: number): void {
  const k = String(key ?? '').trim();
  if (!k) return;
  const earlier = holds.get(k);
  if (earlier) clearTimeout(earlier.timer);
  const timer = setTimeout(() => {
    if (holds.get(k)?.timer !== timer) return;
    holds.delete(k);
    sawTimeout = true;
    finishIfClear();
  }, clampTimeout(timeoutMs));
  holds.set(k, { label: String(label ?? k), timer });
}

/** End a hold. A release for a key nobody holds is ignored. */
export function releaseAutomation(key: string, cancelled = false): void {
  const k = String(key ?? '').trim();
  const hold = holds.get(k);
  if (!hold) return;
  clearTimeout(hold.timer);
  holds.delete(k);
  if (cancelled) sawCancel = true;
  finishIfClear();
}

export function hasAutomationHolds(): boolean {
  return holds.size > 0;
}

/** The labels of what is being waited for, in the order the holds began. */
export function automationHoldLabels(): string[] {
  return Array.from(holds.values()).map((h) => h.label);
}

/**
 * Call `done` once every hold has ended; at once (before this returns) when nothing is held. Returns a function that drops the wait
 * without calling `done`: a stopped job must call it, so a late release cannot bring the job back.
 */
export function whenAutomationClear(done: (outcome: AutomationClearOutcome) => void): () => void {
  if (holds.size === 0) {
    done({ cancelled: false, timedOut: false });
    return () => {};
  }
  waiters.add(done);
  return () => {
    waiters.delete(done);
  };
}

export function resetAutomationWaitForTests(): void {
  for (const hold of holds.values()) clearTimeout(hold.timer);
  holds.clear();
  waiters.clear();
  sawCancel = false;
  sawTimeout = false;
}

// ── The window-event form, for scripts ───────────────────────────────────────────────────────────────────────────────

const INSTALLED_KEY = '__saAutomationWaitListeners';

type HoldDetail = { key?: unknown; label?: unknown; timeoutMs?: unknown };
type ReleaseDetail = { key?: unknown; cancelled?: unknown };

function installListeners(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as Record<string, { dispose?: () => void } | undefined>;
  // A hot reload installs again: the earlier pair is removed first, so one event is never handled twice.
  w[INSTALLED_KEY]?.dispose?.();

  const onHold = (ev: Event) => {
    const d = ((ev as CustomEvent).detail ?? {}) as HoldDetail;
    holdAutomation(String(d.key ?? ''), d.label == null ? undefined : String(d.label), d.timeoutMs as number | undefined);
  };
  const onRelease = (ev: Event) => {
    const d = ((ev as CustomEvent).detail ?? {}) as ReleaseDetail;
    releaseAutomation(String(d.key ?? ''), d.cancelled === true);
  };
  window.addEventListener(AUTOMATION_HOLD_EVENT, onHold);
  window.addEventListener(AUTOMATION_RELEASE_EVENT, onRelease);
  w[INSTALLED_KEY] = {
    dispose: () => {
      window.removeEventListener(AUTOMATION_HOLD_EVENT, onHold);
      window.removeEventListener(AUTOMATION_RELEASE_EVENT, onRelease);
    },
  };
}

installListeners();
