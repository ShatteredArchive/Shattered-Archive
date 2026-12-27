import fs from 'node:fs';

import type { Express } from 'express';
import { SERVICE_TIERS, canManage, resolveUsername, type ServiceTier } from '@shatteredarchive/services-server';

import type { AuditLog } from './audit-log.js';
import { readJsonBody } from './body.js';
import { SERVICE_NAME, type MapsServerConfig } from './config.js';
import { ApiError, badRequest, forbidden, notFound, unavailable } from './errors.js';
import { isServiceTier, type RoleStore } from './role-store.js';
import { requireAccount, type Account, type AccountResolver } from './session-account.js';

/**
 * Who may hand out roles, matched to the web game client's `ServiceRolesController` and the Builder's `routes/roles.ts` (Decision 4):
 *   - the service keeps its own `roles.json`; the hub only supplies `globalRole`;
 *   - the first hub owner or admin to sign in while `roles.json` has no row becomes this service's owner (the bootstrap);
 *   - after that a grant goes through `POST /api/roles`, strictly below the granter's own tier on BOTH the account's current tier and
 *     the tier asked for; a hub owner or admin may grant anything up to admin (that is how a service's first admins get named);
 *   - `owner` is never granted over HTTP, and an owner row is never changed over HTTP: both stay a host edit (`grant-role`).
 */

const MAX_BODY_BYTES = 16 * 1024;

export function isHubAdmin(account: Pick<Account, 'globalRole'>): boolean {
  return account.globalRole === 'owner' || account.globalRole === 'admin';
}

/** Whether `account` may give `target` to someone. `owner` is refused for everybody. */
export function canGrant(account: Account, roles: Pick<RoleStore, 'tierFor'>, target: ServiceTier): boolean {
  if (target === 'owner') return false;
  if (isHubAdmin(account)) return true;
  return canManage(SERVICE_TIERS, roles.tierFor(account.accountId), target);
}

/** The tiers `account` could hand out, highest first. Empty for someone who manages nobody. */
export function assignableTiers(account: Account, roles: Pick<RoleStore, 'tierFor'>): ServiceTier[] {
  return SERVICE_TIERS.filter((tier) => canGrant(account, roles, tier));
}

/**
 * The bootstrap, as a wrapper around the hub lookup so every route sees it (the web client does the same in its auth middleware): a
 * hub owner or admin who signs in while nobody holds a role here is made this service's owner, and the grant is audited. Everybody
 * else passes through unchanged. A locked roles file is never written over.
 */
export function withHubBootstrap(inner: AccountResolver, roles: Pick<RoleStore, 'isEmpty' | 'setTier'>, audit: AuditLog, now: () => Date): AccountResolver {
  return {
    async resolve(token) {
      const result = await inner.resolve(token);
      if (result.kind === 'account' && isHubAdmin(result.account) && roles.isEmpty()) {
        const at = now();
        roles.setTier(result.account.accountId, result.account.username, 'owner', 'hub-bootstrap', at);
        audit.append({ at: at.toISOString(), action: 'bootstrap', accountId: result.account.accountId, username: result.account.username, tier: 'owner' });
      }
      return result;
    },
  };
}

export interface RoleRouteDeps {
  config: Pick<MapsServerConfig, 'authServerUrl' | 'servicePrivateKeyPath'>;
  roles: RoleStore;
  accounts: AccountResolver;
  audit: AuditLog;
  now: () => Date;
  /** Test seams: the hub's username lookup and the key read. Production uses the real ones. */
  resolveUsername?: typeof resolveUsername;
  readKey?: (path: string) => string;
}

export function registerRoleRoutes(app: Express, deps: RoleRouteDeps): void {
  const lookup = deps.resolveUsername ?? resolveUsername;
  const readKey = deps.readKey ?? ((p: string) => fs.readFileSync(p, 'utf8'));

  /** The caller's own standing, so the editor can show a roles panel only to someone who can use it. */
  app.get('/api/roles/me', async (req, res) => {
    const account = await requireAccount(deps.accounts, req);
    res.json({
      username: account.username,
      tier: deps.roles.tierFor(account.accountId),
      globalRole: account.globalRole ?? 'user',
      assignableTiers: assignableTiers(account, deps.roles),
      rolesLocked: deps.roles.isLocked(),
    });
  });

  /** Everyone's role rows. Needs standing to manage at least the `user` tier; the rows hold account names, so they are not public. */
  app.get('/api/roles', async (req, res) => {
    const account = await requireAccount(deps.accounts, req);
    if (!canGrant(account, deps.roles, 'user')) throw forbidden('needs-standing', 'Managing roles needs a hub owner or admin account, or a role here above the ones you manage.');
    res.json({ grants: deps.roles.list(), assignableTiers: assignableTiers(account, deps.roles) });
  });

  /**
   * Set an account's tier by USERNAME (the hub resolves it to the account id, so nobody pastes ids). `user` removes the row.
   * 400 bad body or tier, 403 not allowed, 404 no such account, 501 lookup not set up, 502 the hub did not answer, 503 roles locked.
   */
  app.post('/api/roles', async (req, res) => {
    const account = await requireAccount(deps.accounts, req);
    if (deps.roles.isLocked()) throw unavailable('roles-locked', 'The roles file on the server cannot be read, so nothing can be changed until the host fixes it.');
    const body = (await readJsonBody(req, MAX_BODY_BYTES)) as { tier?: unknown; username?: unknown } | null;
    const tier = body?.tier;
    if (!isServiceTier(tier)) throw badRequest('bad-tier', `tier must be one of: ${SERVICE_TIERS.join(', ')}`);
    if (tier === 'owner') throw badRequest('owner-is-host-only', "'owner' cannot be granted over HTTP; use grant-role on the host.");
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    if (!username) throw badRequest('username-required', 'A username is required.');
    if (!canGrant(account, deps.roles, tier)) throw forbidden('cannot-grant', 'You cannot give a tier at or above your own.', { tier });
    if (!deps.config.authServerUrl || !deps.config.servicePrivateKeyPath) throw new ApiError(501, 'lookup-off', 'Looking up a username is not set up on this server.');

    let found: Awaited<ReturnType<typeof resolveUsername>>;
    try {
      found = await lookup(deps.config.authServerUrl, SERVICE_NAME, readKey(deps.config.servicePrivateKeyPath), username);
    } catch {
      throw new ApiError(502, 'hub-unavailable', 'The sign-in service did not answer. Try again in a moment.');
    }
    if (!found.found) throw notFound('no-such-account', 'No account has that username.');

    const current = deps.roles.tierFor(found.id);
    if (current === 'owner') throw forbidden('owner-is-host-only', 'An owner role changes only on the host (grant-role).');
    if (!isHubAdmin(account) && !canManage(SERVICE_TIERS, deps.roles.tierFor(account.accountId), current)) {
      throw forbidden('cannot-manage', 'That account is at or above your own tier.', { current });
    }

    const at = deps.now();
    const grant = tier === 'user' ? null : deps.roles.setTier(found.id, found.username, tier, account.username, at);
    if (tier === 'user') deps.roles.remove(found.id);
    deps.audit.append({ at: at.toISOString(), action: 'grant', accountId: account.accountId, username: account.username, target: found.id, targetUsername: found.username, from: current, tier });
    res.json({ grant, tier });
  });
}
