import { validateMapFile, type MapFile } from '@shatteredarchive/shattered-maps-core';
import type { PositionSnapshot } from '../arrange';
import { parseArranged, parseLog } from '../persist';
import type { ReviewLog } from '../review';
import { applyPatch, type MapPatch } from './mapPatch';
import type { WorldId } from './serviceClient';

/**
 * Unsaved work on the editor host (decision D8). While there are changes the server has not stored, a copy is kept in this browser, so
 * a sign-in that expired, a reload, or the sign-in redirect does not lose them (edge case E22). The draft remembers which revision of
 * the shared map it was made from: only a draft made from the revision now on the server can be put back, because the server keeps no
 * merge and a save based on an older copy would be refused (or would undo somebody else's work). An older draft can still be downloaded.
 *
 * It is a plain document under one key PER WORLD, never merged with anything, and it is not the browser-only copy the Mapper keeps on
 * other hosts. A draft names its world twice (the key and a `world` field) and is read back only for that world, so work on one world
 * can never be put onto the other (SETTINGS-11). The single key of the one-world editor is kept exactly as it was: it is never read
 * as any world's draft, never deleted, and only offered for download (E12).
 *
 * A draft keeps what CHANGED, not the map (version 3, `mapPatch.ts`; version 2 had no removals and is still read): the browser's storage holds a few megabytes and the DSL map is tens
 * of megabytes, so a draft of the whole map was refused on the first move ("the browser would not keep a copy"). The patch is made against
 * the copy the server holds and is put back on that same revision. Drafts of version 1, which hold the whole map, are still read.
 */

/** The key of the one-world editor's draft; also the prefix of the per-world keys. */
export const LEGACY_DRAFT_KEY = 'shatteredmaps.service.draft';
export const draftKey = (world: WorldId): string => `${LEGACY_DRAFT_KEY}.${world}`;
/** Set when the person chose to stop seeing the offer for the legacy draft; the draft itself stays where it is. */
export const LEGACY_HIDDEN_KEY = `${LEGACY_DRAFT_KEY}.legacy-hidden`;

interface DraftCommon {
  /** The world it belongs to; a draft stored under another world's key is refused. */
  world: WorldId;
  /** The revision of the shared map this draft was made from. */
  baseRevision: number;
  /** When it was written (ISO time). */
  at: string;
  log: ReviewLog;
  arranged: PositionSnapshot;
}

/** Version 1: the whole map. Read, and still written by nothing but older builds. */
export interface WholeDraft extends DraftCommon {
  version: 1;
  map: MapFile;
}

/** Versions 2 and 3: only what changed against the shared map at `baseRevision`. 3 also says what was removed. */
export interface PatchDraft extends DraftCommon {
  version: 2 | 3;
  patch: MapPatch;
}

export type Draft = WholeDraft | PatchDraft;

/** What a draft holds apart from its world (the one-world editor's draft had no world at all). */
type DraftBody = Omit<WholeDraft, 'world'>;
type AnyBody = DraftBody | Omit<PatchDraft, 'world'>;

const isList = (value: unknown): boolean => Array.isArray(value) && value.every((item) => typeof item === 'object' && item !== null);

/** The shape of a stored patch (a patch that does not fit the map is found when it is put on it, and the map it makes is validated then). */
function readPatch(raw: unknown): MapPatch | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Record<string, unknown>;
  if (!isList(p.continents) || !isList(p.areas) || !isList(p.subzones) || !isList(p.rooms) || !isList(p.links) || !isList(p.typedLinks)) return null;
  if ('generatedAt' in p && p.generatedAt !== null && typeof p.generatedAt !== 'string') return null;
  if (p.removed !== undefined && !isList(p.removed)) return null;
  return { ...p, removed: p.removed ?? [] } as unknown as MapPatch;
}

