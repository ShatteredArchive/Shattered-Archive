import type { MapsServerConfig } from '../config.js';
import type { WorldId } from '../worlds.js';
import { builderAreasSource } from './builder-areas.js';
import { dslFolderSource } from './dsl-folder.js';
import { SourceError, type SourceMap, type WorldSource } from './source.js';

export type WorldSources = Partial<Record<WorldId, WorldSource>>;

/** The sources the config names. A world with none is simply absent: the server still starts and serves its reads (OPTSVC-01). */
export function createSources(config: MapsServerConfig, now: () => Date = () => new Date()): WorldSources {
  const sources: WorldSources = {};
  if (config.dslWorldMapDir !== undefined) sources.dsl = dslFolderSource(config.dslWorldMapDir, config.maxMapBytes);
  if (config.builderUrl !== undefined) {
    sources.sandbox = builderAreasSource({ baseUrl: config.builderUrl, withhold: config.sandboxWithhold, maxMapBytes: config.maxMapBytes, today: () => now().toISOString().slice(0, 10) });
  }
  return sources;
}

/**
 * One read of a source under the deadline. Whatever goes wrong becomes a `SourceError` (a short reason, never a path or a URL); the
 * cause is logged as a code only. A read that is still running at the deadline is told to stop and its answer is dropped.
 */
export async function readSource(source: WorldSource, timeoutMs: number): Promise<SourceMap> {
  const controller = new AbortController();
  const timeout = new SourceError('source-timeout', 'The source took too long to read. Nothing was stored.');
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const deadline = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(timeout), { once: true }));
  const reading = source.read(controller.signal);
  reading.catch(() => undefined); // a read that loses the race may fail later; that is not an unhandled rejection
  try {
    return await Promise.race([reading, deadline]);
  } catch (e) {
    if (e instanceof SourceError) throw e;
    console.error(`[maps-server] a source read failed (${(e as NodeJS.ErrnoException).code ?? 'unexpected error'})`);
    throw new SourceError('source-unreadable', 'The source could not be read. Nothing was stored.');
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
