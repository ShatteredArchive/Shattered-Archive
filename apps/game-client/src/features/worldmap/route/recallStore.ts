// apps/game-client/src/features/worldmap/route/recallStore.ts
//
// Keeps the room the character's recall leads to, so it is known after a reload or a new login without a fresh `recall` (the Routes tab's "check on
// the map" and the task master search both start there). One entry per world and character, in this browser only; the room id is a map id, no name or
// text of the game. With no character in the game nothing is read or kept: the room of one character is never lent to another.

import type { RecallStore } from './questMaster';

const PREFIX = 'shatteredarchive:recall-room:v1';

export function createRecallStore(
  characterKey: () => string | null,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage,
): RecallStore {
  const keyOf = (world: string): string | null => {
    const character = characterKey();
    return character === null || character === '' ? null : `${PREFIX}:${world}:${character}`;
  };
  return {
    load(world) {
      const key = keyOf(world);
      if (key === null) return null;
      try {
        const value = storage.getItem(key);
        return value === null || value === '' ? null : value;
      } catch {
        return null;
      }
    },
    save(world, roomId) {
      const key = keyOf(world);
      if (key === null) return;
      try {
        if (roomId === null) storage.removeItem(key);
        else storage.setItem(key, roomId);
      } catch {
        // a full or blocked store only means the room is learned again at the next recall
      }
    },
  };
}
