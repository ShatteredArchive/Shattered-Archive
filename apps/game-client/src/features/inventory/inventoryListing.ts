// apps/game-client/src/features/inventory/inventoryListing.ts
//
// The answer to `inventory`: a header, then one line per item.
import { createBlockReader } from '../terminal/blockReader';
import type { BlockReader } from '../terminal/blockReader';
import { looksListed, mergeItem, parseItemLine } from './itemLine';
import type { CarriedItem } from './itemLine';

const HEADER = 'You are carrying:';
const EMPTY = 'Nothing.';

export function createListingReader(): BlockReader<CarriedItem[]> {
  let items: CarriedItem[] = [];
  // a header with no item and no "Nothing." is not a listing
  let seen = false;

  return createBlockReader({
    starts: (line) => line === HEADER,
    take(line) {
      const item = parseItemLine(line);
      if (!item) return false;

      seen = true;
      if (item.name !== EMPTY) items = mergeItem(items, item);
      return true;
    },
    mayContinue: looksListed,
    result: () => (seen ? items : null),
    clear() {
      items = [];
      seen = false;
    },
  });
}
