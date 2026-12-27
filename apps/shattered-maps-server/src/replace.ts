import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import { diffMaps, type EntityKind, type EntityRef } from './change-classifier.js';
import type { Flag } from './flag-store.js';
import type { WorkingCopy } from './map-store.js';

/**
 * What replacing a filled copy with a fresh read of its source would do, worked out the same way for the preview and for the commit
 * (so the numbers a manager confirms are the numbers that happen, E8). Pure: the caller supplies the stored copy, the new map and the
 * open flags.
 *
 * Replace keeps the review log (decisions stay a record of what was decided), resets the arranged layout (the new source positions
 * are the seed: a layout kept over a different map would put rooms where the source no longer has them), and keeps an open flag
 * only when the room or link it points at is still in the new map. The previous copy stays as `working-copy.prev.json`.
 */

export type KindCounts = Record<EntityKind, number>;

export interface CountedRefs {
  total: number;
  byKind: KindCounts;
  /** The first few, for the dialog. */
  examples: EntityRef[];
}

export interface ReplacePlan {
  /** In the source and not in the shared copy now. */
  added: CountedRefs;
  /** In both, with different content: an edit made here would be undone (or the source changed since). */
  modified: CountedRefs;
  /** In the shared copy and not in the source: an entity made here would be lost. */
  removed: CountedRefs;
  /** Layout entries (continent, area and room positions) that the reset drops. */
  arrangedLost: number;
  /** Review decisions that stay. */
  logKept: number;
  flags: { open: number; keep: Flag[]; close: Flag[] };
}

export const EXAMPLES_SHOWN = 20;

const emptyKinds = (): KindCounts => ({ continent: 0, area: 0, subzone: 0, room: 0, link: 0, 'typed-link': 0 });

function counted(refs: readonly EntityRef[]): CountedRefs {
  const byKind = emptyKinds();
  for (const ref of refs) byKind[ref.kind] += 1;
  return { total: refs.length, byKind, examples: refs.slice(0, EXAMPLES_SHOWN) };
}

/** Whether the room or link a flag points at is in the map. */
export function targetExists(map: MapFile, target: Flag['target']): boolean {
  return target.kind === 'room'
    ? map.continents.some((c) => c.areas.some((a) => a.subzones.some((s) => s.rooms.some((r) => r.id === target.id))))
    : map.links.some((l) => l.id === target.id) || (map.typedLinks ?? []).some((l) => l.id === target.id);
}

export function planReplace(current: WorkingCopy, next: MapFile, flags: readonly Flag[]): ReplacePlan {
  const change = diffMaps(current.map, next);
  const open = flags.filter((f) => f.status === 'open');
  const keep = open.filter((f) => targetExists(next, f.target));
  const close = open.filter((f) => !targetExists(next, f.target));
  const { continents, areas, rooms } = current.arranged;
  return {
    added: counted(change.added),
    modified: counted(change.modified),
    removed: counted(change.removed),
    arrangedLost: Object.keys(continents).length + Object.keys(areas).length + Object.keys(rooms).length,
    logKept: current.log.decisions.length,
    flags: { open: open.length, keep, close },
  };
}
