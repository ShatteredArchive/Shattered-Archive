import net from 'node:net';

import { PUBLIC_URL, call, startFixture, type Fixture } from './testing/app-fixture.js';

let fx: Fixture | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
});

describe('GET /health', () => {
  it('says ok when the roles file is readable, with hardening headers and no framework signature', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: 'ok', roles: 'ok' });
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('says degraded, still 200, when the roles file is locked', async () => {
    fx = await startFixture({ roles: { isLocked: () => true, tierFor: () => 'user' } });
    const res = await call(fx, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: 'degraded', roles: 'locked' });
  });

  it('sends no CORS headers even to a request that names a foreign origin', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/health', { headers: { Origin: 'https://elsewhere.example.test' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('does not answer a CORS preflight', async () => {
    fx = await startFixture();
    const res = await call(fx, 'OPTIONS', '/api/whoami', {
      headers: { Origin: 'https://elsewhere.example.test', 'Access-Control-Request-Method': 'PUT' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(res.headers.get('access-control-allow-methods')).toBeNull();
  });
});

describe('GET /api/whoami', () => {
  const NONE = { arrange: false, edit: false, flag: false, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false, delete: false };

  it('is open to anonymous callers: signed out, nothing allowed, and sign-in is available', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/whoami');
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ signedIn: false, username: null, tier: null, can: NONE, signInAvailable: true, hubUnavailable: false, freePlacement: false });
  });

  it('treats a garbage cookie like no cookie', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/whoami', { token: 'not-a-real-token' });
    expect(res.json).toMatchObject({ signedIn: false, can: NONE });
  });

  it('shows a signed-in account with no role as user: signed in, nothing allowed (E18)', async () => {
    fx = await startFixture();
    fx.accounts.signIn('t-user', { accountId: 'acct-1', username: 'someone' });
    const res = await call(fx, 'GET', '/api/whoami', { token: 't-user' });
    expect(res.json).toEqual({ signedIn: true, username: 'someone', tier: 'user', can: NONE, canManageRoles: false, signInAvailable: true, rolesLocked: false, freePlacement: false });
  });

  it('shows what a trusted and a builder account may do, from the roles file', async () => {
    fx = await startFixture();
    fx.roles.setTier('acct-t', 'trusty', 'trusted', 'test');
    fx.roles.setTier('acct-b', 'builda', 'builder', 'test');
    fx.accounts.signIn('t-trusted', { accountId: 'acct-t', username: 'trusty' });
    fx.accounts.signIn('t-builder', { accountId: 'acct-b', username: 'builda' });
    const trusted = await call(fx, 'GET', '/api/whoami', { token: 't-trusted' });
    expect(trusted.json).toMatchObject({
      signedIn: true,
      tier: 'trusted',
      can: { arrange: true, edit: true, flag: true, reviewFlags: false, accept: false, create: false, load: false, replace: false, publish: false, delete: false },
    });
    const builder = await call(fx, 'GET', '/api/whoami', { token: 't-builder' });
    expect(builder.json).toMatchObject({
      signedIn: true,
      tier: 'builder',
      can: { arrange: true, edit: true, flag: true, reviewFlags: true, accept: true, create: true, load: true, replace: false, publish: true, delete: true },
    });
  });

  it('does not put the account id in the answer', async () => {
    fx = await startFixture();
    fx.roles.setTier('acct-secret-id', 'trusty', 'trusted', 'test');
    fx.accounts.signIn('t', { accountId: 'acct-secret-id', username: 'trusty' });
    const res = await call(fx, 'GET', '/api/whoami', { token: 't' });
    expect(JSON.stringify(res.json)).not.toContain('acct-secret-id');
  });

  it('takes a bearer token as well as the cookie', async () => {
    fx = await startFixture();
    fx.roles.setTier('acct-t', 'trusty', 'trusted', 'test');
    fx.accounts.signIn('t-bearer', { accountId: 'acct-t', username: 'trusty' });
    const res = await call(fx, 'GET', '/api/whoami', { headers: { Authorization: 'Bearer t-bearer' } });
    expect(res.json).toMatchObject({ signedIn: true, tier: 'trusted' });
  });

  it('says whether the host allows free placement, to a signed-out and a signed-in caller (E11)', async () => {
    fx = await startFixture();
    expect((await call(fx, 'GET', '/api/whoami')).json.freePlacement).toBe(false);
    await fx.stop();
    fx = await startFixture({ env: { FREE_PLACEMENT: 'true' } });
    fx.accounts.signIn('t', { accountId: 'acct-1', username: 'someone' });
    expect((await call(fx, 'GET', '/api/whoami')).json.freePlacement).toBe(true);
    expect((await call(fx, 'GET', '/api/whoami', { token: 't' })).json.freePlacement).toBe(true);
  });

  it('allows nothing while the roles file is unreadable, and says so', async () => {
    fx = await startFixture({ roles: { isLocked: () => true, tierFor: () => 'builder' } });
    fx.accounts.signIn('t', { accountId: 'acct-b', username: 'builda' });
    const res = await call(fx, 'GET', '/api/whoami', { token: 't' });
    expect(res.json).toMatchObject({ signedIn: true, rolesLocked: true, can: NONE });
  });

  it('says the hub could not be asked when a token cannot be checked', async () => {
    fx = await startFixture();
    fx.accounts.hubDown('t-down');
    const res = await call(fx, 'GET', '/api/whoami', { token: 't-down' });
    expect(res.json).toMatchObject({ signedIn: false, hubUnavailable: true, can: NONE });
  });

  it('says sign-in is not available on a deployment with no hub settings (E35)', async () => {
    fx = await startFixture({ noHub: true });
    const res = await call(fx, 'GET', '/api/whoami');
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ signedIn: false, signInAvailable: false });
  });
});

