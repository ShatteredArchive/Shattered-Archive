import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import type { Decision, PositionSnapshot } from './validators.js';

/**
 * What a save changes, worked out by comparing the stored map with the submitted one by id. This, not the editor's buttons, decides
 * which tier a save needs (edge case GATE-01): an entity that is only changed needs `trusted`, an entity that is new or gone needs
 * `builder`, and an entity that is gone must also be one the account added (authors.ts).
 *
 * An entity's own fields are compared without its children (a continent without its areas, and so on) and together with its parent's
 * id, so moving an existing room to another subzone counts as changing that room, not as adding or removing anything.
 */

export type EntityKind = 'continent' | 'area' | 'subzone' | 'room' | 'link' | 'typed-link';

export interface EntityRef {
  kind: EntityKind;
  id: string;
}

export interface MapChange {
  added: EntityRef[];
  modified: EntityRef[];
  removed: EntityRef[];
}

/** JSON with object keys in sorted order, so two copies that differ only in key order compare equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export const sameJson = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

function without<T extends object>(value: T, child: string): Record<string, unknown> {
  const { [child]: _dropped, ...rest } = value as Record<string, unknown>;
  return rest;
}

/** Every entity of a map by `kind:id`, with a signature of what it is and where it sits. */
function entities(map: MapFile): Map<string, { ref: EntityRef; signature: string }> {
  const out = new Map<string, { ref: EntityRef; signature: string }>();
  const put = (kind: EntityKind, id: string, parent: string, own: unknown): void => {
    out.set(`${kind}:${id}`, { ref: { kind, id }, signature: canonical({ parent, own }) });
  };
  for (const continent of map.continents) {
    put('continent', continent.id, '', without(continent, 'areas'));
    for (const area of continent.areas) {
      put('area', area.id, continent.id, without(area, 'subzones'));
      for (const subzone of area.subzones) {
        put('subzone', subzone.id, area.id, without(subzone, 'rooms'));
        for (const room of subzone.rooms) put('room', room.id, subzone.id, room);
      }
    }
  }
  for (const link of map.links) put('link', link.id, '', link);
  for (const typed of map.typedLinks ?? []) put('typed-link', typed.id, '', typed);
  return out;
}

/** The `kind:id` of every entity of a map. */
export const entityKeys = (map: MapFile): ReadonlySet<string> => new Set(entities(map).keys());

export function diffMaps(before: MapFile, after: MapFile): MapChange {
  const was = entities(before);
  const now = entities(after);
  const change: MapChange = { added: [], modified: [], removed: [] };
  for (const [key, entry] of now) {
    const old = was.get(key);
    if (!old) change.added.push(entry.ref);
    else if (old.signature !== entry.signature) change.modified.push(entry.ref);
  }
  for (const [key, entry] of was) if (!now.has(key)) change.removed.push(entry.ref);
  return change;
}

/** The submitted log must be the stored one with lines added at the end. */
export function logExtension(stored: readonly Decision[], submitted: readonly Decision[]): { ok: true; appended: Decision[] } | { ok: false } {
  if (submitted.length < stored.length) return { ok: false };
  for (let i = 0; i < stored.length; i++) if (!sameJson(stored[i], submitted[i])) return { ok: false };
  return { ok: true, appended: submitted.slice(stored.length) };
}

export const arrangedChanged = (before: PositionSnapshot, after: PositionSnapshot): boolean => !sameJson(before, after);
