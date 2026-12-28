import fs from 'node:fs';
import path from 'node:path';

import { AUDIT_FILE } from './audit-log.js';
import { assignableTiers, canGrant, isHubAdmin } from './role-routes.js';
import { call, signInAs, signInHubAs, startFixture, type Fixture } from './testing/app-fixture.js';

/** The hub knows these usernames; anything else is "no such account". `hubDown` makes the lookup throw. */
function lookupSeams(state: { hubDown?: boolean } = {}) {
  const known = new Map([
    ['new-person', 'acct-new'],
    ['builder-person', 'acct-builder'],
    ['manager-person', 'acct-manager'],
    ['owner-person', 'acct-owner'],
    ['trusted-person', 'acct-trusted'],
  ]);
  return {
    readKey: () => 'test-key',
    resolveUsername: async (_url: string, _service: string, _key: string, username: string) => {
      if (state.hubDown) throw new Error('down');
      const id = known.get(username);
      return id ? { found: true as const, id, username } : { found: false as const };
    },
  };
}

const audit = (fx: Fixture): Record<string, unknown>[] => {
  const file = path.join(fx.dir, AUDIT_FILE);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};

describe('the hub bootstrap (web client Decision 4)', () => {
  let fx: Fixture;
  beforeEach(async () => {
    fx = await startFixture({ roleLookup: lookupSeams() });
  });
  afterEach(() => fx.stop());

  it('makes the first hub owner this service\'s owner when no role exists, and audits it', async () => {
    const token = signInHubAs(fx, 'owner');
    const me = await call(fx, 'GET', '/api/whoami', { token });
    expect(me.json).toMatchObject({ signedIn: true, tier: 'owner', canManageRoles: true });
    expect(me.json.can).toMatchObject({ arrange: true, replace: true });
    expect(fx.roles.list()).toEqual([expect.objectContaining({ accountId: 'acct-hub-owner', tier: 'owner', grantedBy: 'hub-bootstrap' })]);
    expect(audit(fx)).toEqual([expect.objectContaining({ action: 'bootstrap', accountId: 'acct-hub-owner', tier: 'owner' })]);
  });

  it('does the same for a hub admin', async () => {
    const token = signInHubAs(fx, 'admin');
    expect((await call(fx, 'GET', '/api/whoami', { token })).json.tier).toBe('owner');
  });

  it('does nothing for a plain hub account', async () => {
    const token = signInHubAs(fx, 'user');
    const me = await call(fx, 'GET', '/api/whoami', { token });
    expect(me.json).toMatchObject({ tier: 'user', canManageRoles: false });
    expect(fx.roles.list()).toEqual([]);
  });

  it('does nothing once any role exists (a second hub admin stays a hub admin with no role)', async () => {
    signInAs(fx, 'trusted');
    const token = signInHubAs(fx, 'owner');
    const me = await call(fx, 'GET', '/api/whoami', { token });
    expect(me.json.tier).toBe('user');
    expect(fx.roles.list()).toHaveLength(1);
    expect(audit(fx)).toEqual([]);
  });

  it('never writes over a roles file it cannot read', async () => {
    fs.writeFileSync(path.join(fx.dir, 'roles.json'), '{not json');
    const token = signInHubAs(fx, 'owner');
    const me = await call(fx, 'GET', '/api/whoami', { token });
    expect(me.json).toMatchObject({ rolesLocked: true, canManageRoles: false });
    expect(fs.readFileSync(path.join(fx.dir, 'roles.json'), 'utf8')).toBe('{not json');
  });

  it('bootstraps through any route, not only whoami (a first save by a hub owner is judged as owner)', async () => {
    const token = signInHubAs(fx, 'owner');
    expect((await call(fx, 'GET', '/api/roles/me', { token })).json.tier).toBe('owner');
  });
});

