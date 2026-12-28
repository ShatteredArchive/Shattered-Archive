import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { ExchangeResult } from '@shatteredarchive/services-server';

import { loadConfig } from './config.js';
import { signInMissing } from './sso.js';
import { call, startFixture, type Fixture } from './testing/app-fixture.js';

let fx: Fixture | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
});

const exchanged = (over: Partial<ExchangeResult> = {}): ExchangeResult => ({
  token: 'minted-token',
  accountId: 'acct-1',
  username: 'someone',
  service: 'shattered-maps-server',
  expiresAt: '2026-12-25T01:00:00.000Z',
  tokenType: 'sso',
  globalRole: 'user',
  ...over,
});

describe('GET /api/sso/start', () => {
  it('sends the browser to the hub consent screen with this service and the redirect URI for this host', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/sso/start');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      `https://hub.example.test/sso/authorize?service=shattered-maps-server&redirect_uri=${encodeURIComponent('https://editor.example.test/api/sso/callback')}`,
    );
  });

  it('answers 503 naming what is missing when sign-in is not set up (E35), and the server still serves reads', async () => {
    fx = await startFixture({ noHub: true });
    const res = await call(fx, 'GET', '/api/sso/start');
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'sign-in-off' });
    expect(res.json.message).toContain('AUTH_SERVER_PUBLIC_URL');
    expect(res.json.message).toContain('SERVICE_PRIVATE_KEY_PATH');
    expect((await call(fx, 'GET', '/health')).status).toBe(200);
  });
});

describe('GET /api/sso/callback', () => {
  it('redeems the code with this service key and the same redirect URI, then sets the cookie and goes to the editor', async () => {
    const exchange = jest.fn(async () => exchanged());
    fx = await startFixture({ sso: { exchange, readKey: (p) => `KEY-AT-${p}`, now: () => Date.parse('2026-12-25T00:00:00Z') } });
    const res = await call(fx, 'GET', '/api/sso/callback?code=one-time-code');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/');
    expect(exchange).toHaveBeenCalledWith(
      'http://hub.internal:62000',
      'shattered-maps-server',
      'KEY-AT-/keys/service.key',
      'one-time-code',
      'https://editor.example.test/api/sso/callback',
    );
    expect(res.headers.get('set-cookie')).toBe('shattered_maps_token=minted-token; Path=/api; HttpOnly; SameSite=Lax; Max-Age=3600; Secure');
  });

  it('reads the key file at the configured path and stamps the cookie from the clock when no seams are injected', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-key-'));
    const keyPath = path.join(dir, 'service.key');
    fs.writeFileSync(keyPath, 'PEM-TEXT');
    const exchange = jest.fn(async (_hub: string, _service: string, _key: string, _code: string, _redirect: string) => exchanged({ expiresAt: new Date(Date.now() + 3_600_000).toISOString() }));
    try {
      fx = await startFixture({ env: { SERVICE_PRIVATE_KEY_PATH: keyPath }, sso: { exchange } });
      const res = await call(fx, 'GET', '/api/sso/callback?code=c');
      expect(exchange.mock.calls[0][2]).toBe('PEM-TEXT');
      const age = Number(/Max-Age=(\d+)/.exec(res.headers.get('set-cookie') ?? '')?.[1]);
      expect(age).toBeGreaterThan(3_500);
      expect(age).toBeLessThanOrEqual(3_600);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('leaves Secure off on a plain-http deployment (loopback checks)', async () => {
    fx = await startFixture({ env: { PUBLIC_URL: 'http://127.0.0.1:22000' }, sso: { exchange: async () => exchanged(), readKey: () => 'K' } });
    const res = await call(fx, 'GET', '/api/sso/callback?code=c');
    expect(res.headers.get('set-cookie')).not.toContain('Secure');
  });

  it('answers 400 when the hub sent no code, and sets no cookie', async () => {
    fx = await startFixture({ sso: { exchange: async () => exchanged(), readKey: () => 'K' } });
    const res = await call(fx, 'GET', '/api/sso/callback');
    expect(res.status).toBe(400);
    expect(res.json).toMatchObject({ error: 'missing-code' });
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('answers 502 when the hub refuses the code, with no cookie and no detail from the hub', async () => {
    fx = await startFixture({
      sso: {
        exchange: async () => {
          throw new Error('token exchange failed: 400 secret hub detail');
        },
        readKey: () => 'K',
      },
    });
    const res = await call(fx, 'GET', '/api/sso/callback?code=stale');
    expect(res.status).toBe(502);
    expect(res.json).toMatchObject({ error: 'sign-in-failed' });
    expect(JSON.stringify(res.json)).not.toContain('secret hub detail');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('answers 503 when sign-in is off', async () => {
    fx = await startFixture({ noHub: true });
    expect((await call(fx, 'GET', '/api/sso/callback?code=c')).status).toBe(503);
  });

  it('answers 502 when the key file cannot be read', async () => {
    fx = await startFixture({
      sso: {
        exchange: async () => exchanged(),
        readKey: () => {
          throw new Error('ENOENT');
        },
      },
    });
    expect((await call(fx, 'GET', '/api/sso/callback?code=c')).status).toBe(502);
  });
});

describe('POST /api/sso/logout', () => {
  it('clears the cookie', async () => {
    fx = await startFixture();
    const res = await call(fx, 'POST', '/api/sso/logout', { token: 'minted-token' });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBe('shattered_maps_token=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0; Secure');
  });
});

describe('signInMissing', () => {
  it('lists every missing setting, or null when all are there', () => {
    expect(signInMissing(loadConfig({}))).toBe('PUBLIC_URL, AUTH_SERVER_PUBLIC_URL, AUTH_SERVER_URL, SERVICE_PRIVATE_KEY_PATH');
    expect(
      signInMissing(loadConfig({ PUBLIC_URL: 'https://x.test', AUTH_SERVER_PUBLIC_URL: 'https://h.test', AUTH_SERVER_URL: 'http://h:1', SERVICE_PRIVATE_KEY_PATH: '/k' })),
    ).toBeNull();
  });
});
