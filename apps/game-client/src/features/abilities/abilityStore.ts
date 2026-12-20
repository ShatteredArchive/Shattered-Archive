// apps/game-client/src/features/abilities/abilityStore.ts
//
// Each character's spells and skills as last listed. A listing replaces its own kind only.
import { createCharacterRecords } from '../character/characterRecords';
import type { Ability, AbilityListing } from './abilityListing';

export const ABILITY_STORAGE_KEY = 'shatteredArchive.abilities.v1';

export type AbilityRecord = {
  /** From the listing with costs: the spells. */
  costed: Ability[];
  /** From the listing without: the skills. */
  uncosted: Ability[];
  listedAt: string;
};

function areAbilities(value: unknown): value is Ability[] {
  return (
    Array.isArray(value) &&
    value.every((ability) => typeof ability?.name === 'string' && typeof ability.level === 'number')
  );
}

function isAbilityRecord(value: unknown): value is AbilityRecord {
  const record = value as AbilityRecord | null;
  return areAbilities(record?.costed) && areAbilities(record?.uncosted);
}

const records = createCharacterRecords(ABILITY_STORAGE_KEY, isAbilityRecord);

export const getAbilities = (characterKey: string): AbilityRecord | null => records.get(characterKey);
export const subscribeAbilities = (listener: () => void): (() => void) => records.subscribe(listener);

export function saveAbilities(characterKey: string, { costed, abilities }: AbilityListing): void {
  const previous = records.get(characterKey) ?? { costed: [], uncosted: [] };
  records.set(characterKey, {
    ...previous,
    [costed ? 'costed' : 'uncosted']: abilities,
    listedAt: new Date().toISOString(),
  });
}

/** Test-only: forget what is held in memory. */
export const __resetForTests = (): void => records.reset();