describe('GET /api/roles/me and GET /api/roles', () => {
  let fx: Fixture;
  beforeEach(async () => {
    fx = await startFixture({ roleLookup: lookupSeams() });
  });
  afterEach(() => fx.stop());

  it('answers 401 to an anonymous caller on both', async () => {
    expect((await call(fx, 'GET', '/api/roles/me')).status).toBe(401);
    expect((await call(fx, 'GET', '/api/roles')).status).toBe(401);
  });

  it('tells a signed-in account its tier, hub role and what it could hand out', async () => {
    const token = signInAs(fx, 'manager');
    const me = await call(fx, 'GET', '/api/roles/me', { token });
    expect(me.json).toEqual({ username: 'manager-person', tier: 'manager', globalRole: 'user', assignableTiers: ['builder', 'trusted', 'user'], rolesLocked: false });
  });

  it('lists every row for a manager and refuses a user', async () => {
    const manager = signInAs(fx, 'manager');
    const plain = signInAs(fx, 'user');
    const list = await call(fx, 'GET', '/api/roles', { token: manager });
    expect(list.status).toBe(200);
    expect(list.json.grants).toEqual([expect.objectContaining({ accountId: 'acct-manager', tier: 'manager' })]);
    expect(list.json.assignableTiers).toEqual(['builder', 'trusted', 'user']);
    const refused = await call(fx, 'GET', '/api/roles', { token: plain });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe('needs-standing');
  });

  it('lets a hub owner see the list even with no role of their own', async () => {
    signInAs(fx, 'trusted');
    const hub = signInHubAs(fx, 'owner');
    const list = await call(fx, 'GET', '/api/roles', { token: hub });
    expect(list.status).toBe(200);
    expect(list.json.assignableTiers).toEqual(['admin', 'manager', 'builder', 'trusted', 'user']);
  });
});

describe('POST /api/roles', () => {
  let fx: Fixture;
  let hubState: { hubDown?: boolean };
  beforeEach(async () => {
    hubState = {};
    fx = await startFixture({ roleLookup: lookupSeams(hubState) });
  });
  afterEach(() => fx.stop());

  const grant = (token: string | undefined, body: unknown) => call(fx, 'POST', '/api/roles', { token, body });

  it('refuses an anonymous caller (401) and a cross-site call (no custom header)', async () => {
    expect((await grant(undefined, { username: 'new-person', tier: 'trusted' })).status).toBe(401);
    const token = signInAs(fx, 'manager');
    expect((await call(fx, 'POST', '/api/roles', { token, body: { username: 'new-person', tier: 'trusted' }, noRequestedWith: true })).status).toBe(403);
  });

  it('lets a manager give builder, resolves the username to the hub account id, records who granted, and audits it', async () => {
    const token = signInAs(fx, 'manager');
    const answer = await grant(token, { username: ' new-person ', tier: 'builder' });
    expect(answer.status).toBe(200);
    expect(answer.json.grant).toMatchObject({ accountId: 'acct-new', username: 'new-person', tier: 'builder', grantedBy: 'manager-person' });
    expect(fx.roles.tierFor('acct-new')).toBe('builder');
    expect(audit(fx)).toEqual([expect.objectContaining({ action: 'grant', target: 'acct-new', targetUsername: 'new-person', from: 'user', tier: 'builder', accountId: 'acct-manager' })]);
  });

  it('refuses a tier at or above the granter\'s own (peer and above) with 403 cannot-grant', async () => {
    const token = signInAs(fx, 'manager');
    for (const tier of ['manager', 'admin']) {
      const refused = await grant(token, { username: 'new-person', tier });
      expect(refused.status).toBe(403);
      expect(refused.json.error).toBe('cannot-grant');
    }
    expect(fx.roles.tierFor('acct-new')).toBe('user');
  });

  it('refuses to change an account already at or above the granter\'s tier (403 cannot-manage)', async () => {
    const token = signInAs(fx, 'manager');
    fx.roles.setTier('acct-manager', 'manager-person', 'manager', 'test');
    fx.roles.setTier('acct-builder', 'builder-person', 'builder', 'test');
    const refused = await grant(token, { username: 'manager-person', tier: 'trusted' });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe('cannot-manage');
    expect((await grant(token, { username: 'builder-person', tier: 'trusted' })).status).toBe(200);
    expect(fx.roles.tierFor('acct-builder')).toBe('trusted');
  });

  it('turns a tier of user into a removed row', async () => {
    const token = signInAs(fx, 'manager');
    fx.roles.setTier('acct-trusted', 'trusted-person', 'trusted', 'test');
    const answer = await grant(token, { username: 'trusted-person', tier: 'user' });
    expect(answer.status).toBe(200);
    expect(answer.json).toEqual({ grant: null, tier: 'user' });
    expect(fx.roles.tierFor('acct-trusted')).toBe('user');
    expect(audit(fx)).toEqual([expect.objectContaining({ action: 'grant', from: 'trusted', tier: 'user' })]);
  });

  it('lets a hub owner or admin name an admin without holding a role, but never an owner', async () => {
    signInAs(fx, 'trusted');
    const hub = signInHubAs(fx, 'owner');
    const ok = await grant(hub, { username: 'new-person', tier: 'admin' });
    expect(ok.status).toBe(200);
    expect(fx.roles.tierFor('acct-new')).toBe('admin');
    const owner = await grant(hub, { username: 'new-person', tier: 'owner' });
    expect(owner.status).toBe(400);
    expect(owner.json.error).toBe('owner-is-host-only');
  });

  it('never changes an existing owner over HTTP, even for a hub owner', async () => {
    fx.roles.setTier('acct-owner', 'owner-person', 'owner', 'test');
    const hub = signInHubAs(fx, 'owner');
    const refused = await grant(hub, { username: 'owner-person', tier: 'user' });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe('owner-is-host-only');
    expect(fx.roles.tierFor('acct-owner')).toBe('owner');
  });

  it('answers 400 for an unknown tier, a missing username and a body that is not an object', async () => {
    const token = signInAs(fx, 'manager');
    expect((await grant(token, { username: 'new-person', tier: 'emperor' })).json.error).toBe('bad-tier');
    expect((await grant(token, { username: '  ', tier: 'trusted' })).json.error).toBe('username-required');
    expect((await grant(token, { tier: 'trusted' })).json.error).toBe('username-required');
    expect((await grant(token, null)).status).toBe(400);
  });

  it('answers 404 for a username the hub does not know, and 502 when the hub does not answer', async () => {
    const token = signInAs(fx, 'manager');
    const missing = await grant(token, { username: 'nobody', tier: 'trusted' });
    expect(missing.status).toBe(404);
    expect(missing.json.error).toBe('no-such-account');
    hubState.hubDown = true;
    const down = await grant(token, { username: 'new-person', tier: 'trusted' });
    expect(down.status).toBe(502);
    expect(down.json.error).toBe('hub-unavailable');
    expect(fx.roles.tierFor('acct-new')).toBe('user');
  });

  it('answers 503 while the roles file cannot be read, and leaves it alone', async () => {
    const token = signInAs(fx, 'manager');
    const rolesFile = path.join(fx.dir, 'roles.json');
    fs.writeFileSync(rolesFile, '{not json');
    // the store notices a change by the file's time: make sure it differs from the write before (two writes can share one millisecond)
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(rolesFile, later, later);
    const refused = await grant(token, { username: 'new-person', tier: 'trusted' });
    expect(refused.status).toBe(503);
    expect(refused.json.error).toBe('roles-locked');
    expect(fs.readFileSync(path.join(fx.dir, 'roles.json'), 'utf8')).toBe('{not json');
  });
});

