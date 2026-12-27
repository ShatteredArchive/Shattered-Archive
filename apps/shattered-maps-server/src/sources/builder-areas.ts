import { mapFromMerc, type MercAreaInput } from '@shatteredarchive/shattered-maps-core';

import { isPlainFileName, withholdMatches } from '../file-names.js';
import { checkDeadline, checkedMap, SourceError, type SourceMap, type WorldSource } from './source.js';

/**
 * The Simulacrum world's source: the MUD Builder's own area files, read through the Builder's open read routes
 * (`GET /api/areas` for the list, `GET /api/areas/:file` for one file, which answers `{file, area, baseHash}`) and converted by the
 * core's `mapFromMerc`. The editor never reads area files from disk and never writes to the Builder.
 *
 * The Builder is another service, so what it says is untrusted input: the list and every file have a size cap, the list has a count
 * cap, file names must be plain names, requests go four at a time under the one deadline plus a per-request limit, redirects are
 * refused, and a single failure (a down Builder, a file the Builder itself flags with an error, a file that will not convert) fails
 * the whole load. Failure messages never carry the Builder's address.
 *
 * The withhold list keeps files out (the private Arkane mirror): each entry is a file name or a prefix ending in `*`. Every entry must
 * match a listed file: an entry that matches nothing is more likely a typo than a file that is gone, and a typo would let a private
 * file in.
 */

export const MAX_AREAS = 500;
export const CONCURRENCY = 4;
export const MAX_LIST_BYTES = 2 * 1024 * 1024;
export const MAX_AREA_BYTES = 8 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 128 * 1024 * 1024;
export const REQUEST_TIMEOUT_MS = 20_000;
const ERROR_FILES_SHOWN = 10;

export interface BuilderAreasOptions {
  baseUrl: string;
  withhold: readonly string[];
  /** The most bytes the finished map may have (the server's save cap). */
  maxMapBytes: number;
  /** The date written into the map (`YYYY-MM-DD`). */
  today: () => string;
  fetchFn?: typeof fetch;
  requestTimeoutMs?: number;
  /** Smaller caps than the defaults (tests). */
  limits?: Partial<{ areas: number; listBytes: number; areaBytes: number; totalBytes: number }>;
}

