import { useSyncExternalStore } from 'react';

import { isHiddenInputOpen, subscribeHiddenInput } from './hiddenInputState';

/** True while the game's hidden-input span is open (the command input is then masked). */
export function useHiddenInputOpen(): boolean {
  return useSyncExternalStore(subscribeHiddenInput, isHiddenInputOpen);
}
