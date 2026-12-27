import path from 'node:path';

/**
 * The worlds the editor holds a shared copy of. The list is closed: an id that arrives in a URL is compared for exact equality with it
 * before anything is built from it (GATE-04), so a hostile id never reaches a path or a source.
 *
 * Both worlds share one permission table (the item decided permissions are service-wide today); a world is only a separate copy,
 * flag queue and source.
 */

export const WORLD_IDS = ['dsl', 'sandbox'] as const;
export type WorldId = (typeof WORLD_IDS)[number];

/** Where a world's first copy comes from: the DSL's published slice folder, or the MUD Builder's area files over HTTP. */
export type SourceKind = 'published-folder' | 'builder-areas';

export interface WorldDef {
  id: WorldId;
  name: string;
  sourceKind: SourceKind;
}

export const WORLDS: readonly WorldDef[] = [
  { id: 'dsl', name: 'The DSL', sourceKind: 'published-folder' },
  { id: 'sandbox', name: 'The Simulacrum', sourceKind: 'builder-areas' },
];

export function isWorldId(value: unknown): value is WorldId {
  return typeof value === 'string' && (WORLD_IDS as readonly string[]).includes(value);
}

/** The folder one world's copy, previous copy and flags live in. Only ever called with an id that passed `isWorldId`. */
export function worldDir(dataDir: string, id: WorldId): string {
  return path.join(dataDir, 'worlds', id);
}
