import type { Express } from 'express';

import { AuditLog } from './audit-log.js';
import { arrangedChanged, diffMaps, logExtension } from './change-classifier.js';
import { readJsonBody, refuseDeclaredOversize } from './body.js';
import type { MapsServerConfig } from './config.js';
import { conflict, forbidden, unavailable, unprocessable } from './errors.js';
import { can, requiredTier, type Action } from './permissions.js';
import type { RoleStore } from './role-store.js';
import { requireAccount, type AccountResolver } from './session-account.js';
import { readSaveBody } from './validators.js';
import { requireWorld, type WorldRegistry } from './world-registry.js';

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
 *   or old 409, a map or log or seed record that is not valid 422, anything removed 422, then the tier the CHANGE needs 403.
 * What a change needs comes from `permissions.ts`: a new entity is `create`, accepting or rejecting a candidate is `accept`, a changed
 * entity is `edit`, a moved seed record is `arrange`.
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

  app.put('/api/worlds/:world/map', async (req, res) => {
    const world = requireWorld(deps.registry, req.params.world);
    const store = world.store;
    refuseDeclaredOversize(req, deps.config.maxMapBytes);
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', 'The roles file on the server cannot be read, so nothing can be saved until the host fixes it.');
    const tier = deps.roles.tierFor(account.accountId);
    if (!can(tier, 'edit')) throw forbidden('needs-trusted', 'Saving needs a trusted account.', { needs: requiredTier('edit') });

    const body = readSaveBody(await readJsonBody(req, deps.config.maxMapBytes), deps.config.freePlacement);

    const outcome = await store.withLock(() => {
      const current = store.read();
      if (body.baseRevision !== current.revision) {
        throw conflict('stale-revision', 'Somebody saved the map since you loaded it. Load the new version, then make your change again.', { revision: current.revision });
      }

      const change = diffMaps(current.map, body.map);
      if (change.removed.length > 0) {
        throw unprocessable('removal-not-allowed', 'Nothing can be removed from the map.', { removed: change.removed.slice(0, 20) });
      }
      const lines = logExtension(current.log.decisions, body.log.decisions);
      if (!lines.ok) throw unprocessable('log-not-extension', 'The review log must keep every line already saved and only add new ones.');

      const needed = new Set<Action>();
      if (change.added.length > 0) needed.add('create');
      if (change.modified.length > 0) needed.add('edit');
      if (arrangedChanged(current.arranged, body.arranged)) needed.add('arrange');
      for (const line of lines.appended) needed.add(line.status === 'edited' ? 'edit' : 'accept');
      for (const action of needed) {
        if (!can(tier, action)) {
          throw forbidden(`needs-${requiredTier(action)}`, `That change needs a ${requiredTier(action)} account.`, { needs: requiredTier(action), action });
        }
      }

      const counts = { added: change.added.length, modified: change.modified.length, removed: 0 };
      if (needed.size === 0) return { copy: current, saved: false, counts };

      const copy = store.commit({ map: body.map, log: body.log, arranged: body.arranged }, account.accountId, now());
      deps.audit.append({ at: copy.savedAt as string, action: 'save', world: world.def.id, accountId: account.accountId, username: account.username, revision: copy.revision, ...counts, logLines: lines.appended.length });
      return { copy, saved: true, counts };
    });

    res.json({ revision: outcome.copy.revision, saved: outcome.saved, change: outcome.counts });
  });
}
