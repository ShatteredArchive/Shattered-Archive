import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';

import { AreaStore } from '../area-store.js';
import { AuthStore } from '../auth-store.js';
import { MapLayoutStore } from '../map-layout-store.js';
import { registerMapLayoutRoutes } from './map-layout.js';

const TINY_AREA = `#AREA
tiny.are~
Tiny~
{ 1 50} Test  Tiny~
100 199

#ROOMS
#100
The Test Room~
A perfectly ordinary test room.
~
0 0 1
S
#101
The Back Room~
Behind the test room.
~
0 0 1
S
#0

#$
`;

const ACCOUNT_A = 'acct-a1';
const ACCOUNT_B = 'acct-b2';

function makeServiceKeyFile(dir: string): string {
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  const file = path.join(dir, 'shattered-service.key');
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), 'utf8');
  return file;
}

/** An introspection server that maps the bearer token to an account: `token-<accountId>`. */
function startFakeIntrospect(): Promise<{ server: Server; url: string }> {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/introspect') {
      let raw = '';
      req.on('data', (c) => (raw += String(c)));
      req.on('end', () => {
        const token = (JSON.parse(raw || '{}') as { token?: string }).token ?? '';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (token.startsWith('token-')) {
          res.end(
            JSON.stringify({
              valid: true,
              accountId: token.slice('token-'.length),
              service: 'mud-builder-server',
              label: 'test key',
              username: 'builder',
              expiresAt: null,
              tokenType: 'api',
            }),
          );
        } else {
          res.end(JSON.stringify({ valid: false }));
        }
      });
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }),
    );
  });
}

function listen(app: express.Express): Promise<{ server: Server; base: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () =>
      resolve({ server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }),
    );
  });
}

const closeServer = (s: Server) => new Promise((r) => s.close(r));

async function api(
  base: string,
  method: string,
  url: string,
  body?: unknown,
  token?: string,
): Promise<{ status: number; body: Record<string, any>; text: string }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  return { status: res.status, body: isJson && text ? (JSON.parse(text) as Record<string, any>) : {}, text };
}

