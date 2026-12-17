// apps/game-client/src/features/storedFiles/storageEstimate.ts
// What this browser says it has used of its allowance for this site (shown under the list of stored files).

export interface StorageEstimateInfo {
  usage: number;
  quota: number;
}

/** The browser's estimate, or undefined when it will not give one (then the window simply leaves that sentence out). */
export async function readStorageEstimate(): Promise<StorageEstimateInfo | undefined> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate && typeof estimate.usage === 'number' && typeof estimate.quota === 'number' && estimate.quota > 0) {
      return { usage: estimate.usage, quota: estimate.quota };
    }
  } catch {
    // An estimate the browser will not give is simply not shown (E14 of the session-log plan, E11 of the stored-files plan).
  }
  return undefined;
}
