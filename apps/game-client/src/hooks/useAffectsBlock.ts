// apps/game-client/src/hooks/useAffectsBlock.ts
import { useSyncExternalStore } from 'react';
import { useTickData } from './useTickData';
import { getAffects, subscribeAffects } from '../features/affects/affectsStore';

/** What the Affects Summary block shows. The store keeps the list; a remount (a live theme switch) loses nothing. */
export function useAffectsBlock() {
  const affects = useSyncExternalStore(subscribeAffects, getAffects);
  const { timeOfDay } = useTickData();

  return { affects, timeOfDay };
}
