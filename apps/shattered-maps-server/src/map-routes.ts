import type { Express } from 'express';

import { AuditLog } from './audit-log.js';
import { checkRemoval, entryKey } from './authors.js';
import { arrangedChanged, diffMaps, logExtension } from './change-classifier.js';
import { readJsonBody, refuseDeclaredOversize } from './body.js';
import type { MapsServerConfig } from './config.js';
import { conflict, forbidden, unavailable, unprocessable } from './errors.js';
import { can, requiredTier, type Action } from './permissions.js';
import type { RoleStore } from './role-store.js';
import { requireAccount, type AccountResolver } from './session-account.js';
import { readSaveBody } from './validators.js';
import { requireWorld, type WorldRegistry } from './world-registry.js';

/** The note on a flag a removal closed. */
export const REMOVED_NOTE = 'removed from the map';

export interface MapRouteDeps {
  config: MapsServerConfig;
  roles: RoleStore;
  accounts: AccountResolver;
  registry: WorldRegistry;
  audit: AuditLog;
  now: () => Date;
}

/**
 * One world's shared working copy (`/api/worlds/:world/map`; an id that is not a world is a 404 before anything else). Reading is open to everyone. A save is judged by the server alone (edge case GATE-01):
 *   anonymous 401, hub or roles unavailable 503, below trusted 403, a body over the cap 413, a base revision that is missing 400
 *   or old 409, a map or log or seed record that is not valid 422, then the tier the CHANGE needs 403, then for a removal: an entry
 *   another account added (or nobody is recorded for) 403, a removed room something still leads to 422.
 * What a change needs comes from `permissions.ts`: a new entity is `create`, a removed one is `delete`, accepting or rejecting a candidate
 * is `accept`, a changed entity is `edit`, a moved seed record is `arrange`.
 */
export function registerMapRoutes(app: Express, deps: MapRouteDeps): void {
  const { now } = deps;

  app.get('/api/worlds/:world/map', (req, res) => {
    const { revision, text } = requireWorld(deps.registry, req.params.world).store.body();
    const etag = `"${revision}"`;
    res.setHeader('ETag', etag);
    // revalidated on every use: the answer changes only when somebody saves, and a stale copy would hide their work
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.type('application/json').send(text);
  });

  // which entries the signed-in account added, so the editor offers removal only for those
  app.get('/api/worlds/:world/map/mine', async (req, res) => {
    const { store } = requireWorld(deps.registry, req.params.world);
    const account = await requireAccount(deps.accounts, req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ entries: Object.entries(store.read().authors).filter(([, author]) => author === account.accountId).map(([key]) => key) });
  });

  app.put('/api/worlds/:world/map', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    const store = world.store;
    refuseDeclaredOversize(req, deps.config.maxMapBytes);
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', 'The roles file on the server cannot be read, so nothing can be saved until the host fixes it.');
    const tier = deps.roles.tierFor(account.accountId);
    if (!can(tier, 'edit')) throw forbidden('needs-trusted', 'Saving needs a trusted account.', { needs: requiredTier('edit') });

    const body = readSaveBody(await readJsonBody(req, deps.config.maxMapBytes), deps.config.freePlacement);

    const outcome = await store.withLock(async () => {
      const current = store.read();
      if (body.baseRevision !== current.revision) {
        throw conflict('stale-revision', 'Somebody saved the map since you loaded it. Load the new version, then make your change again.', { revision: current.revision });
      }

      const change = diffMaps(current.map, body.map);
      const lines = logExtension(current.log.decisions, body.log.decisions);
      if (!lines.ok) throw unprocessable('log-not-extension', 'The review log must keep every line already saved and only add new ones.');

      const needed = new Set<Action>();
      if (change.added.length > 0) needed.add('create');
      if (change.removed.length > 0) needed.add('delete');
      if (change.modified.length > 0) needed.add('edit');
      if (arrangedChanged(current.arranged, body.arranged)) needed.add('arrange');
      for (const line of lines.appended) needed.add(line.status === 'edited' ? 'edit' : 'accept');
      for (const action of needed) {
        if (!can(tier, action)) {
          throw forbidden(`needs-${requiredTier(action)}`, `That change needs a ${requiredTier(action)} account.`, { needs: requiredTier(action), action });
        }
      }

      if (change.removed.length > 0) checkRemoval(change.removed, body.map, current.authors, account.accountId);

      const counts = { added: change.added.length, modified: change.modified.length, removed: change.removed.length };
      if (needed.size === 0) return { copy: current, saved: false, counts };

      const authors = { ...current.authors, ...Object.fromEntries(change.added.map((ref) => [entryKey(ref), account.accountId])) };
      const copy = store.commit({ map: body.map, log: body.log, arranged: body.arranged, authors }, account.accountId, now());
      // open flags on what was removed have nothing left to point at (flags are locked inside the map lock, never the other way round)
      const gone = new Set(change.removed.map(entryKey));
      if (gone.size > 0) {
        await world.flags.withLock(() =>
          world.flags.closeWhere((f) => gone.has(`${f.target.kind}:${f.target.id}`), { accountId: account.accountId, username: account.username }, now().toISOString(), REMOVED_NOTE),
        );
      }
      deps.audit.append({ at: copy.savedAt as string, action: 'save', world: world.def.id, accountId: account.accountId, username: account.username, revision: copy.revision, ...counts, logLines: lines.appended.length });
      return { copy, saved: true, counts };
    });

    res.json({ revision: outcome.copy.revision, saved: outcome.saved, change: outcome.counts });
  });
}