describe('the same-origin guard on writes (GATE-03, E7)', () => {
  it('refuses a write without the custom header, and leaves the cookie in place', async () => {
    fx = await startFixture();
    const res = await call(fx, 'POST', '/api/sso/logout', { noRequestedWith: true });
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ error: 'cross-site' });
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it.each([['https://elsewhere.example.test'], ['null'], ['http://editor.example.test']])('refuses a write that names the origin %s', async (origin) => {
    fx = await startFixture();
    const res = await call(fx, 'POST', '/api/sso/logout', { headers: { Origin: origin } });
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ error: 'cross-site' });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('allows a write from the editor page itself, and a script that sends the header and no Origin', async () => {
    fx = await startFixture();
    expect((await call(fx, 'POST', '/api/sso/logout', { headers: { Origin: PUBLIC_URL } })).status).toBe(204);
    expect((await call(fx, 'POST', '/api/sso/logout')).status).toBe(204);
  });

  it('works out its own origin from the Host header when PUBLIC_URL is not set', async () => {
    fx = await startFixture({ env: { PUBLIC_URL: '' } });
    expect((await call(fx, 'POST', '/api/sso/logout', { headers: { Origin: fx.url } })).status).toBe(204);
    expect((await call(fx, 'POST', '/api/sso/logout', { headers: { Origin: 'http://elsewhere.example.test' } })).status).toBe(403);
  });

  it('refuses a write that names an origin when an HTTP/1.0 request has no Host header at all', async () => {
    fx = await startFixture({ env: { PUBLIC_URL: '' } });
    const port = Number(new URL(fx.url).port);
    const answer = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(port, '127.0.0.1', () => {
        socket.write('POST /api/sso/logout HTTP/1.0\r\nX-Requested-With: shattered-maps\r\nOrigin: http://elsewhere.example.test\r\n\r\n');
      });
      let data = '';
      socket.on('data', (d) => (data += d.toString()));
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });
    expect(answer.split('\r\n')[0]).toBe('HTTP/1.1 403 Forbidden');
  });

  it('does not guard reads', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/whoami', { headers: { Origin: 'https://elsewhere.example.test' } });
    expect(res.status).toBe(200);
  });
});

describe('errors', () => {
  it('answers an unknown route with a JSON 404', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/nope');
    expect(res.status).toBe(404);
    expect(res.json).toEqual({ error: 'not-found', message: 'No such route.' });
  });

  it('answers an unexpected failure with a plain 500 that leaks nothing', async () => {
    fx = await startFixture({
      roles: {
        isLocked: () => {
          throw new Error('secret detail at /srv/maps');
        },
        tierFor: () => 'user',
      },
    });
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(fx, 'GET', '/health');
    expect(res.status).toBe(500);
    expect(res.json).toEqual({ error: 'internal', message: 'Something went wrong on the server.' });
    expect(JSON.stringify(res.json)).not.toContain('/srv/maps');
    errors.mockRestore();
  });

  it('answers a failure that is not an Error object the same plain way', async () => {
    fx = await startFixture({
      roles: {
        isLocked: () => {
          throw 'a string, not an Error';
        },
        tierFor: () => 'user',
      },
    });
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(fx, 'GET', '/health');
    expect(res.status).toBe(500);
    expect(errors).toHaveBeenCalledWith('[maps-server] unhandled error', 'unknown');
    errors.mockRestore();
  });
});
