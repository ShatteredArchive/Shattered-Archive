import fs from 'fs';
import path from 'path';

import { AreaStoreError, assertValidAreaFileName } from './area-store.js';

/**
 * AI-ANNOTATION
 * @ai-summary Where a room sits on the Map tab, kept OUTSIDE the .are file: a shared layout per area
 *   (`<areaPath>/maplayout/shared/<file>.json`, whole cells, the core layout builders work from and the
 *   world-map pipeline reads) and a personal layout per account and area
 *   (`<areaPath>/maplayout/personal/<accountId>/<file>.json`, at most two decimals). Each file is
 *   `{ rev, updatedAt, positions }`; a save names the `rev` it was loaded at (409 when it moved).
 * @ai-public MapLayoutStore, LayerDoc, LayoutConflictError, MAX_CELL, MAX_LAYOUT_ROOMS
 * @ai-notes A missing or damaged file reads as "no layout" (the map falls back to the BFS seed), never
 *   throws. Writes go to a temp file then rename, and are refused when disk writes are off. The
 *   limits are the same numbers as mud-builder-client's layout-layers.ts and shattered-maps-core's
 *   builderLayout (HANDOFF-01). Room numbers the area does not have are dropped on write (a position
 *   outlives a deleted room otherwise). The account id is a server-made hex id, never user input; the
 *   pattern check is defence in depth, as in snippet-store.ts. The folder sits in the area dir like
 *   snippets/, auth/ and skills.dat: area.lst drives registration, so an extra folder is inert.
 */

export const MAX_CELL = 100_000;
export const MAX_LAYOUT_ROOMS = 5000;

const VALID_ACCOUNT_ID = /^[a-zA-Z0-9_-]+$/;

export interface Position {
  x: number;
  y: number;
}

export type Positions = Record<string, Position>;

export interface LayerDoc {
  rev: number;
  updatedAt: string;
  positions: Positions;
}

/** A save named a `baseRev` that is no longer the file's revision (someone saved in between). */
export class LayoutConflictError extends AreaStoreError {
  constructor(public readonly currentRev: number | null) {
    super('the layout changed since it was loaded: reload it before saving', 409);
    this.name = 'LayoutConflictError';
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The one reader of a positions object, whichever route it came by (SETTINGS-04). Whole numbers when `whole`, else at most two
 * decimals. Room numbers outside `validVnums` are dropped. Anything else wrong throws a 400.
 */
export function normalizePositions(
  input: unknown,
  opts: { whole: boolean; validVnums: ReadonlySet<number> },
): Positions {
  if (!isRecord(input)) throw new AreaStoreError('"positions" must be an object keyed by room number', 400);
  const entries = Object.entries(input);
  if (entries.length > MAX_LAYOUT_ROOMS)
    throw new AreaStoreError(`a layout holds at most ${MAX_LAYOUT_ROOMS} rooms`, 400);
  const out: Positions = {};
  for (const [key, value] of entries) {
    if (!/^\d{1,9}$/.test(key)) throw new AreaStoreError(`${JSON.stringify(key)} is not a room number`, 400);
    const vnum = Number(key);
    if (!isRecord(value)) throw new AreaStoreError(`room ${vnum}: position must be { x, y }`, 400);
    if (Object.keys(value).some((k) => k !== 'x' && k !== 'y'))
      throw new AreaStoreError(`room ${vnum}: only x and y are allowed`, 400);
    for (const axis of ['x', 'y'] as const) {
      const n = value[axis];
      if (typeof n !== 'number' || !Number.isFinite(n))
        throw new AreaStoreError(`room ${vnum}: ${axis} must be a number`, 400);
      if (Math.abs(n) > MAX_CELL) throw new AreaStoreError(`room ${vnum}: ${axis} is outside ±${MAX_CELL}`, 400);
      if (opts.whole ? !Number.isInteger(n) : Math.abs(n * 100 - Math.round(n * 100)) > 1e-6)
        throw new AreaStoreError(
          `room ${vnum}: ${axis} must be ${opts.whole ? 'a whole number' : 'a number with at most two decimals'}`,
          400,
        );
    }
    if (!opts.validVnums.has(vnum)) continue;
    out[String(vnum)] = { x: value.x as number, y: value.y as number };
  }
  return out;
}

function isLayerDoc(v: unknown): v is LayerDoc {
  return (
    isRecord(v) &&
    typeof v.rev === 'number' &&
    Number.isInteger(v.rev) &&
    v.rev >= 1 &&
    typeof v.updatedAt === 'string' &&
    isRecord(v.positions)
  );
}

export class MapLayoutStore {
  private readonly dir: string;

  constructor(
    areaPath: string,
    private readonly writeEnabled: boolean,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.dir = path.join(areaPath, 'maplayout');
  }

  private sharedPath(file: string): string {
    assertValidAreaFileName(file);
    return path.join(this.dir, 'shared', `${file}.json`);
  }

  private personalPath(accountId: string, file: string): string {
    assertValidAreaFileName(file);
    if (!VALID_ACCOUNT_ID.test(accountId)) throw new AreaStoreError('invalid account', 400);
    return path.join(this.dir, 'personal', accountId, `${file}.json`);
  }

  private read(target: string): LayerDoc | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8')) as unknown;
      return isLayerDoc(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private write(target: string, baseRev: number | null, positions: Positions): LayerDoc {
    if (!this.writeEnabled) {
      throw new AreaStoreError('disk writes are disabled (MUD_WRITE_ENABLED is not "true")', 403);
    }
    const current = this.read(target);
    if ((current?.rev ?? null) !== baseRev) throw new LayoutConflictError(current?.rev ?? null);
    const doc: LayerDoc = { rev: (current?.rev ?? 0) + 1, updatedAt: this.now().toISOString(), positions };
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(doc));
    fs.renameSync(tmp, target);
    return doc;
  }

  readShared(file: string): LayerDoc | null {
    return this.read(this.sharedPath(file));
  }

  writeShared(file: string, baseRev: number | null, positions: Positions): LayerDoc {
    return this.write(this.sharedPath(file), baseRev, positions);
  }

  readPersonal(accountId: string, file: string): LayerDoc | null {
    return this.read(this.personalPath(accountId, file));
  }

  writePersonal(accountId: string, file: string, baseRev: number | null, positions: Positions): LayerDoc {
    return this.write(this.personalPath(accountId, file), baseRev, positions);
  }

  /** Removes the personal layout (the map then shows the shared one). Returns whether a file was there. */
  deletePersonal(accountId: string, file: string): boolean {
    const target = this.personalPath(accountId, file);
    if (!this.writeEnabled) {
      throw new AreaStoreError('disk writes are disabled (MUD_WRITE_ENABLED is not "true")', 403);
    }
    try {
      fs.unlinkSync(target);
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw e;
    }
  }
}
