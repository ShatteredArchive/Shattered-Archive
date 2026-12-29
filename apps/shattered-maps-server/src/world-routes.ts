import type { Express, Request } from 'express';
import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import type { AuditLog } from './audit-log.js';
import type { MapsServerConfig } from './config.js';
import { readJsonBody } from './body.js';
import { ApiError, badRequest, conflict, forbidden, unavailable, unprocessable } from './errors.js';
import { worldActionLimiter } from './rate-limit.js';
import { can, requiredTier, type Action } from './permissions.js';
import { PublishState } from './publish-state.js';
import { folderStatus, mayPublishInto, readFolderManifest, type FolderState } from './folder-state.js';
import { publishToFolders, type PublishRefusal } from './publisher.js';
import { EXAMPLES_SHOWN, planReplace, type CountedRefs, type ReplacePlan } from './replace.js';
import type { RoleStore } from './role-store.js';
import { requireAccount, type Account, type AccountResolver } from './session-account.js';
import { readSource, type WorldSources } from './sources/index.js';
import { SourceError, type WorldSource } from './sources/source.js';
import { emptyLog, emptySnapshot } from './validators.js';
import { type SourceKind, type WorldId } from './worlds.js';
import { requireWorld, type World, type WorldRegistry } from './world-registry.js';

export interface WorldRouteDeps {
  config: MapsServerConfig;
  registry: WorldRegistry;
  roles: RoleStore;
  accounts: AccountResolver;
  audit: AuditLog;
  sources: WorldSources;
  now: () => Date;
}

/** What the world list says about one world. Never a path, a URL or a withhold list: anyone may read it (E15). */
export interface PublicWorld {
  id: WorldId;
  name: string;
  sourceKind: SourceKind;
  /** Whether the server has a source to load this world from. */
  configured: boolean;
  /** `null` when the stored copy cannot be read (the host has to look at it). */
  revision: number | null;
  /** No copy has been stored yet (revision 0). */
  empty: boolean;
  unreadable: boolean;
  savedAt: string | null;
  counts: MapCounts;
  /** The DSL world only: whether the editor may publish it, and what was last published. */
  publish?: PublicPublish;
}

export interface PublicPublish {
  /** The host switched publishing on (`DSL_WORLD_MAP_PUBLISH`) and gave a folder. Says nothing of the folder itself. */
  enabled: boolean;
  /** The saved revision that was last published, the id its slices carry and when; all null for a world never published from here. */
  publishedRevision: number | null;
  versionId: string | null;
  publishedAt: string | null;
  /** Only while publishing is on: how the folder the site serves compares with the set this editor's copy was last aligned with. Newer data there is never replaced (E19). */
  folder?: { state: FolderState; versionId: string | null; publishedAt: string | null };
  /** Only while publishing is on: a publish also writes the repository's release folder. */
  release?: boolean;
}

/** A day as a manifest writes it. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The note on a flag the replace closed. */
export const REPLACED_NOTE = 'replaced from source';

/** What a change count looks like to the page: totals per kind and the first few entities. */
const shownRefs = (refs: CountedRefs) => ({ total: refs.total, byKind: refs.byKind, examples: refs.examples });

export interface MapCounts {
  areas: number;
  rooms: number;
}

export function countMap(map: MapFile): MapCounts {
  let areas = 0;
  let rooms = 0;
  for (const continent of map.continents) {
    for (const area of continent.areas) {
      areas++;
      for (const subzone of area.subzones) rooms += subzone.rooms.length;
    }
  }
  return { areas, rooms };
}

/** Whether the config names a source for the world. */
export function sourceConfigured(config: MapsServerConfig, kind: SourceKind): boolean {
  return kind === 'published-folder' ? config.dslWorldMapDir !== undefined : config.builderUrl !== undefined;
}

/**
 * The world list: what the page shows to choose from. Reading is open to everyone. A world whose file cannot be read is listed as
 * unreadable instead of failing the whole list, so the other world stays usable.
 */
