// apps/game-client/src/features/abilities/abilityCapture.ts
//
// Spell and skill listings.
import { createListingCapture } from '../character/listingCapture';
import { createAbilityReader } from './abilityListing';
import { saveAbilities } from './abilityStore';

const capture = createListingCapture({ name: 'abilityCapture', reader: createAbilityReader(), save: saveAbilities });

export const startAbilityCapture = (): void => capture.start();

/** Test-only: stop listening and drop anything half read. */
export const __resetForTests = (): void => capture.reset();
