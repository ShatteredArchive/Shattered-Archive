import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import { ApiError } from '../errors.js';
import type { SourceKind } from '../worlds.js';
import { readMap } from '../validators.js';

/**
 * Where a world's first copy comes from. A source reads EVERYTHING it needs, builds one map and validates it with the same strict
 * reader a save goes through, or it fails whole with a short reason: a half-read source never reaches the store (SRCIMP-01).
 * Nothing a source says in a failure carries a host path or a URL.
 */

export type SourceFailure = 'source-not-configured' | 'source-unreadable' | 'source-invalid' | 'source-timeout';

const STATUS: Record<SourceFailure, number> = {
  'source-not-configured': 503,
  'source-unreadable': 502,
  'source-invalid': 502,
  'source-timeout': 504,
};

/** A source failure, as the reason name and a sentence for a person. `extra` is what the answer adds (file names, counts). */
export class SourceError extends Error {
  constructor(
    readonly reason: SourceFailure,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'SourceError';
  }

  toApiError(): ApiError {
    return new ApiError(STATUS[this.reason], this.reason, this.message, this.extra);
  }
}

export interface SourceMap {
  map: MapFile;
  /** Files or areas the source left out on purpose (the withhold list), named for the report. */
  withheld: string[];
  /** The version id of the published set the map was built from (the DSL folder's manifest), when it has one: the editor's copy is "aligned" with exactly that set. */
  versionId?: string;
}

export interface WorldSource {
  readonly kind: SourceKind;
  /** Reads the source whole. `signal` is the deadline: when it fires the read stops and the failure is `source-timeout`. */
  read(signal: AbortSignal): Promise<SourceMap>;
}

/** Throws the timeout failure when the deadline has passed. Called between steps of a read. */
export function checkDeadline(signal: AbortSignal): void {
  if (signal.aborted) throw new SourceError('source-timeout', 'The source took too long to read. Nothing was stored.');
}

/**
 * The built map, checked with the strict reader and the size cap a save has. A source that builds something the editor would refuse
 * is `source-invalid`, never stored.
 */
export function checkedMap(raw: unknown, maxBytes: number): MapFile {
  let map: MapFile;
  try {
    map = readMap(raw);
  } catch (e) {
    throw new SourceError('source-invalid', `The map built from the source is not valid. ${(e as ApiError).message} Nothing was stored.`);
  }
  const rooms = map.continents.reduce((n, c) => n + c.areas.reduce((m, a) => m + a.subzones.reduce((k, s) => k + s.rooms.length, 0), 0), 0);
  if (rooms === 0) throw new SourceError('source-invalid', 'The map built from the source has no rooms. Nothing was stored.');
  const bytes = Buffer.byteLength(JSON.stringify(map));
  if (bytes > maxBytes) throw new SourceError('source-invalid', `The map built from the source is larger than the ${+(maxBytes / (1024 * 1024)).toFixed(2)} MiB the server keeps. Nothing was stored.`);
  return map;
}
