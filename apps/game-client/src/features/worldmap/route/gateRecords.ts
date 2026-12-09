// apps/game-client/src/features/worldmap/route/gateRecords.ts
//
// The gates, portals and nexuses a character has successfully used: what was typed, which creature it names and where it landed. Kept in this browser only
// (one record per world and character), never logged and never synced: it holds names from the player's own play. A record is written only by the
// detector (gateDetect.ts) after an arrival proved the cast worked.

import type { ShortcutSpell } from '@shatteredarchive/shattered-maps-core';
import type { KvStore } from '../../autoleveling/autoleveling-idb';
import type { Scope } from '../fog/identity';

export interface GateRecord {
  spell: ShortcutSpell;
  /** The line that cast it, byte for byte: sending it again is how the shortcut is used. */
  command: string;
  /** For a portal or nexus, the line that went through it. */
  enter?: string;
  /** The creature the words matched, as the site lists it. */
  gatepostName: string;
  recommendedLevel?: number;
  /** The map area it landed in. */
  areaId: string;
  landingRoomIds: string[];
  at: number;
}

export interface GateStore {
  list(scope: Scope): Promise<GateRecord[]>;
  /** One record per spell and creature: a newer success replaces the older. Nothing is kept for an unnamed character. */
  save(scope: Scope, record: GateRecord): Promise<void>;
  forget(scope: Scope, record: Pick<GateRecord, 'spell' | 'gatepostName'>): Promise<void>;
  subscribe(listener: () => void): () => void;
}

const SPELLS: readonly string[] = ['gate', 'portal', 'nexus'];
const MAX_RECORDS = 200;

/** A line that can be sent as one command: text with no line break. */
export const isOneLine = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !/[\r\n]/.test(value);

function isRecord(value: unknown): value is GateRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    SPELLS.includes(r.spell as string) &&
    isOneLine(r.command) &&
    (r.spell === 'gate' ? r.enter === undefined || isOneLine(r.enter) : isOneLine(r.enter)) &&
    typeof r.gatepostName === 'string' &&
    (r.recommendedLevel === undefined || Number.isFinite(r.recommendedLevel)) &&
    typeof r.areaId === 'string' &&
    Array.isArray(r.landingRoomIds) &&
    r.landingRoomIds.length > 0 &&
    r.landingRoomIds.every((id) => typeof id === 'string' && id !== '') &&
    Number.isFinite(r.at)
  );
}

const same = (a: Pick<GateRecord, 'spell' | 'gatepostName'>, b: Pick<GateRecord, 'spell' | 'gatepostName'>): boolean =>
  a.spell === b.spell && a.gatepostName === b.gatepostName;

export function createGateStore(kv: KvStore): GateStore {
  const listeners = new Set<() => void>();
  /** Writes wait for each other: two read-then-write jobs at once would drop one record. */
  let queue: Promise<unknown> = Promise.resolve();
  const keyOf = (scope: Scope): string => `gate-records:v1:${scope.world}:${scope.character}`;

  async function read(scope: Scope): Promise<GateRecord[]> {
    if (scope.character === '') return [];
    const stored = await kv.get<unknown>(keyOf(scope));
    // a damaged row is left out; fields a later build added stay with their row
    return Array.isArray(stored) ? stored.filter(isRecord) : [];
  }

  function change(scope: Scope, next: (records: GateRecord[]) => GateRecord[]): Promise<void> {
    const job = queue.then(async () => {
      if (scope.character === '') return;
      await kv.set(keyOf(scope), next(await read(scope)).slice(-MAX_RECORDS));
      listeners.forEach((listener) => listener());
    });
    queue = job.catch(() => undefined);
    return job;
  }

  return {
    list: (scope) => read(scope),
    save: (scope, record) =>
      change(scope, (records) => [
        ...records.filter((r) => !same(r, record)),
        { ...records.find((r) => same(r, record)), ...record },
      ]),
    forget: (scope, record) => change(scope, (records) => records.filter((r) => !same(r, record))),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
