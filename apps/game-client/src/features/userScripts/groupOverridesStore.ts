// apps/game-client/src/features/userScripts/groupOverridesStore.ts
//
// Per-group on/off override for triggers, aliases and timers. It is kept apart from the scripts on purpose:
// a script's own `enabled` is never rewritten, so clearing an override returns every script to what it was.

import { canonicalConnectionId } from '../connection/connectionId';
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { splitGroupPath } from './scriptListSearch';
import type { AnyUserScript } from './types';

export const STORAGE_KEY_PREFIX_GROUP_OVERRIDES = 'shatteredArchive.userScriptGroups.';
export const GROUP_OVERRIDES_UPDATED_EVENT = 'shatteredarchive:groupOverrides-updated';

export type GroupOverride = 'on' | 'off';
export type ScriptKind = AnyUserScript['kind'];

/** kind -> group path as the list tree builds it ("combat/defense", "Ungrouped") -> override. */
export type GroupOverrides = Partial<Record<ScriptKind, Record<string, GroupOverride>>>;

const KINDS: ScriptKind[] = ['trigger', 'alias', 'timer'];

function storageKey(connectionId?: string | null): string {
  return `${STORAGE_KEY_PREFIX_GROUP_OVERRIDES}${canonicalConnectionId(connectionId)}`;
}

export function loadGroupOverrides(connectionId?: string | null): GroupOverrides {
  const out: GroupOverrides = {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey(connectionId)) ?? '{}');
    for (const kind of KINDS) {
      const entries = Object.entries(parsed?.[kind] ?? {}).filter(
        (entry): entry is [string, GroupOverride] => entry[1] === 'on' || entry[1] === 'off',
      );
      if (entries.length) out[kind] = Object.fromEntries(entries);
    }
  } catch {
    // unreadable storage means no overrides: every script follows its own setting
  }
  return out;
}

/** `null` clears the override, so the group's scripts follow their own setting again. */
export function setGroupOverride(
  connectionId: string | null | undefined,
  kind: ScriptKind,
  path: string,
  value: GroupOverride | null,
): void {
  const all = loadGroupOverrides(connectionId);
  const forKind = { ...all[kind] };

  if (value) forKind[path] = value;
  else delete forKind[path];

  try {
    window.localStorage.setItem(storageKey(connectionId), JSON.stringify({ ...all, [kind]: forKind }));
  } catch (err) {
    console.error('[groupOverrides] Failed to save', err);
    return;
  }
  DispatchEvent(GROUP_OVERRIDES_UPDATED_EVENT, { connectionId: canonicalConnectionId(connectionId) });
}

/**
 * The override that decides this script, or null. The outermost group that has one wins: switching a
 * group on or off covers everything inside it, whatever its subgroups say.
 */
export function groupOverrideFor(script: AnyUserScript, overrides: GroupOverrides): GroupOverride | null {
  const forKind = overrides[script.kind];
  if (!forKind) return null;

  let path = '';
  for (const part of splitGroupPath(script.group)) {
    path = path ? `${path}/${part}` : part;
    if (forKind[path]) return forKind[path];
  }
  return null;
}

export function isScriptEnabled(script: AnyUserScript, overrides: GroupOverrides): boolean {
  const override = groupOverrideFor(script, overrides);
  return override ? override === 'on' : script.enabled;
}
