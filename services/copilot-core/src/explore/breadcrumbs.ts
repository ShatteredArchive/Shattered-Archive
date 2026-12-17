// services/copilot-core/src/explore/breadcrumbs.ts
//
// Telling look-alike rooms apart in a maze or a loop by leaving something in them. The ladder, in order:
//   1. one rose, then two, then three  (the spell makes one rose a cast, so it needs mana: cost per cast plus a reserve, ED5)
//   2. coins by count: 1 silver, 2 silver, 1 gold, 2 gold
// A pile in a room is named by its count, so two rooms holding the same count look the same: the ladder has seven rungs and so tells apart at most
// seven look-alike rooms (ED6). When it runs out, `nextMarker` says so and the explorer gives that region up and reports it.
//
// Dropping coins or items is `spend-or-lose` under the hard floor (policy/floor.ts): every marker command asks the owner, whatever the rules say
// (ED7). The ladder only proposes; `needsOwner` is always true and the tests hold it to the classifier.

export interface Marker {
  id: string;
  /** What the pile is called in a room listing is decided by the game; this is what is left. */
  kind: 'rose' | 'silver' | 'gold';
  count: number;
}

export const LADDER: readonly Marker[] = [
  { id: 'rose-1', kind: 'rose', count: 1 },
  { id: 'rose-2', kind: 'rose', count: 2 },
  { id: 'rose-3', kind: 'rose', count: 3 },
  { id: 'silver-1', kind: 'silver', count: 1 },
  { id: 'silver-2', kind: 'silver', count: 2 },
  { id: 'gold-1', kind: 'gold', count: 1 },
  { id: 'gold-2', kind: 'gold', count: 2 },
];

export interface MarkerResources {
  mana: number;
  /** Mana one cast of the rose spell costs. */
  roseCost: number;
  /** Mana to keep for the walker's own needs. */
  manaReserve: number;
  silver: number;
  gold: number;
  /** Roses already carried. */
  roses: number;
}

export type MarkerPlan =
  | { kind: 'marker'; marker: Marker; commands: string[]; needsOwner: true }
  | { kind: 'none'; reason: 'ladder-used' | 'no-resources' };

function affordable(m: Marker, r: MarkerResources): boolean {
  if (m.kind === 'rose') {
    const casts = Math.max(0, m.count - r.roses);
    return r.mana - casts * r.roseCost >= r.manaReserve;
  }
  return m.kind === 'silver' ? r.silver >= m.count : r.gold >= m.count;
}

function commandsFor(m: Marker, r: MarkerResources): string[] {
  if (m.kind === 'rose') {
    const casts = Math.max(0, m.count - r.roses);
    return [...Array.from({ length: casts }, () => "cast 'create rose'"), m.count === 1 ? 'drop rose' : `drop ${m.count} rose`];
  }
  return [`drop ${m.count} ${m.kind}`];
}

/**
 * The next rung nobody has used yet that the walker can pay for. `used` are the ids already left in rooms of this exploration. A rung that cannot be
 * paid for (not enough mana for the roses, not enough coins) is skipped and the next one is tried, so a walker low on mana goes on to coins.
 */
export function nextMarker(used: readonly string[], resources: MarkerResources): MarkerPlan {
  const free = LADDER.filter((m) => !used.includes(m.id));
  if (free.length === 0) return { kind: 'none', reason: 'ladder-used' };
  const pick = free.find((m) => affordable(m, resources));
  if (!pick) return { kind: 'none', reason: 'no-resources' };
  return { kind: 'marker', marker: pick, commands: commandsFor(pick, resources), needsOwner: true };
}
