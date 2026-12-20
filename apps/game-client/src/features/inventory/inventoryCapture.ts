// apps/game-client/src/features/inventory/inventoryCapture.ts
//
// Carried listings and the item messages that follow them.
import { createListingCapture } from '../character/listingCapture';
import { createListingReader } from './inventoryListing';
import { applyItemEvent, saveListing } from './inventoryStore';
import { parseItemMessage } from './itemMessages';

const capture = createListingCapture({
  name: 'inventoryCapture',
  reader: createListingReader(),
  save: saveListing,
  other(characterKey, line) {
    const event = parseItemMessage(line);
    if (event) applyItemEvent(characterKey, event);
  },
});

export const startInventoryCapture = (): void => capture.start();

/** Test-only: stop listening and drop anything half read. */
export const __resetForTests = (): void => capture.reset();
