// apps/game-client/src/features/character/characterRecords.ts
//
// One record per character, kept in this browser: `{ characters: { <key>: record } }`. A write re-reads first, so another
// tab's characters survive. With storage blocked or full the record is still held until the page is reloaded.

export type CharacterRecords<T> = {
  /** The same object until it changes, so it can be a React snapshot. */
  get(characterKey: string): T | null;
  set(characterKey: string, record: T): void;
  subscribe(listener: () => void): () => void;
  /** Test-only: forget what is held in memory and who listens. */
  reset(): void;
};

export function createCharacterRecords<T>(storageKey: string, isRecord: (value: unknown) => value is T): CharacterRecords<T> {
  const held = new Map<string, T | null>();
  const listeners = new Set<() => void>();
  let warned = false;

  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const readAll = (): Record<string, unknown> => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? '{}') as { characters?: unknown };
      return typeof parsed?.characters === 'object' && parsed.characters ? { ...parsed.characters } : {};
    } catch {
      return {};
    }
  };

  // another tab wrote: what is held may be old
  const onStorage = (event: StorageEvent): void => {
    if (event.key !== storageKey && event.key !== null) return;
    held.clear();
    notify();
  };

  return {
    get(characterKey) {
      if (!held.has(characterKey)) {
        const stored = readAll()[characterKey];
        held.set(characterKey, isRecord(stored) ? stored : null);
      }
      return held.get(characterKey) ?? null;
    },
    set(characterKey, record) {
      held.set(characterKey, record);
      try {
        const characters = { ...readAll(), [characterKey]: record };
        window.localStorage.setItem(storageKey, JSON.stringify({ characters }));
      } catch {
        if (!warned) console.warn(`[characterRecords] could not save ${storageKey} in this browser`);
        warned = true;
      }
      notify();
    },
    subscribe(listener) {
      if (!listeners.size) window.addEventListener('storage', onStorage);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) window.removeEventListener('storage', onStorage);
      };
    },
    reset() {
      held.clear();
      listeners.clear();
      window.removeEventListener('storage', onStorage);
      warned = false;
    },
  };
}
