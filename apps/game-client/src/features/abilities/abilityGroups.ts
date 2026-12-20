// apps/game-client/src/features/abilities/abilityGroups.ts
//
// Sorts a character's listed abilities into the groups a panel shows: by type, or by the class catalog's groups.
import type { AutoPilotAbility, AutoPilotClass } from '../autoleveling/autoleveling-content-types';
import type { Ability } from './abilityListing';
import type { AbilityRecord } from './abilityStore';

export type GroupBy = 'type' | 'group';
export type AbilityGroup = { key: string; label: string; abilities: Ability[] };

const TYPES = ['spell', 'skill', 'song'] as const;
const TYPE_LABELS = { spell: 'Spells', skill: 'Skills', song: 'Songs' } as const;
const UNGROUPED = 'Other';

/** Every class's abilities by name: the client does not know which class is playing. */
function catalogByName(classes: AutoPilotClass[]): Map<string, AutoPilotAbility> {
  const byName = new Map<string, AutoPilotAbility>();
  for (const ability of classes.flatMap((c) => c.abilities)) {
    const name = ability.name.trim().toLowerCase();
    // an entry with groups says more than one without
    if (!byName.get(name)?.groups.length) byName.set(name, ability);
  }
  return byName;
}

/** How many abilities each catalog group holds. */
function groupSizes(catalog: Map<string, AutoPilotAbility>): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const group of [...catalog.values()].flatMap((ability) => ability.groups)) sizes.set(group, (sizes.get(group) ?? 0) + 1);
  return sizes;
}

/** Of an ability's groups, the broadest: a general one says more to any class than one class's utility list. */
const broadest = (groups: string[], sizes: Map<string, number>): string | undefined =>
  [...groups].sort((a, b) => sizes.get(b)! - sizes.get(a)!)[0];

/** A catalog id as words: `HymnsOfLife` reads "Hymns Of Life". */
const words = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2');

/** The groups in their default order, abilities by level then name. An ability is in one group. */
export function groupAbilities(record: AbilityRecord, classes: AutoPilotClass[], by: GroupBy): AbilityGroup[] {
  const catalog = catalogByName(classes);
  const sizes = groupSizes(catalog);
  const groups = new Map<string, AbilityGroup>();
  const listed = [
    ...record.costed.map((ability) => ({ ability, fallback: 'spell' as const })),
    ...record.uncosted.map((ability) => ({ ability, fallback: 'skill' as const })),
  ].sort((a, b) => a.ability.level - b.ability.level || a.ability.name.localeCompare(b.ability.name));

  for (const { ability, fallback } of listed) {
    const known = catalog.get(ability.name.toLowerCase());
    const id = by === 'type' ? TYPE_LABELS[known?.type ?? fallback] : (broadest(known?.groups ?? [], sizes) ?? UNGROUPED);
    const key = `${by}:${id}`;
    const group = groups.get(key) ?? { key, label: words(id), abilities: [] };
    group.abilities.push(ability);
    groups.set(key, group);
  }

  const rank = ({ label }: AbilityGroup): number =>
    by === 'type' ? TYPES.findIndex((type) => TYPE_LABELS[type] === label) : Number(label === UNGROUPED);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
}

/** The player's order first; groups they have not placed follow in the default order. */
export function inOrder(groups: AbilityGroup[], order: string[]): AbilityGroup[] {
  const place = (group: AbilityGroup): number => {
    const at = order.indexOf(group.key);
    return at < 0 ? order.length : at;
  };
  return [...groups].sort((a, b) => place(a) - place(b));
}