describe('map layout routes', () => {
  let dir: string;
  let areaDir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mud-builder-maplayout-route-'));
    areaDir = path.join(dir, 'area');
    fs.mkdirSync(areaDir);
    fs.writeFileSync(path.join(areaDir, 'area.lst'), 'tiny.are\n$\n');
    fs.writeFileSync(path.join(areaDir, 'tiny.are'), TINY_AREA);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function startPlain(writeEnabled = true) {
    const app = express();
    registerMapLayoutRoutes(app, new AreaStore(areaDir, writeEnabled), new MapLayoutStore(areaDir, writeEnabled), null);
    return listen(app);
  }

  async function startWithAuth() {
    const fake = await startFakeIntrospect();
    const authStore = new AuthStore(path.join(dir, 'auth'));
    authStore.init();
    const app = express();
    registerMapLayoutRoutes(app, new AreaStore(areaDir, true), new MapLayoutStore(areaDir, true), {
      store: authStore,
      config: { authServerUrl: fake.url, servicePrivateKeyPath: makeServiceKeyFile(dir) },
    });
    const { server, base } = await listen(app);
    const masterKey = (
      JSON.parse(fs.readFileSync(path.join(dir, 'auth', 'builder-auth.json'), 'utf8')) as { masterKey: string }
    ).masterKey;
    const localKey = authStore.createKey('a local key').token;
    return {
      base,
      masterKey,
      localKey,
      stop: async () => {
        await closeServer(server);
        await closeServer(fake.server);
      },
    };
  }

  describe('shared layout', () => {
    it('reads none for an area with no saved layout', async () => {
      const { server, base } = await startPlain();
      try {
        const res = await api(base, 'GET', '/api/map/tiny.are/layout');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ file: 'tiny.are', shared: null });
      } finally {
        await closeServer(server);
      }
    });

    it('saves, reads back, and raises the revision on each save', async () => {
      const { server, base } = await startPlain();
      try {
        const first = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: null,
          positions: { '100': { x: 0, y: 0 }, '101': { x: 1, y: 0 } },
        });
        expect(first.status).toBe(200);
        expect(first.body.shared.rev).toBe(1);
        expect(first.body.shared.positions).toEqual({ '100': { x: 0, y: 0 }, '101': { x: 1, y: 0 } });
        const second = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: 1,
          positions: { '100': { x: 5, y: 5 } },
        });
        expect(second.body.shared.rev).toBe(2);
        const read = await api(base, 'GET', '/api/map/tiny.are/layout');
        expect(read.body.shared.rev).toBe(2);
        expect(read.body.shared.positions).toEqual({ '100': { x: 5, y: 5 } });
      } finally {
        await closeServer(server);
      }
    });

    it('answers 409 with the current revision when the layout moved on, and keeps the stored one', async () => {
      const { server, base } = await startPlain();
      try {
        await api(base, 'PUT', '/api/map/tiny.are/layout/shared', { baseRev: null, positions: {} });
        await api(base, 'PUT', '/api/map/tiny.are/layout/shared', { baseRev: 1, positions: { '100': { x: 1, y: 1 } } });
        const stale = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: 1,
          positions: { '100': { x: 9, y: 9 } },
        });
        expect(stale.status).toBe(409);
        expect(stale.body.currentRev).toBe(2);
        expect(typeof stale.body.error).toBe('string');
        const read = await api(base, 'GET', '/api/map/tiny.are/layout');
        expect(read.body.shared.positions).toEqual({ '100': { x: 1, y: 1 } });
      } finally {
        await closeServer(server);
      }
    });

    it('refuses fractional positions on the shared layer', async () => {
      const { server, base } = await startPlain();
      try {
        const res = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: null,
          positions: { '100': { x: 0.5, y: 0 } },
        });
        expect(res.status).toBe(400);
        expect(res.body.error).toContain('whole number');
      } finally {
        await closeServer(server);
      }
    });

    it('drops rooms the area does not have', async () => {
      const { server, base } = await startPlain();
      try {
        const res = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: null,
          positions: { '100': { x: 0, y: 0 }, '777': { x: 3, y: 3 } },
        });
        expect(res.status).toBe(200);
        expect(res.body.shared.positions).toEqual({ '100': { x: 0, y: 0 } });
      } finally {
        await closeServer(server);
      }
    });

    it.each([
      ['an unknown body field', { baseRev: null, positions: {}, extra: 1 }],
      ['a missing baseRev', { positions: {} }],
      ['a zero baseRev', { baseRev: 0, positions: {} }],
      ['a fractional baseRev', { baseRev: 1.5, positions: {} }],
      ['a string baseRev', { baseRev: '1', positions: {} }],
      ['positions as an array', { baseRev: null, positions: [] }],
      ['an unknown position field', { baseRev: null, positions: { '100': { x: 0, y: 0, z: 1 } } }],
      ['a position outside the map', { baseRev: null, positions: { '100': { x: 100001, y: 0 } } }],
      ['an array body', [1, 2]],
    ])('answers 400 for %s', async (_name, body) => {
      const { server, base } = await startPlain();
      try {
        const res = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', body);
        expect(res.status).toBe(400);
        expect(typeof res.body.error).toBe('string');
      } finally {
        await closeServer(server);
      }
    });

    it('answers 400 for a bad file name and 404 for an area that is not listed', async () => {
      const { server, base } = await startPlain();
      try {
        expect((await api(base, 'GET', '/api/map/evil.txt/layout')).status).toBe(400);
        expect(
          (await api(base, 'PUT', '/api/map/evil.txt/layout/shared', { baseRev: null, positions: {} })).status,
        ).toBe(400);
        expect((await api(base, 'GET', '/api/map/ghost.are/layout')).status).toBe(404);
        expect(
          (await api(base, 'PUT', '/api/map/ghost.are/layout/shared', { baseRev: null, positions: {} })).status,
        ).toBe(404);
      } finally {
        await closeServer(server);
      }
    });

    it('answers 403 on save when disk writes are off, and still reads', async () => {
      const { server, base } = await startPlain(false);
      try {
        const res = await api(base, 'PUT', '/api/map/tiny.are/layout/shared', { baseRev: null, positions: {} });
        expect(res.status).toBe(403);
        expect((await api(base, 'GET', '/api/map/tiny.are/layout')).body.shared).toBeNull();
      } finally {
        await closeServer(server);
      }
    });

    it('answers 500 for a failure that is not a layout or area error', async () => {
      const app = express();
      const layouts = new MapLayoutStore(areaDir, true);
      jest.spyOn(layouts, 'readShared').mockImplementation(() => {
        throw new Error('disk on fire');
      });
      registerMapLayoutRoutes(app, new AreaStore(areaDir, true), layouts, null);
      const { server, base } = await listen(app);
      try {
        const res = await api(base, 'GET', '/api/map/tiny.are/layout');
        expect(res.status).toBe(500);
        expect(res.body.error).toContain('disk on fire');
      } finally {
        await closeServer(server);
      }
    });
  });

  describe('personal layout', () => {
    it('is not registered without an auth store', async () => {
      const { server, base } = await startPlain();
      try {
        expect((await api(base, 'GET', '/api/map/tiny.are/layout/personal')).status).toBe(404);
      } finally {
        await closeServer(server);
      }
    });

    it('answers 401 with no token', async () => {
      const ctx = await startWithAuth();
      try {
        expect((await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal')).status).toBe(401);
        expect(
          (await api(ctx.base, 'PUT', '/api/map/tiny.are/layout/personal', { baseRev: null, positions: {} })).status,
        ).toBe(401);
        expect((await api(ctx.base, 'DELETE', '/api/map/tiny.are/layout/personal')).status).toBe(401);
      } finally {
        await ctx.stop();
      }
    });

    it('answers 403 for the master key and a local key, which have no account', async () => {
      const ctx = await startWithAuth();
      try {
        for (const token of [ctx.masterKey, ctx.localKey]) {
          const res = await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, token);
          expect(res.status).toBe(403);
          expect(res.body.error).toContain('personal layout needs');
          expect(
            (await api(ctx.base, 'PUT', '/api/map/tiny.are/layout/personal', { baseRev: null, positions: {} }, token))
              .status,
          ).toBe(403);
          expect((await api(ctx.base, 'DELETE', '/api/map/tiny.are/layout/personal', undefined, token)).status).toBe(
            403,
          );
        }
      } finally {
        await ctx.stop();
      }
    });

    it('saves free positions (two decimals), reads them back, and deletes them', async () => {
      const ctx = await startWithAuth();
      const token = `token-${ACCOUNT_A}`;
      try {
        expect((await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, token)).body).toEqual({
          file: 'tiny.are',
          personal: null,
        });
        const saved = await api(
          ctx.base,
          'PUT',
          '/api/map/tiny.are/layout/personal',
          { baseRev: null, positions: { '100': { x: 1.25, y: -0.5 } } },
          token,
        );
        expect(saved.status).toBe(200);
        expect(saved.body.personal.rev).toBe(1);
        const read = await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, token);
        expect(read.body.personal.positions).toEqual({ '100': { x: 1.25, y: -0.5 } });
        const bad = await api(
          ctx.base,
          'PUT',
          '/api/map/tiny.are/layout/personal',
          { baseRev: 1, positions: { '100': { x: 0.123, y: 0 } } },
          token,
        );
        expect(bad.status).toBe(400);
        const del = await api(ctx.base, 'DELETE', '/api/map/tiny.are/layout/personal', undefined, token);
        expect(del.body).toEqual({ file: 'tiny.are', deleted: true });
        expect(
          (await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, token)).body.personal,
        ).toBeNull();
        expect(
          (await api(ctx.base, 'DELETE', '/api/map/tiny.are/layout/personal', undefined, token)).body.deleted,
        ).toBe(false);
      } finally {
        await ctx.stop();
      }
    });

    it('answers 409 on a stale baseRev and keeps layouts apart per account and from the shared one', async () => {
      const ctx = await startWithAuth();
      const a = `token-${ACCOUNT_A}`;
      const b = `token-${ACCOUNT_B}`;
      try {
        await api(ctx.base, 'PUT', '/api/map/tiny.are/layout/shared', {
          baseRev: null,
          positions: { '100': { x: 0, y: 0 } },
        });
        await api(
          ctx.base,
          'PUT',
          '/api/map/tiny.are/layout/personal',
          { baseRev: null, positions: { '100': { x: 4, y: 4 } } },
          a,
        );
        const stale = await api(
          ctx.base,
          'PUT',
          '/api/map/tiny.are/layout/personal',
          { baseRev: null, positions: {} },
          a,
        );
        expect(stale.status).toBe(409);
        expect(stale.body.currentRev).toBe(1);
        expect(
          (await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, b)).body.personal,
        ).toBeNull();
        expect((await api(ctx.base, 'GET', '/api/map/tiny.are/layout')).body.shared.positions).toEqual({
          '100': { x: 0, y: 0 },
        });
      } finally {
        await ctx.stop();
      }
    });

    it('never puts the account id in a response body', async () => {
      const ctx = await startWithAuth();
      const token = `token-${ACCOUNT_A}`;
      try {
        const responses = [
          await api(
            ctx.base,
            'PUT',
            '/api/map/tiny.are/layout/personal',
            { baseRev: null, positions: { '100': { x: 1, y: 1 } } },
            token,
          ),
          await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, token),
          await api(ctx.base, 'GET', '/api/map/tiny.are/layout'),
          await api(ctx.base, 'DELETE', '/api/map/tiny.are/layout/personal', undefined, token),
        ];
        for (const r of responses) expect(r.text).not.toContain(ACCOUNT_A);
      } finally {
        await ctx.stop();
      }
    });

    it('answers 400 for a bad account id (cannot name a folder) and 404 for an unknown area', async () => {
      const ctx = await startWithAuth();
      try {
        const odd = await api(ctx.base, 'GET', '/api/map/tiny.are/layout/personal', undefined, 'token-..%2Fx');
        expect(odd.status).toBe(400);
        expect(
          (await api(ctx.base, 'GET', '/api/map/ghost.are/layout/personal', undefined, `token-${ACCOUNT_A}`)).status,
        ).toBe(404);
      } finally {
        await ctx.stop();
      }
    });
  });
});
