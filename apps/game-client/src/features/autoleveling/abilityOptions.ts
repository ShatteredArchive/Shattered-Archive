// apps/game-client/src/features/autoleveling/abilityOptions.ts
//
// The class's abilities as a pick list, and the command each one is cast with. Autopilot's Combat step (buffs) and the Quest tool's travel
// spells both read the class catalog the same way, so the grouping, the level tags and the command form live here once.

import type { AutoPilotAbility } from './autoleveling-content-types';

export interface AbilityOption {
  /** The ability's name. */
  value: string;
  /** "Fly (L12)", or "(L40 — above your level)" when the character has not reached it. */
  label: string;
  /** Skills, Spells or Songs. */
  group: string;
}

const TYPE_ORDER: AutoPilotAbility['type'][] = ['skill', 'spell', 'song'];
const TYPE_LABELS: Record<AutoPilotAbility['type'], string> = { skill: 'Skills', spell: 'Spells', song: 'Songs' };

const byName = (a: AutoPilotAbility, b: AutoPilotAbility): number => a.name.localeCompare(b.name);

/** "(L12)" or "(L40 — above your level)": what the picker shows beside an ability. */
export function levelTag(ability: AutoPilotAbility, charLevel: number | null | undefined): string {
  return charLevel != null && ability.level > charLevel
    ? `(L${ability.level} — above your level)`
    : `(L${ability.level})`;
}

/** Every ability, grouped Skills, Spells, Songs and A to Z inside a group. */
export function groupedAbilityOptions(
  abilities: readonly AutoPilotAbility[],
  charLevel: number | null | undefined,
): AbilityOption[] {
  return TYPE_ORDER.flatMap((type) =>
    abilities
      .filter((a) => a.type === type)
      .sort(byName)
      .map((a) => ({ value: a.name, label: `${a.name} ${levelTag(a, charLevel)}`, group: TYPE_LABELS[type] })),
  );
}

/** The command that uses an ability: a spell is cast by its lower case name in quotes, as Autopilot's own buffs are; a skill or song is its lower case name. */
export function abilityCommand(ability: Pick<AutoPilotAbility, 'name' | 'type'>): string {
  return ability.type === 'spell' ? `cast '${ability.name.toLowerCase()}'` : ability.name.toLowerCase();
}