/** A stored draft with the world it says it belongs to (`undefined` for the one-world editor's), or `null` when it is not a draft. */
function readBody(text: string | null): { body: AnyBody; world: unknown } | null {
  if (!text) return null;
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (typeof raw !== 'object' || raw === null || (raw.version !== 1 && raw.version !== 2 && raw.version !== 3) || !Number.isInteger(raw.baseRevision) || (raw.baseRevision as number) < 0 || typeof raw.at !== 'string') return null;
  const common = { baseRevision: raw.baseRevision as number, at: raw.at, log: parseLog(raw.log), arranged: parseArranged(raw.arranged) };
  if (raw.version !== 1) {
    const patch = readPatch(raw.patch);
    return patch ? { body: { version: raw.version as 2 | 3, ...common, patch }, world: raw.world } : null;
  }
  const verdict = validateMapFile(raw.map);
  if (!verdict.ok) return null;
  return { body: { version: 1, ...common, map: verdict.map }, world: raw.world };
}

/** The draft of `world` as stored, or `null` if there is none or it is not one (a damaged draft, or one that names another world, is ignored, never an error). */
export function readDraft(world: WorldId, storage: Pick<Storage, 'getItem'> = localStorage): Draft | null {
  try {
    const found = readBody(storage.getItem(draftKey(world)));
    return found && found.world === world ? ({ ...found.body, world } as Draft) : null;
  } catch {
    return null;
  }
}

/** The one-world editor's draft, or `null`. It belongs to no world: it can only be downloaded or hidden, never restored. */
export function readLegacyDraft(storage: Pick<Storage, 'getItem'> = localStorage): DraftBody | null {
  try {
    if (storage.getItem(LEGACY_HIDDEN_KEY) !== null) return null;
    const found = readBody(storage.getItem(LEGACY_DRAFT_KEY))?.body;
    return found && found.version === 1 ? found : null; // the one-world editor only ever wrote the whole map
  } catch {
    return null;
  }
}

/** Stops the offer of the legacy draft. The draft is NOT removed: nothing here deletes it. */
export function hideLegacyDraft(storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(LEGACY_HIDDEN_KEY, '1');
  } catch {
    // the offer is shown again next time, which is the safe direction
  }
}

/** Stores the draft under its world's key. `false` when the browser would not keep it (the caller says so). */
export function writeDraft(draft: Draft, storage: Pick<Storage, 'setItem'> = localStorage): boolean {
  try {
    storage.setItem(draftKey(draft.world), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(world: WorldId, storage: Pick<Storage, 'removeItem'> = localStorage): void {
  try {
    storage.removeItem(draftKey(world));
  } catch {
    // nothing to do: a draft that cannot be removed is offered again, which is the safe direction
  }
}

/** What to offer when a draft is found next to the shared map at `currentRevision`. */
export type DraftOffer = { draft: Draft; stale: boolean };

export function offerDraft(draft: Draft | null, currentRevision: number): DraftOffer | null {
  return draft === null ? null : { draft, stale: draft.baseRevision !== currentRevision };
}

export const draftFileName = (date: string, world?: WorldId): string => `map-editor-draft-${world ? `${world}-` : ''}${date}.json`;

/**
 * The map a draft stands for: the whole map of a version 1 draft, or the patch put on `base` (the shared map at the draft's own revision).
 * `null` when there is no such base or the patch does not fit it.
 */
export function draftMap(draft: Draft, base: MapFile | null): MapFile | null {
  if (draft.version === 1) return draft.map;
  if (!base) return null;
  const applied = applyPatch(base, draft.patch);
  if (!applied) return null;
  const verdict = validateMapFile(applied);
  return verdict.ok ? verdict.map : null;
}

/**
 * The draft as a downloadable file: an ordinary map file, which the file controls open (as candidates, or as the audited file). A patch
 * draft made from an older revision has no map to put its changes on, so it is downloaded as the changes themselves.
 */
export function draftFileText(draft: Draft | DraftBody, base: MapFile | null): string {
  if (draft.version === 1) return JSON.stringify(draft.map);
  const map = draftMap(draft, base);
  if (map) return JSON.stringify(map);
  return JSON.stringify({ world: draft.world, baseRevision: draft.baseRevision, at: draft.at, patch: draft.patch, log: draft.log, arranged: draft.arranged });
}
