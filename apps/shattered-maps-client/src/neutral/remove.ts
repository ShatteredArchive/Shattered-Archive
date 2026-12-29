import { DIRECTIONS, buildIndex, cloneJson, type MapFile } from '@shatteredarchive/shattered-maps-core';

/**
 * Removing what this account added to the shared map. The server decides (it refuses another account's entry, and a removed room something
 * still leads to); this builds the map without the entry and says in words why it cannot, so the person is not refused only at Save.
 */

export type RemovableKind = 'continent' | 'area' | 'subzone' | 'room' | 'link' | 'typed-link';

export interface Removal {
  kind: RemovableKind;
  id: string;
}

/** The server's names for entries (`kind:id`); `GET .../map/mine` lists this account's. */
export const entryKey = (entry: Removal): string => `${entry.kind}:${entry.id}`;

export type Removed = { ok: true; map: MapFile; removed: Removal[] } | { ok: false; reason: string };

const refuse = (reason: string): Removed => ({ ok: false, reason });
const NOT_YOURS = 'Only the account that added an entry can remove it.';

/** `mine` holds the keys of the entries this account added. Removing a room also removes this account's own exits and portals to and from it. */
export function removeEntry(map: MapFile, entry: Removal, mine: Pick<ReadonlySet<string>, 'has'>, at: string): Removed {
  if (!mine.has(entryKey(entry))) return refuse(NOT_YOURS);
  const next = cloneJson(map);
  const removed: Removal[] = [entry];
  const gone = (): Removed => {
    next.generatedAt = at;
    return { ok: true, map: next, removed };
  };

  if (entry.kind === 'link' || entry.kind === 'typed-link') {
    if (!dropLink(next, entry)) return refuse(entry.kind === 'link' ? 'That exit is not in the map.' : 'That portal is not in the map.');
    return gone();
  }

  if (entry.kind === 'room') {
    const index = buildIndex(map);
    const found = index.rooms.get(entry.id);
    if (!found) return refuse('That room is not in the map.');
    const alias = [...index.rooms.values()].find((r) => r.room.aliasOf === entry.id);
    if (alias) return refuse(`${found.room.title} has another name merged into it (${alias.room.title}), so it cannot be removed.`);
    const touches = (l: { from: string; to: string | null }): boolean => l.from === entry.id || l.to === entry.id;
    const ways: Removal[] = [
      ...map.links.filter(touches).map((l): Removal => ({ kind: 'link', id: l.id })),
      ...(map.typedLinks ?? []).filter(touches).map((l): Removal => ({ kind: 'typed-link', id: l.id })),
    ];
    const others = ways.filter((way) => !mine.has(entryKey(way)));
    if (others.length > 0) {
      const link = [...map.links, ...(map.typedLinks ?? [])].find((l) => l.id === others[0].id)!;
      const from = index.rooms.get(link.from)?.room.title ?? link.from;
      const way = 'dir' in link ? `exit ${link.dir}` : `portal “${link.command}”`;
      return refuse(`Somebody else’s ${way} from ${from} still leads from or to this room${others.length > 1 ? ` (and ${others.length - 1} more)` : ''}.`);
    }
    for (const way of ways) {
      dropLink(next, way);
      removed.push(way);
    }
    for (const subzone of next.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones))) subzone.rooms = subzone.rooms.filter((r) => r.id !== entry.id);
    return gone();
  }

  if (entry.kind === 'subzone') {
    const area = next.continents.flatMap((c) => c.areas).find((a) => a.subzones.some((s) => s.id === entry.id));
    if (!area) return refuse('That subzone is not in the map.');
    if (area.subzones.find((s) => s.id === entry.id)!.rooms.length > 0) return refuse('Only an empty subzone can be removed. Remove its rooms first.');
    area.subzones = area.subzones.filter((s) => s.id !== entry.id);
    return gone();
  }

  if (entry.kind === 'area') {
    const continent = next.continents.find((c) => c.areas.some((a) => a.id === entry.id));
    if (!continent) return refuse('That area is not in the map.');
    if (continent.areas.find((a) => a.id === entry.id)!.subzones.length > 0) return refuse('Only an empty area can be removed. Remove its subzones first.');
    continent.areas = continent.areas.filter((a) => a.id !== entry.id);
    return gone();
  }

  const continent = next.continents.find((c) => c.id === entry.id);
  if (!continent) return refuse('That continent is not in the map.');
  if (continent.areas.length > 0) return refuse('Only an empty continent can be removed. Remove its areas first.');
  next.continents = next.continents.filter((c) => c.id !== entry.id);
  return gone();
}

/** Takes an exit (and its room's slot) or a portal out of `map`, in place; false when it is not there. */
function dropLink(map: MapFile, entry: Removal): boolean {
  if (entry.kind === 'typed-link') {
    const left = (map.typedLinks ?? []).filter((t) => t.id !== entry.id);
    if (left.length === (map.typedLinks?.length ?? 0)) return false;
    // the field is absent, not empty, in a map with no typed links
    if (left.length === 0) delete map.typedLinks;
    else map.typedLinks = left;
    return true;
  }
  const link = map.links.find((l) => l.id === entry.id);
  if (!link) return false;
  map.links = map.links.filter((l) => l !== link);
  for (const subzone of map.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones)))
    for (const room of subzone.rooms) for (const dir of DIRECTIONS) if (room.exits[dir] === link.id) delete room.exits[dir];
  return true;
}