const invalid = (what: string, extra?: Record<string, unknown>): SourceError => new SourceError('source-invalid', `The Builder's area files cannot be used (${what}). Nothing was stored.`, extra);
const unreadable = (what: string): SourceError => new SourceError('source-unreadable', `The Builder could not be read (${what}). Nothing was stored.`);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The body as text, stopping at `maxBytes`: a Builder that sends more is refused, whatever its Content-Length said. */
async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length')); // absent or not a number: not greater than anything, the body is counted below
  if (declared > maxBytes) throw invalid('an answer is too large');
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      throw invalid('an answer is too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function builderAreasSource(options: BuilderAreasOptions): WorldSource {
  const fetchFn = options.fetchFn ?? fetch;
  const requestTimeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const maxAreas = options.limits?.areas ?? MAX_AREAS;
  const maxListBytes = options.limits?.listBytes ?? MAX_LIST_BYTES;
  const maxAreaBytes = options.limits?.areaBytes ?? MAX_AREA_BYTES;
  const maxTotalBytes = options.limits?.totalBytes ?? MAX_TOTAL_BYTES;

  /** One GET as parsed JSON and its size. A refusal, a redirect, a network failure or a timeout is a named failure. */
  async function getJson(route: string, cap: number, signal: AbortSignal): Promise<{ json: unknown; bytes: number }> {
    checkDeadline(signal);
    let res: Response;
    try {
      res = await fetchFn(`${options.baseUrl}${route}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]), redirect: 'error', headers: { accept: 'application/json' } });
    } catch (e) {
      checkDeadline(signal);
      if ((e as Error).name === 'TimeoutError') throw new SourceError('source-timeout', 'The Builder did not answer in time. Nothing was stored.');
      throw unreadable('it could not be reached');
    }
    if (!res.ok) throw unreadable(`it answered ${res.status}`);
    let text: string;
    try {
      text = await readCapped(res, cap);
    } catch (e) {
      if (e instanceof SourceError) throw e;
      checkDeadline(signal);
      throw (e as Error).name === 'TimeoutError' ? new SourceError('source-timeout', 'The Builder did not answer in time. Nothing was stored.') : unreadable('an answer was cut off');
    }
    try {
      return { json: JSON.parse(text), bytes: text.length };
    } catch {
      throw invalid('an answer is not JSON');
    }
  }

  return {
    kind: 'builder-areas',
    async read(signal: AbortSignal): Promise<SourceMap> {
      const { json: list } = await getJson('/api/areas', maxListBytes, signal);
      if (!isObject(list) || !Array.isArray(list.areas)) throw invalid('the area list is malformed');
      if (list.areas.length > maxAreas) throw invalid(`the Builder lists more than ${maxAreas} areas`);

      const listed: { file: string; error: boolean }[] = [];
      for (const entry of list.areas) {
        if (!isObject(entry) || typeof entry.file !== 'string' || !isPlainFileName(entry.file)) throw invalid('the area list holds a file name that is not a plain name');
        listed.push({ file: entry.file, error: entry.error !== undefined && entry.error !== null && entry.error !== '' });
      }

      const unmatched = options.withhold.filter((entry) => !listed.some((l) => withholdMatches(entry, l.file)));
      if (unmatched.length > 0) {
        throw invalid(`the withhold list has ${unmatched.length} entr${unmatched.length === 1 ? 'y' : 'ies'} that match${unmatched.length === 1 ? 'es' : ''} no file the Builder lists, so nothing was loaded in case one is misspelled`, { unmatched: unmatched.slice(0, ERROR_FILES_SHOWN) });
      }
      const isHeld = (file: string): boolean => options.withhold.some((entry) => withholdMatches(entry, file));
      const wanted = listed.filter((l) => !isHeld(l.file));
      const withheld = listed.filter((l) => isHeld(l.file)).map((l) => l.file);
      if (wanted.length === 0) throw invalid('there is no area file to load');
      const flagged = wanted.filter((l) => l.error).map((l) => l.file);
      if (flagged.length > 0) {
        throw invalid(`${flagged.length} area file${flagged.length === 1 ? '' : 's'} in the Builder ${flagged.length === 1 ? 'has' : 'have'} errors`, { files: flagged.slice(0, ERROR_FILES_SHOWN), more: Math.max(0, flagged.length - ERROR_FILES_SHOWN) });
      }

      // four requests at a time; the first failure stops the others, and the files keep the list's order
      const stop = new AbortController();
      const inner = AbortSignal.any([signal, stop.signal]);
      const inputs: (MercAreaInput | undefined)[] = new Array(wanted.length).fill(undefined);
      let next = 0;
      let total = 0;
      const worker = async (): Promise<void> => {
        while (next < wanted.length) {
          const index = next++;
          const { file } = wanted[index];
          const { json, bytes } = await getJson(`/api/areas/${encodeURIComponent(file)}`, maxAreaBytes, inner);
          total += bytes;
          if (total > maxTotalBytes) throw invalid('the files together are too large');
          if (!isObject(json) || json.file !== file || !isObject(json.area)) throw invalid('an area file is malformed');
          inputs[index] = { file, area: json.area as unknown as MercAreaInput['area'] };
        }
      };
      try {
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, wanted.length) }, () => worker().catch((e: unknown) => {
          stop.abort();
          throw e;
        })));
      } catch (e) {
        checkDeadline(signal);
        throw e;
      }

      checkDeadline(signal);
      let converted: ReturnType<typeof mapFromMerc>;
      try {
        converted = mapFromMerc(inputs as MercAreaInput[], { date: options.today() });
      } catch {
        throw invalid('a file could not be converted to a map');
      }
      return { map: checkedMap(converted.map, options.maxMapBytes), withheld };
    },
  };
}
