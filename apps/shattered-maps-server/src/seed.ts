import type { AuditLog } from './audit-log.js';
import type { MapsServerConfig } from './config.js';
import { ApiError } from './errors.js';
import type { PublishState } from './publish-state.js';
import { readSource, type WorldSources } from './sources/index.js';
import { SourceError } from './sources/source.js';
import { emptyLog, emptySnapshot } from './validators.js';
import type { World, WorldRegistry } from './world-registry.js';
import { countMap } from './world-routes.js';

/**
 * The deployment fills an empty world by itself: a world that has a source and no map yet is read from its source (the DSL site's
 * published folder, the MUD Builder's area files) and stored as its first copy. Only revision 0 is ever filled; a world that has a
 * map is never read, never replaced and never touched. The stored copy is saved by the system account, and the audit line says so.
 *
 * Nothing here needs a visitor, a session or a role. The source may not be ready when the server starts (the Builder comes up after
 * it, say), so a failed read is retried with a growing pause until the world has a map.
 */

export const SEED_ACCOUNT_ID = 'system';
export const SEED_USERNAME = 'deployment';
export const FIRST_RETRY_MS = 5_000;
export const MAX_RETRY_MS = 10 * 60_000;

export interface SeedDeps {
  config: Pick<MapsServerConfig, 'sourceTimeoutMs'>;
  registry: WorldRegistry;
  sources: WorldSources;
  audit: AuditLog;
  /** Where the published set a world's copy was built from is recorded (E21). Absent in a host that publishes nothing: the copy then has no alignment, which a publish refuses. */
  publishState?: PublishState;
  now: () => Date;
  /** A line for the host's log: a reason code only, never a path, a URL or a name. */
  log: (line: string) => void;
}

export type SeedOutcome = 'filled' | 'has-map' | 'no-source' | 'failed';

const reasonOf = (e: unknown): string => (e instanceof SourceError ? e.reason : e instanceof ApiError ? e.code : 'unexpected-error');

/** One world: fills it when it is empty and has a source. Never throws. */
export async function seedWorld(deps: SeedDeps, world: World): Promise<SeedOutcome> {
  const source = deps.sources[world.def.id];
  if (!source) return 'no-source';
  try {
    return await world.store.withLock(async (): Promise<SeedOutcome> => {
      if (world.store.read().revision !== 0) return 'has-map'; // a builder's Load, a save or an import got there first
      const read = await readSource(source, deps.config.sourceTimeoutMs);
      const copy = world.store.commit({ map: read.map, log: emptyLog(), arranged: emptySnapshot() }, SEED_ACCOUNT_ID, deps.now());
      if (read.versionId !== undefined) deps.publishState?.writeBase(world.def.id, read.versionId, deps.now());
      const counts = countMap(read.map);
      deps.audit.append({ at: copy.savedAt as string, action: 'load', world: world.def.id, accountId: SEED_ACCOUNT_ID, username: SEED_USERNAME, revision: copy.revision, ...counts, withheld: read.withheld.length });
      deps.log(`[maps-server] world ${world.def.id} filled from its source (revision ${copy.revision}, ${counts.areas} areas, ${counts.rooms} rooms)`);
      return 'filled';
    });
  } catch (e) {
    deps.log(`[maps-server] world ${world.def.id} not filled yet (${reasonOf(e)})`);
    return 'failed';
  }
}

/** One pass over the worlds, one after the other. Answers how many worlds with a source still have no map. */
export async function seedEmptyWorlds(deps: SeedDeps): Promise<{ pending: number }> {
  let pending = 0;
  for (const world of deps.registry.list()) {
    if ((await seedWorld(deps, world)) === 'failed') pending++;
  }
  return { pending };
}

/**
 * Runs a pass at once, then again after 5 s, 10 s, 20 s and so on up to 10 minutes, for as long as a world with a source is still
 * empty because its read failed. Returns the function that stops it. The pause never keeps the process alive on its own.
 */
export function startSeeding(deps: SeedDeps, pauses: { first: number; max: number } = { first: FIRST_RETRY_MS, max: MAX_RETRY_MS }): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const pass = async (pause: number): Promise<void> => {
    const { pending } = await seedEmptyWorlds(deps);
    if (stopped || pending === 0) return;
    timer = setTimeout(() => void pass(Math.min(pause * 2, pauses.max)), pause);
    timer.unref();
  };
  void pass(pauses.first);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