export function registerWorldRoutes(app: Express, deps: WorldRouteDeps): void {
  // counting walks every room, so it is done once per revision of a world
  const counted = new Map<WorldId, { revision: number; counts: PublicWorld['counts'] }>();
  const published = new PublishState(deps.config.dataDir);
  const limit = worldActionLimiter();

  /** Only the world whose source is the published folder can be published into it. */
  const publishable = (def: { sourceKind: SourceKind }): boolean => def.sourceKind === 'published-folder';
  const publishInfo = (id: WorldId): PublicPublish => {
    const marker = published.read(id);
    const info: PublicPublish = { enabled: deps.config.dslPublishEnabled, publishedRevision: marker?.revision ?? null, versionId: marker?.versionId ?? null, publishedAt: marker?.publishedAt ?? null };
    const dir = deps.config.dslWorldMapDir;
    if (!info.enabled || dir === undefined) return info;
    const read = readFolderManifest(dir, true);
    const seen = read.kind === 'ok' ? read : null;
    return { ...info, folder: { state: folderStatus(published.readBase(id), read), versionId: seen?.versionId ?? null, publishedAt: seen?.publishedAt ?? null }, release: deps.config.dslReleaseDir !== undefined };
  };

  app.get('/api/worlds', (_req, res) => {
    const worlds: PublicWorld[] = deps.registry.list().map(({ def, store }) => {
      const base = { id: def.id, name: def.name, sourceKind: def.sourceKind, configured: sourceConfigured(deps.config, def.sourceKind), ...(publishable(def) ? { publish: publishInfo(def.id) } : {}) };
      try {
        const copy = store.read();
        let entry = counted.get(def.id);
        if (!entry || entry.revision !== copy.revision) {
          entry = { revision: copy.revision, counts: countMap(copy.map) };
          counted.set(def.id, entry);
        }
        return { ...base, revision: copy.revision, empty: copy.revision === 0, unreadable: false, savedAt: copy.savedAt, counts: entry.counts };
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        return { ...base, revision: null, empty: false, unreadable: true, savedAt: null, counts: { areas: 0, rooms: 0 } };
      }
    });
    res.json({ worlds });
  });

  const NEEDS: Record<'load' | 'replace' | 'publish', { code: string; message: string; locked: string }> = {
    load: { code: 'needs-builder', message: 'Loading a world from its source needs a builder account.', locked: 'The roles file on the server cannot be read, so nothing can be loaded until the host fixes it.' },
    replace: { code: 'needs-manager', message: 'Replacing a world from its source needs a manager account.', locked: 'The roles file on the server cannot be read, so nothing can be replaced until the host fixes it.' },
    publish: { code: 'needs-builder', message: 'Publishing needs a builder account.', locked: 'The roles file on the server cannot be read, so nothing can be published until the host fixes it.' },
  };

  /** The first four checks of every world action, in the order that is the contract (GATE-01, E20): the world, an account, the roles file, the tier. */
  async function whoMay(req: Request, action: 'load' | 'replace' | 'publish'): Promise<{ world: World; account: Account }> {
    const world = requireWorld(deps.registry, req.params.world);
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', NEEDS[action].locked);
    const tier = deps.roles.tierFor(account.accountId);
    const need: Action = action;
    if (!can(tier, need)) throw forbidden(NEEDS[action].code, NEEDS[action].message, { needs: requiredTier(need) });
    return { world, account };
  }

  /** Then a source. Nothing about the source is read before all of them passed; the same-origin check ran before them. */
  async function authorise(req: Request, action: 'load' | 'replace'): Promise<{ world: World; account: Account; source: WorldSource }> {
    const { world, account } = await whoMay(req, action);
    const source = deps.sources[world.def.id];
    if (!source) throw new SourceError('source-not-configured', 'This world has no source set up on the server.').toApiError();
    return { world, account, source };
  }

  async function readFrom(source: WorldSource) {
    try {
      return await readSource(source, deps.config.sourceTimeoutMs);
    } catch (e) {
      throw (e as SourceError).toApiError(); // readSource only ever throws a SourceError
    }
  }

  /**
   * Fills a world's EMPTY copy from its source. Under the world's lock the revision must still be 0 (a second builder who pressed
   * the button at the same time gets 409) and only then is the source touched. The result is stored in one step, or nothing is.
   */
  app.post('/api/worlds/:world/load', limit, async (req, res) => {
    const { world, account, source } = await authorise(req, 'load');

    const outcome = await world.store.withLock(async () => {
      const current = world.store.read();
      if (current.revision !== 0) {
        throw conflict('not-empty', 'This world already has a map. Loading only fills an empty one; a manager can replace it.', { revision: current.revision });
      }
      const read = await readFrom(source);
      const copy = world.store.commit({ map: read.map, log: emptyLog(), arranged: emptySnapshot() }, account.accountId, deps.now());
      if (read.versionId !== undefined) published.writeBase(world.def.id, read.versionId, deps.now());
      const counts = countMap(read.map);
      deps.audit.append({ at: copy.savedAt as string, action: 'load', world: world.def.id, accountId: account.accountId, username: account.username, revision: copy.revision, ...counts, withheld: read.withheld.length });
      return { revision: copy.revision, savedAt: copy.savedAt, counts, withheld: read.withheld };
    });

    res.json({ world: world.def.id, ...outcome });
  });

  const present = (plan: ReplacePlan) => ({
    added: shownRefs(plan.added),
    modified: shownRefs(plan.modified),
    removed: shownRefs(plan.removed),
    arrangedLost: plan.arrangedLost,
    logKept: plan.logKept,
    flags: { open: plan.flags.open, kept: plan.flags.keep.length, closing: plan.flags.close.length, closingList: plan.flags.close.slice(0, EXAMPLES_SHOWN).map((f) => ({ id: f.id, target: f.target })) },
  });

  /**
   * What a replace would do, without doing it: reads the source, compares it with the shared copy and answers the numbers. Nothing is
   * stored. The page shows this before its confirm button, and the replace itself works the numbers out again.
   */
  app.post('/api/worlds/:world/replace/preview', limit, async (req, res) => {
    const { world, source } = await authorise(req, 'replace');
    const current = world.store.read();
    if (current.revision === 0) throw conflict('empty', 'This world has no map to replace. Load it from its source instead.', { revision: 0 });
    const read = await readFrom(source);
    const plan = planReplace(current, read.map, world.flags.read());
    res.json({ world: world.def.id, baseRevision: current.revision, source: countMap(read.map), current: countMap(current.map), withheld: read.withheld, ...present(plan) });
  });

  /**
   * Replaces a filled copy with a fresh read of its source. `baseRevision` must be the revision the manager looked at (409 otherwise),
   * and the source is read AGAIN under the locks: the preview is not trusted. The new copy keeps the review log and starts with no
   * arranged layout, the old copy stays as the previous copy, and the open flags whose target is gone are closed as dismissed in
   * the same locked step (flags are locked inside the map lock, never the other way round).
   */
  app.post('/api/worlds/:world/replace', limit, async (req, res) => {
    const { world, account, source } = await authorise(req, 'replace');
    const body = await readJsonBody(req, 1024);
    const base = typeof body === 'object' && body !== null ? (body as { baseRevision?: unknown }).baseRevision : undefined;
    if (base === undefined) throw badRequest('missing-base', 'The request says no revision it was based on. Preview the replace first.');
    if (typeof base !== 'number' || !Number.isInteger(base) || base < 0) throw badRequest('bad-base', 'baseRevision must be a whole number from 0.');

    const outcome = await world.store.withLock(async () => {
      const current = world.store.read();
      if (current.revision === 0) throw conflict('empty', 'This world has no map to replace. Load it from its source instead.', { revision: 0 });
      if (base !== current.revision) {
        throw conflict('stale-revision', 'The map changed since you previewed the replace. Preview it again.', { revision: current.revision });
      }
      const read = await readFrom(source);
      return world.flags.withLock(() => {
        const plan = planReplace(current, read.map, world.flags.read());
        const copy = world.store.commit({ map: read.map, log: current.log, arranged: emptySnapshot() }, account.accountId, deps.now());
        if (read.versionId !== undefined) published.writeBase(world.def.id, read.versionId, deps.now());
        const at = copy.savedAt as string;
        const closeIds = new Set(plan.flags.close.map((f) => f.id));
        world.flags.closeWhere((f) => closeIds.has(f.id), { accountId: account.accountId, username: account.username }, at, REPLACED_NOTE);
        const counts = countMap(read.map);
        deps.audit.append({
          at,
          action: 'replace',
          world: world.def.id,
          accountId: account.accountId,
          username: account.username,
          revision: copy.revision,
          ...counts,
          added: plan.added.total,
          modified: plan.modified.total,
          removed: plan.removed.total,
          flagsKept: plan.flags.keep.length,
          flagsClosed: plan.flags.close.length,
          withheld: read.withheld.length,
        });
        return { revision: copy.revision, savedAt: copy.savedAt, counts, withheld: read.withheld, ...present(plan) };
      });
    });

    res.json({ world: world.def.id, ...outcome });
  });

  /** What a refused publish says: the host's problems are 503 with a fixed sentence, never a path. */
  const REFUSALS: Record<Exclude<PublishRefusal, 'invalid-map'>, string> = {
    'candidates-folder': 'The folder this server publishes into is not one it may write (it is the unaudited layer). The host has to fix it.',
    'manifest-unreadable': 'The manifest in the folder this server publishes into cannot be read, so it was not overwritten. The host has to look at it.',
    'not-audited': 'The manifest in the folder this server publishes into is not an audited one, so it was not overwritten. The host has to look at it.',
    'write-failed': 'The files could not be written to the folder this server publishes into. The host has to look at it.',
  };

  /**
   * Publishes the world's SAVED copy (never what a page holds) as the slices the site serves, into the folder the host named. The same
   * checks as every world action, then: the host's switch (503 `publish-off`), `baseRevision` (the revision the visitor saw), and under
   * the world's lock an empty copy (409), a stale base (409), a revision that is already the published one (409, which is also what a
   * second press at the same moment gets) and only then the files. The manifest is written last. Who published is in the audit log;
   * the answer carries counts and the version id and never the folder.
   */
  app.post('/api/worlds/:world/publish', limit, async (req, res) => {
    const { world, account } = await whoMay(req, 'publish');
    if (!publishable(world.def)) throw badRequest('not-publishable', 'This world has no published folder to write to.');
    const folder = deps.config.dslWorldMapDir;
    if (!deps.config.dslPublishEnabled || folder === undefined) throw unavailable('publish-off', 'Publishing is not switched on for this server.');
    const body = await readJsonBody(req, 1024);
    const base = typeof body === 'object' && body !== null ? (body as { baseRevision?: unknown }).baseRevision : undefined;
    if (base === undefined) throw badRequest('missing-base', 'The request says no revision it was based on. Save, then publish the revision you see.');
    if (typeof base !== 'number' || !Number.isInteger(base) || base < 0) throw badRequest('bad-base', 'baseRevision must be a whole number from 0.');

    const outcome = await world.store.withLock(() => {
      const current = world.store.read();
      if (current.revision === 0) throw conflict('empty', 'This world has no saved map to publish.', { revision: 0 });
      if (base !== current.revision) throw conflict('stale-revision', 'The map changed since you saw it. Reload it, then publish.', { revision: current.revision });
      const last = published.read(world.def.id);
      if (last?.revision === current.revision) throw conflict('already-published', 'This revision is already published. Save a change first.', { revision: current.revision, versionId: last.versionId });

      // never replace newer data: the folder must still be the set this copy was last aligned with (read now, not from the list's cache)
      const staging = readFolderManifest(folder);
      const state = folderStatus(published.readBase(world.def.id), staging);
      if (state === 'unreadable') throw unavailable('publish-failed', REFUSALS['manifest-unreadable']);
      if (!mayPublishInto(state)) {
        throw conflict(
          'folder-changed',
          state === 'newer'
            ? 'The published map was changed since this copy was loaded, so publishing would replace newer data. Replace this copy from the published map first.'
            : 'It is not known which published map this copy was loaded from, so publishing could replace newer data. Replace this copy from the published map once, then publish.',
          { state },
        );
      }
      const releaseDir = deps.config.dslReleaseDir;
      if (releaseDir !== undefined && staging.kind === 'ok') {
        const release = readFolderManifest(releaseDir);
        if (release.kind === 'ok' && DAY.test(release.publishedAt ?? '') && DAY.test(staging.publishedAt ?? '') && (release.publishedAt as string) > (staging.publishedAt as string)) {
          throw conflict('release-newer', 'The release folder holds a map dated after the published one, so it was not overwritten. The host has to look at it.');
        }
      }

      const at = deps.now();
      const dirs = releaseDir === undefined ? [folder] : [folder, releaseDir];
      const result = publishToFolders(current.map, dirs, { date: at.toISOString().slice(0, 10), routes: current.routes });
      if (!result.ok) {
        if (result.reason === 'invalid-map') throw unprocessable('invalid-map', 'The saved map does not pass the strict check, so nothing was published.', { problems: result.errors });
        if (result.reason === 'write-failed' && result.versionId !== undefined) {
          // the staging folder holds the new set: the copy is aligned with it, but this is not a finished publish (no marker), so a retry is allowed
          published.writeBase(world.def.id, result.versionId, at);
          deps.audit.append({ at: at.toISOString(), action: 'publish', world: world.def.id, accountId: account.accountId, username: account.username, revision: current.revision, versionId: result.versionId, ...countMap(current.map), released: false });
          throw unavailable('publish-partial', 'The map was published for the local site, but the release folder could not be written. Press Publish again; nothing else changed.');
        }
        throw unavailable('publish-failed', REFUSALS[result.reason]);
      }
      published.writeBase(world.def.id, result.versionId, at);
      published.write(world.def.id, { revision: current.revision, versionId: result.versionId, publishedAt: at.toISOString() });
      deps.audit.append({
        at: at.toISOString(),
        action: 'publish',
        world: world.def.id,
        accountId: account.accountId,
        username: account.username,
        revision: current.revision,
        versionId: result.versionId,
        ...countMap(current.map),
        files: result.files,
        removed: result.removed,
        released: releaseDir !== undefined,
      });
      return { revision: current.revision, versionId: result.versionId, publishedAt: at.toISOString(), counts: result.counts, files: result.files, bytes: result.bytes, removed: result.removed, released: releaseDir !== undefined, leftOut: result.leftOut };
    });

    res.json({ world: world.def.id, ...outcome });
  });
}
