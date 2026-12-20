// apps/game-client/src/features/inventory/inventoryStore.ts
//
// What each character carries, as last listed by the game and kept up to date from its messages. When a message cannot be
// applied for certain the counts stay as they were and the list is marked unconfirmed, until the next full listing.
import { createCharacterRecords } from '../character/characterRecords';
import { findItem, mergeItem, splitFlags } from './itemLine';
import type { CarriedItem } from './itemLine';
import type { ItemEvent } from './itemMessages';

export const INVENTORY_STORAGE_KEY = 'shatteredArchive.inventory.v1';

export type InventoryRecord = {
  items: CarriedItem[];
  unconfirmed: boolean;
  /** When the game last listed it. */
  listedAt: string;
};

function isInventory(value: unknown): value is InventoryRecord {
  const items = (value as InventoryRecord | null)?.items;
  return (
    Array.isArray(items) &&
    items.every((item) => typeof item?.name === 'string' && typeof item.quantity === 'number' && Array.isArray(item.flags))
  );
}

const records = createCharacterRecords(INVENTORY_STORAGE_KEY, isInventory);

export const getInventory = (characterKey: string): InventoryRecord | null => records.get(characterKey);
export const subscribeInventory = (listener: () => void): (() => void) => records.subscribe(listener);

export function saveListing(characterKey: string, items: CarriedItem[]): void {
  records.set(characterKey, { items, unconfirmed: false, listedAt: new Date().toISOString() });
}

/** The items after the event, or null when it cannot be applied. */
function changed(items: CarriedItem[], { kind, names, count }: Exclude<ItemEvent, { kind: 'death' }>): CarriedItem[] | null {
  const known = names.map((name) => findItem(items, name, count)).find((at) => at >= 0) ?? -1;

  if (kind === 'add') {
    if (known >= 0) return items.map((item, i) => (i === known ? { ...item, quantity: item.quantity + count } : item));
    // the plural of something not listed does not say what one of them is called
    if (count > 1) return null;
    return mergeItem(items, { ...splitFlags(names[0]), quantity: 1 });
  }

  if (known < 0 || items[known].quantity < count) return null;
  return items[known].quantity === count
    ? items.filter((_, i) => i !== known)
    : items.map((item, i) => (i === known ? { ...item, quantity: item.quantity - count } : item));
}

/** Without a listing there is nothing to keep up to date, so the message is left. */
export function applyItemEvent(characterKey: string, event: ItemEvent): void {
  const record = records.get(characterKey);
  if (!record) return;

  const items = event.kind === 'death' ? null : changed(record.items, event);
  if (items) records.set(characterKey, { ...record, items });
  else if (!record.unconfirmed) records.set(characterKey, { ...record, unconfirmed: true });
}

/** Test-only: forget what is held in memory. */
export const __resetForTests = (): void => records.reset();
