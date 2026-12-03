// apps/game-client/src/features/emergencyStop/emergencyStop.ts
// The player's emergency stop: a registry of stoppers and the hold that lasts until Resume.
// No imports on purpose, so plugins, hooks and Copilot can use it without pulling anything in.

/** Stops one source of automation. Returns the name of what it stopped, or nothing when it was idle. Must send nothing. */
export type EmergencyStopper = () => string | void;

const stoppers = new Map<string, EmergencyStopper>();
const listeners = new Set<() => void>();
let held = false;
let scriptDepth = 0;

function notify(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      console.warn('Emergency stop: a state listener failed.');
    }
  }
}

/** Register a stopper. The same key replaces the earlier one (safe on hot reload). */
export function onEmergencyStop(key: string, stop: EmergencyStopper): () => void {
  stoppers.set(key, stop);
  return () => {
    if (stoppers.get(key) === stop) stoppers.delete(key);
  };
}

/**
 * Run every stopper and return the names of what was running. Automation is held afterwards only if something was (or a stopper
 * failed, so it cannot be known); with nothing running the typed line was only a clear of the stack, and no hold is left behind.
 * A hold already in place stays.
 */
export function engageEmergencyStop(): string[] {
  const wasHeld = held;
  // Held first: anything a stopper sets off already sees the hold.
  held = true;

  const stopped: string[] = [];
  let failed = false;
  for (const stop of Array.from(stoppers.values())) {
    try {
      const name = stop();
      if (name) stopped.push(name);
    } catch {
      failed = true;
      console.warn('Emergency stop: a stopper failed.');
    }
  }

  held = wasHeld || failed || stopped.length > 0;
  if (held !== wasHeld) notify();
  return stopped;
}

export function releaseEmergencyStop(): void {
  if (!held) return;
  held = false;
  notify();
}

export function isEmergencyStopHeld(): boolean {
  return held;
}

export function subscribeEmergencyStop(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tests: put the hold in place without registering something to stop. */
export function holdEmergencyStopForTests(): void {
  held = true;
  notify();
}

/** Marks a synchronous call as coming from a script, not from the player's hand. */
export function runAsScript<T>(fn: () => T): T {
  scriptDepth += 1;
  try {
    return fn();
  } finally {
    scriptDepth -= 1;
  }
}

/** False only while held and inside a script-originated call: a job the player starts by hand still runs. */
export function mayStartAutomation(): boolean {
  return !(held && scriptDepth > 0);
}

export function resetEmergencyStopForTests(): void {
  stoppers.clear();
  listeners.clear();
  held = false;
  scriptDepth = 0;
}
