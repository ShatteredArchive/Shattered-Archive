import express, { type Express, type NextFunction, type Request, type Response } from 'express';

import type { AuditLog } from './audit-log.js';
import type { MapsServerConfig } from './config.js';
import { tokenFromRequest } from './cookies.js';
import { ApiError, errorBody } from './errors.js';
import { registerFlagRoutes } from './flag-routes.js';
import { registerMapRoutes } from './map-routes.js';
import { capabilities } from './permissions.js';
import { assignableTiers, registerRoleRoutes, withHubBootstrap, type RoleRouteDeps } from './role-routes.js';
import type { RoleStore } from './role-store.js';
import { requireSameOrigin } from './same-origin.js';
import type { AccountResolver } from './session-account.js';
import type { WorldSources } from './sources/index.js';
import { registerSsoRoutes, signInMissing, type SsoSeams } from './sso.js';
import { registerSubmissionRoutes } from './submission-routes.js';
import type { WorldRegistry } from './world-registry.js';
import { registerWorldRoutes } from './world-routes.js';

export interface AppDeps {
  config: MapsServerConfig;
  roles: RoleStore;
  accounts: AccountResolver;
  registry: WorldRegistry;
  /** What each world loads from. A world with no entry has no source configured. */
  sources: WorldSources;
  audit: AuditLog;
  now?: () => Date;
  /** Test seams for the code exchange and the key read; production uses the defaults. */
  sso?: SsoSeams;
  /** Test seams for the hub's username lookup (role grants); production uses the real one. */
  roleLookup?: Pick<RoleRouteDeps, 'resolveUsername' | 'readKey'>;
}

/**
 * The Express app, without a listener (tests start it on an ephemeral port). Deliberately not `createExpressService`: that helper
 * parses every JSON body at 1 MiB before any route runs and answers CORS for a localhost origin, and this service needs a map-sized body
 * on one route and no CORS at all (a cookie-authenticated write must never be answerable cross-site).
 */
export function createApp(deps: AppDeps): Express {
  const app = express();
  const now = deps.now ?? (() => new Date());
  // every route sees the account through the bootstrap: the first hub owner or admin in an empty roles file becomes this service's owner
  const accounts = withHubBootstrap(deps.accounts, deps.roles, deps.audit, now);
  app.disable('x-powered-by');
  app.set('trust proxy', deps.config.trustProxy);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(requireSameOrigin(deps.config));

  // "degraded" (still 200) tells an operator the roles file is unreadable, which makes every write answer 503
  app.get('/health', (_req, res) => {
    const rolesLocked = deps.roles.isLocked();
    res.json({ status: rolesLocked ? 'degraded' : 'ok', roles: rolesLocked ? 'locked' : 'ok', uptimeSeconds: process.uptime() });
  });

  registerSsoRoutes(app, deps.config, deps.sso);

  // Anyone may ask. The editor reads what it may do from here and carries no copy of the permission table.
  app.get('/api/whoami', async (req, res) => {
    const result = await accounts.resolve(tokenFromRequest(req));
    const signInAvailable = signInMissing(deps.config) === null;
    const freePlacement = deps.config.freePlacement;
    if (result.kind !== 'account') {
      res.json({ signedIn: false, username: null, tier: null, can: capabilities(null), signInAvailable, hubUnavailable: result.kind === 'unavailable', freePlacement });
      return;
    }
    const rolesLocked = deps.roles.isLocked();
    const tier = deps.roles.tierFor(result.account.accountId);
    res.json({ signedIn: true, username: result.account.username, tier, can: capabilities(rolesLocked ? null : tier), canManageRoles: !rolesLocked && assignableTiers(result.account, deps.roles).length > 0, signInAvailable, rolesLocked, freePlacement });
  });

  registerWorldRoutes(app, { config: deps.config, registry: deps.registry, roles: deps.roles, accounts, audit: deps.audit, sources: deps.sources, now });
  registerMapRoutes(app, { config: deps.config, roles: deps.roles, accounts, registry: deps.registry, audit: deps.audit, now });
  registerFlagRoutes(app, { roles: deps.roles, accounts, registry: deps.registry, audit: deps.audit, now });

  registerSubmissionRoutes(app, { config: deps.config, roles: deps.roles, accounts, registry: deps.registry, audit: deps.audit, now });

  registerRoleRoutes(app, { config: deps.config, roles: deps.roles, accounts, audit: deps.audit, now, ...deps.roleLookup });

  app.use((_req, _res, next) => next(new ApiError(404, 'not-found', 'No such route.')));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) {
      // a refused body may still be arriving; close the connection rather than read it
      if (err.status === 413) res.setHeader('Connection', 'close');
      res.status(err.status).json(errorBody(err));
      return;
    }
    console.error('[maps-server] unhandled error', err instanceof Error ? err.message : 'unknown');
    res.status(500).json({ error: 'internal', message: 'Something went wrong on the server.' });
  });

  return app;
}
