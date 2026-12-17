/** How many edits the creator can undo. */
export const EDIT_HISTORY_LIMIT = 50;

/** An undo/redo history of whole values (a palette is small, so each step keeps a full copy and nothing is replayed). */
export interface EditHistory<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
}

export function createHistory<T>(initial: T): EditHistory<T> {
  return { past: [], present: initial, future: [] };
}

/** Records `next` as the new present. A value equal to the present changes nothing; a new edit clears what could be redone; the oldest step beyond the limit is dropped. */
export function pushEdit<T>(history: EditHistory<T>, next: T, same: (a: T, b: T) => boolean = (a, b) => JSON.stringify(a) === JSON.stringify(b)): EditHistory<T> {
  if (same(history.present, next)) return history;
  const past = [...history.past, history.present].slice(-EDIT_HISTORY_LIMIT);
  return { past, present: next, future: [] };
}

export function canUndo<T>(history: EditHistory<T>): boolean {
  return history.past.length > 0;
}

export function canRedo<T>(history: EditHistory<T>): boolean {
  return history.future.length > 0;
}

export function undo<T>(history: EditHistory<T>): EditHistory<T> {
  if (!canUndo(history)) return history;
  const past = history.past.slice(0, -1);
  return { past, present: history.past[history.past.length - 1], future: [history.present, ...history.future] };
}

export function redo<T>(history: EditHistory<T>): EditHistory<T> {
  if (!canRedo(history)) return history;
  const [next, ...future] = history.future;
  return { past: [...history.past, history.present], present: next, future };
}
