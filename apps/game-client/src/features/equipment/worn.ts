// apps/game-client/src/features/equipment/worn.ts
//
// The worn list of an equipment snapshot, which game messages keep in step between `eq` captures.
import { itemKey } from '../inventory/itemLine';
import type { EqSlot, EquipmentSnapshot, WornEntry } from './equipment-types';

/** Slots with two places on the body. */
const PAIRED = new Set<EqSlot>(['worn_on_finger', 'worn_around_neck', 'worn_around_wrist']);

export function wornItems(snapshot: EquipmentSnapshot): WornEntry[] {
  return snapshot.worn ?? Object.values(snapshot.slots ?? {}).map((entry) => ({ ...entry, dirty: false }));
}

/**
 * The list after the slots were set or emptied. An emptied paired slot is left alone: which of the two came off is only
 * known by name (`withoutItem`).
 */
export function patchWorn(worn: WornEntry[], patch: Partial<Record<EqSlot, string | null>>, at: number): WornEntry[] {
  let next = worn;
  for (const [slot, value] of Object.entries(patch) as Array<[EqSlot, string | null]>) {
    if (value == null) {
      if (!PAIRED.has(slot)) next = next.filter((entry) => entry.slot !== slot);
      continue;
    }

    const entry: WornEntry = { slot, rawLine: String(value), updatedAt: at, dirty: true };
    const there = next.filter((other) => other.slot === slot);
    // a paired slot keeps one other; any other slot is replaced
    const dropped = new Set(PAIRED.has(slot) ? there.slice(0, -1) : there);
    const position = next.findIndex((other) => other.slot === slot);
    const kept = next.filter((other) => !dropped.has(other));
    kept.splice(position < 0 ? kept.length : position, 0, entry);
    next = kept;
  }
  return next;
}

/** The list without one item of that name, or the same list when none is worn. */
export function withoutItem(worn: WornEntry[], name: string): WornEntry[] {
  const wanted = itemKey(name);
  const at = worn.findIndex((entry) => itemKey(entry.rawLine) === wanted);
  return at < 0 ? worn : worn.filter((_, i) => i !== at);
}
