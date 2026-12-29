import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import { entityKeys, type EntityRef } from './change-classifier.js';
import { forbidden, unprocessable } from './errors.js';

/**
 * Who added each entry of a world's shared map, by `kind:id`, so that an account can remove what it added and nothing else. Entries from before this
 * was recorded, and entries that came from a source (load, replace, host import), have no author: nobody can remove those here. Account ids are
 * Personal data: they stay in the working copy and are never sent out.
 */
export type Authors = Record<string, string>;

export const entryKey = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;

/** How many entries a refusal names. */
const NAMED = 20;

/** The authors of the entries the map still has: an entry that is gone is forgotten, so one that comes back later has no author. */
export function survivingAuthors(authors: Authors, map: MapFile): Authors {
  const keys = entityKeys(map);
  return Object.fromEntries(Object.entries(authors).filter(([key]) => keys.has(key)));
}

/**
 * May `accountId` remove these entries, leaving `after`? Every removed entry must be one they added (403 otherwise), and nothing that stays may still
 * lead from or to a removed room (422, naming what does). A container goes only when all that was in it is removed by the same rule or has moved.
 */
export function checkRemoval(removed: readonly EntityRef[], after: MapFile, authors: Authors, accountId: string): void {
  const others = removed.filter((ref) => authors[entryKey(ref)] !== accountId);
  if (others.length > 0) {
    throw forbidden('not-yours', 'Only the account that added an entry can remove it.', { removed: others.slice(0, NAMED) });
  }
  const rooms = new Set(removed.filter((ref) => ref.kind === 'room').map((ref) => ref.id));
  const leadsThere = (link: { from: string; to: string | null }): boolean => rooms.has(link.from) || (link.to !== null && rooms.has(link.to));
  const blockers: EntityRef[] = [
    ...after.links.filter(leadsThere).map((l): EntityRef => ({ kind: 'link', id: l.id })),
    ...(after.typedLinks ?? []).filter(leadsThere).map((l): EntityRef => ({ kind: 'typed-link', id: l.id })),
  ];
  if (blockers.length > 0) {
    throw unprocessable('in-use', 'Exits or portals that stay still lead from or to a room being removed.', { blockers: blockers.slice(0, NAMED) });
  }
}