describe('POST /api/roles when username lookup is off or uses the real hub client', () => {
  it('answers 501 when this deployment has no hub settings', async () => {
    const fx = await startFixture({ noHub: true });
    try {
      fx.roles.setTier('acct-manager', 'manager-person', 'manager', 'test');
      fx.accounts.signIn('t', { accountId: 'acct-manager', username: 'manager-person' });
      const answer = await call(fx, 'POST', '/api/roles', { token: 't', body: { username: 'x', tier: 'trusted' } });
      expect(answer.status).toBe(501);
      expect(answer.json.error).toBe('lookup-off');
    } finally {
      await fx.stop();
    }
  });

  it('reads the service key and calls the hub client when no seam is given (an unreachable hub is a 502)', async () => {
    const fx = await startFixture({ env: { AUTH_SERVER_URL: 'http://127.0.0.1:1', SERVICE_PRIVATE_KEY_PATH: path.join(__dirname, 'no-such-key.pem') } });
    try {
      fx.roles.setTier('acct-manager', 'manager-person', 'manager', 'test');
      fx.accounts.signIn('t', { accountId: 'acct-manager', username: 'manager-person' });
      const answer = await call(fx, 'POST', '/api/roles', { token: 't', body: { username: 'x', tier: 'trusted' } });
      expect(answer.status).toBe(502);
    } finally {
      await fx.stop();
    }
  });
});

describe('canGrant, assignableTiers, isHubAdmin', () => {
  const roles = { tierFor: (id: string) => (id === 'm' ? ('manager' as const) : id === 'o' ? ('owner' as const) : ('user' as const)) };
  it('judges a local tier strictly below, and a hub owner or admin up to admin', () => {
    expect(canGrant({ accountId: 'm', username: 'm' }, roles, 'builder')).toBe(true);
    expect(canGrant({ accountId: 'm', username: 'm' }, roles, 'manager')).toBe(false);
    expect(canGrant({ accountId: 'o', username: 'o' }, roles, 'owner')).toBe(false);
    expect(canGrant({ accountId: 'x', username: 'x', globalRole: 'admin' }, roles, 'admin')).toBe(true);
    expect(canGrant({ accountId: 'x', username: 'x', globalRole: 'user' }, roles, 'trusted')).toBe(false);
    expect(assignableTiers({ accountId: 'x', username: 'x' }, roles)).toEqual([]);
    expect(isHubAdmin({ globalRole: 'owner' })).toBe(true);
    expect(isHubAdmin({})).toBe(false);
  });
});
