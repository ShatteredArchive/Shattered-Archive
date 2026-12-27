import fs from 'node:fs';
import path from 'node:path';

import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import { AUDIT_FILE } from './audit-log.js';
import { WORKING_COPY_FILE } from './map-store.js';
import { SourceError, type SourceMap } from './sources/source.js';
import { call, signInAs, startFixture, type Fixture } from './testing/app-fixture.js';
import { startFakeBuilder, type FakeBuilder } from './testing/fake-builder.js';
import { PublishState } from './publish-state.js';
import { makePublishedFolder } from './testing/published-folder.js';
import { clone, edited, link, room, sampleArranged, sampleLog, sampleMap, subzoneOf } from './testing/map-fixture.js';

let fx: Fixture | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
});

const auditLines = (f: Fixture) => fs.readFileSync(path.join(f.dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

const SOURCE_ENV = { DSL_WORLD_MAP_DIR: '/mounts/world-map', BUILDER_URL: 'http://builder.example.test:61000', SANDBOX_WITHHOLD: 'withheld-one.are' };

describe('GET /api/worlds', () => {
  it('lists both worlds to an anonymous caller: empty, at revision 0, with the source kind and no source configured (E2, E23)', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/worlds');
    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      worlds: [
        { id: 'dsl', name: 'The DSL', sourceKind: 'published-folder', configured: false, publish: { enabled: false, publishedRevision: null, versionId: null, publishedAt: null }, revision: 0, empty: true, unreadable: false, savedAt: null, counts: { areas: 0, rooms: 0 } },
        { id: 'sandbox', name: 'The Simulacrum', sourceKind: 'builder-areas', configured: false, revision: 0, empty: true, unreadable: false, savedAt: null, counts: { areas: 0, rooms: 0 } },
      ],
    });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('says a world has a source once the config names one, and never shows a path, a URL or the withhold list (E15)', async () => {
    fx = await startFixture({ env: SOURCE_ENV });
    const res = await call(fx, 'GET', '/api/worlds');
    expect(res.json.worlds.map((w: { id: string; configured: boolean }) => [w.id, w.configured])).toEqual([
      ['dsl', true],
      ['sandbox', true],
    ]);
    const text = JSON.stringify(res.json);
    for (const secret of ['/mounts', 'world-map', 'builder.example.test', '61000', 'withheld-one', fx.dir]) expect(text).not.toContain(secret);
  });

  it('configures each world on its own source', async () => {
    fx = await startFixture({ env: { BUILDER_URL: SOURCE_ENV.BUILDER_URL } });
    const res = await call(fx, 'GET', '/api/worlds');
    expect(res.json.worlds.map((w: { id: string; configured: boolean }) => [w.id, w.configured])).toEqual([
      ['dsl', false],
      ['sandbox', true],
    ]);
  });

  it('shows revision, save time and the counts of a filled world, and keeps counting by revision', async () => {
    fx = await startFixture();
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed', new Date('2026-12-25T09:00:00Z'));
    const first = await call(fx, 'GET', '/api/worlds');
    const dsl = first.json.worlds[0];
    expect(dsl).toMatchObject({ id: 'dsl', revision: 1, empty: false, unreadable: false, savedAt: '2026-12-25T09:00:00.000Z' });
    const expectedRooms = sampleMap().continents.reduce((n, c) => n + c.areas.reduce((m, a) => m + a.subzones.reduce((k, s) => k + s.rooms.length, 0), 0), 0);
    const expectedAreas = sampleMap().continents.reduce((n, c) => n + c.areas.length, 0);
    expect(dsl.counts).toEqual({ areas: expectedAreas, rooms: expectedRooms });
    expect(expectedRooms).toBeGreaterThan(0);
    expect(first.json.worlds[1]).toMatchObject({ id: 'sandbox', revision: 0, empty: true });
    expect(JSON.stringify(first.json)).not.toContain('seed');

    // a second read of the same revision gives the same numbers, a save of a bigger map changes them
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].counts).toEqual(dsl.counts);
    const bigger = edited((m) => {
      const first = subzoneOf(m, 's-fields').rooms[0];
      subzoneOf(m, 's-fields').rooms.push({ ...clone(first), id: 'r-extra', exits: {} });
    });
    const token = signInAs(fx, 'builder');
    const cur = fx.store.read();
    const saved = await call(fx, 'PUT', '/api/worlds/dsl/map', { token, body: { baseRevision: cur.revision, map: bigger, log: cur.log, arranged: cur.arranged } });
    expect(saved.status).toBe(200);
    const after = await call(fx, 'GET', '/api/worlds');
    expect(after.json.worlds[0].revision).toBe(2);
    expect(after.json.worlds[0].counts.rooms).toBe(expectedRooms + 1);
  });

  it('lists a world whose file cannot be read as unreadable and keeps the other one usable', async () => {
    fx = await startFixture();
    fs.writeFileSync(path.join(fx.dir, 'worlds', 'dsl', WORKING_COPY_FILE), 'garbage');
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(fx, 'GET', '/api/worlds');
    error.mockRestore();
    expect(res.status).toBe(200);
    expect(res.json.worlds[0]).toMatchObject({ id: 'dsl', revision: null, empty: false, unreadable: true, savedAt: null });
    expect(res.json.worlds[1]).toMatchObject({ id: 'sandbox', revision: 0, empty: true, unreadable: false });
    expect(fs.readFileSync(path.join(fx.dir, 'worlds', 'dsl', WORKING_COPY_FILE), 'utf8')).toBe('garbage');
  });

  it('answers 500 for a failure that is not a readable-file refusal, and does not hide it as an unreadable world', async () => {
    fx = await startFixture();
    jest.spyOn(fx.store, 'read').mockImplementation(() => {
      throw new Error('boom');
    });
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(fx, 'GET', '/api/worlds');
    error.mockRestore();
    jest.restoreAllMocks();
    expect(res.status).toBe(500);
    expect(res.json).toEqual({ error: 'internal', message: 'Something went wrong on the server.' });
  });

  it('is not a write route: a POST to it is a 404', async () => {
    fx = await startFixture();
    expect((await call(fx, 'POST', '/api/worlds', { body: {} })).status).toBe(404);
  });
});

describe('the world in the route (E1, GATE-04)', () => {
  // '..' and '%2e%2e' never reach the server as an id: the URL parser folds them into the path before the request is sent (worlds.test.ts covers them)
  const HOSTILE = ['nope', 'DSL', 'Sandbox', 'dsl%2f..', '__proto__', 'constructor', '%00', 'dsl%20', 'x'.repeat(300)];
  const ROUTES: [string, (id: string) => string][] = [
    ['GET', (id) => `/api/worlds/${id}/map`],
    ['PUT', (id) => `/api/worlds/${id}/map`],
    ['GET', (id) => `/api/worlds/${id}/flags`],
    ['POST', (id) => `/api/worlds/${id}/flags`],
    ['POST', (id) => `/api/worlds/${id}/flags/f-1/resolve`],
  ];

  it.each(HOSTILE)('answers 404 no-such-world for %s on every world route, before the account is asked, and creates nothing', async (id) => {
    fx = await startFixture();
    const token = signInAs(fx, 'owner');
    const before = fs.readdirSync(fx.dir, { recursive: true }).map(String).sort();
    for (const [method, route] of ROUTES) {
      const res = await call(fx, method, route(id), { token, body: method === 'GET' ? undefined : {} });
      expect([method, route(id), res.status, res.json?.error]).toEqual([method, route(id), 404, 'no-such-world']);
    }
    expect(fs.readdirSync(fx.dir, { recursive: true }).map(String).sort()).toEqual(before);
    expect(fx.accounts.asked).toEqual([]);
  });

  it('answers 404 for the old single-world routes (they are gone)', async () => {
    fx = await startFixture();
    for (const [method, route] of [['GET', '/api/map'], ['PUT', '/api/map'], ['GET', '/api/flags'], ['POST', '/api/flags'], ['POST', '/api/flags/f-1/resolve']] as const) {
      expect([route, (await call(fx, method, route, { body: method === 'GET' ? undefined : {} })).status]).toEqual([route, 404]);
    }
  });
});

describe('two worlds, one service (E10)', () => {
  it('keeps each world to its own copy, flags and audit world, with permissions shared', async () => {
    fx = await startFixture();
    const sandbox = fx.worldStores('sandbox');
    sandbox.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const trusted = signInAs(fx, 'trusted');

    // a save in the sandbox is judged by the same permission table (trusted may edit) and touches only the sandbox
    const cur = sandbox.store.read();
    const renamed = edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'Renamed In The Sandbox'));
    const saved = await call(fx, 'PUT', '/api/worlds/sandbox/map', { token: trusted, body: { baseRevision: cur.revision, map: renamed, log: cur.log, arranged: cur.arranged } });
    expect(saved.json).toMatchObject({ revision: 2, saved: true });
    expect(fx.store.read().revision).toBe(1);
    expect(JSON.stringify((await call(fx, 'GET', '/api/worlds/dsl/map')).json.map)).not.toContain('Renamed In The Sandbox');
    expect(JSON.stringify((await call(fx, 'GET', '/api/worlds/sandbox/map')).json.map)).toContain('Renamed In The Sandbox');

    // a flag raised in the DSL is not in the sandbox queue
    const roomId = subzoneOf(sampleMap(), 's-fields').rooms[0].id;
    const flagged = await call(fx, 'POST', '/api/worlds/dsl/flags', { token: trusted, body: { target: { kind: 'room', id: roomId }, note: 'odd' } });
    expect(flagged.status).toBe(201);
    expect((await call(fx, 'GET', '/api/worlds/dsl/flags', { token: trusted })).json.flags).toHaveLength(1);
    expect((await call(fx, 'GET', '/api/worlds/sandbox/flags', { token: trusted })).json.flags).toEqual([]);
    expect(fs.existsSync(path.join(fx.dir, 'worlds', 'sandbox', 'flags.json'))).toBe(false);

    // each audit line names its world
    const lines = fs.readFileSync(path.join(fx.dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((l) => [l.action, l.world])).toEqual([
      ['save', 'sandbox'],
      ['flag', 'dsl'],
    ]);
  });

  it('keeps a revision per world: an ETag from one world never validates the other (E24, APICACHE-01)', async () => {
    fx = await startFixture();
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const dsl = await call(fx, 'GET', '/api/worlds/dsl/map');
    expect(dsl.headers.get('etag')).toBe('"1"');
    const sandbox = await call(fx, 'GET', '/api/worlds/sandbox/map', { headers: { 'If-None-Match': '"1"' } });
    expect(sandbox.status).toBe(200);
    expect(sandbox.json).toMatchObject({ revision: 0, map: { continents: [] } });
    expect(sandbox.headers.get('etag')).toBe('"0"');
    expect(sandbox.headers.get('cache-control')).toBe('no-cache');
  });
});

describe('POST /api/worlds/:world/load', () => {
  /** A source that counts its calls and answers with the sample map (or whatever `read` says). */
  function fakeSource(read?: (signal: AbortSignal) => Promise<SourceMap>) {
    const source = {
      calls: 0,
      kind: 'published-folder' as const,
      read: async (signal: AbortSignal): Promise<SourceMap> => {
        source.calls++;
        return read ? read(signal) : { map: sampleMap(), withheld: ['kept-out.are'] };
      },
    };
    return source;
  }
  const dslFile = (f: Fixture) => path.join(f.dir, 'worlds', 'dsl', WORKING_COPY_FILE);

  it('fills the empty world from its source as the next revision, with an empty log and no layout, and tells what it did', async () => {
    const source = fakeSource();
    fx = await startFixture({ sources: { dsl: source } });
    const token = signInAs(fx, 'builder');
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token });
    const rooms = sampleMap().continents.reduce((n, c) => n + c.areas.reduce((m, a) => m + a.subzones.reduce((k, s) => k + s.rooms.length, 0), 0), 0);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ world: 'dsl', revision: 1, savedAt: '2026-12-25T12:00:00.000Z', counts: { areas: 2, rooms }, withheld: ['kept-out.are'] });
    expect(source.calls).toBe(1);

    const copy = fx.store.read();
    expect(copy).toMatchObject({ revision: 1, savedBy: 'acct-builder' });
    expect(copy.map).toEqual(sampleMap());
    expect(copy.log.decisions).toEqual([]);
    expect(copy.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });
    expect((await call(fx, 'GET', '/api/worlds/dsl/map')).json.map).toEqual(sampleMap());
    expect(auditLines(fx)).toEqual([{ at: '2026-12-25T12:00:00.000Z', action: 'load', world: 'dsl', accountId: 'acct-builder', username: 'builder-person', revision: 1, areas: 2, rooms, withheld: 1 }]);
    expect(fx.worldStores('sandbox').store.read().revision).toBe(0);
  });

  it('lets a manager and an owner load too (builder or higher)', async () => {
    fx = await startFixture({ sources: { dsl: fakeSource(), sandbox: fakeSource() } });
    expect((await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'manager') })).status).toBe(200);
    expect((await call(fx, 'POST', '/api/worlds/sandbox/load', { token: signInAs(fx, 'owner') })).status).toBe(200);
  });

  it('refuses before the source is touched: anonymous 401, a garbage cookie 401, a user and a trusted account 403 (GATE-01, E20)', async () => {
    const source = fakeSource();
    fx = await startFixture({ sources: { dsl: source } });
    expect((await call(fx, 'POST', '/api/worlds/dsl/load')).status).toBe(401);
    expect((await call(fx, 'POST', '/api/worlds/dsl/load', { token: 'garbage' })).status).toBe(401);
    for (const tier of ['user', 'trusted'] as const) {
      const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, tier), headers: { 'X-Claimed-Tier': 'owner' }, body: { tier: 'owner' } });
      expect([tier, res.status, res.json.error]).toEqual([tier, 403, 'needs-builder']);
    }
    expect(source.calls).toBe(0);
    expect(fs.existsSync(dslFile(fx))).toBe(false);
  });

  it('refuses a request from another site or without the editor header, and makes no source call (GATE-03, E22)', async () => {
    const source = fakeSource();
    fx = await startFixture({ sources: { dsl: source } });
    const token = signInAs(fx, 'builder');
    expect((await call(fx, 'POST', '/api/worlds/dsl/load', { token, noRequestedWith: true })).json).toMatchObject({ error: 'cross-site' });
    const foreign = await call(fx, 'POST', '/api/worlds/dsl/load', { token, headers: { Origin: 'https://other.example.test' } });
    expect([foreign.status, foreign.json.error]).toEqual([403, 'cross-site']);
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
    expect(source.calls).toBe(0);
    expect(fx.store.read().revision).toBe(0);
  });

  it('answers 503 while the roles file cannot be read, without calling the source', async () => {
    const source = fakeSource();
    fx = await startFixture({ sources: { dsl: source }, roles: { isLocked: () => true, tierFor: () => 'builder' } });
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') });
    expect([res.status, res.json.error]).toEqual([503, 'roles-locked']);
    expect(source.calls).toBe(0);
  });

  it('answers 503 source-not-configured for a world with no source, and stores nothing (E23)', async () => {
    fx = await startFixture({ sources: { sandbox: fakeSource() } });
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') });
    expect([res.status, res.json.error]).toEqual([503, 'source-not-configured']);
    expect(fs.existsSync(dslFile(fx))).toBe(false);
    expect((await call(fx, 'GET', '/api/worlds/dsl/map')).status).toBe(200);
  });

  it('answers 409 not-empty for a world that already has a copy, and does not read the source', async () => {
    const source = fakeSource();
    fx = await startFixture({ sources: { dsl: source } });
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const before = fs.readFileSync(dslFile(fx), 'utf8');
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') });
    expect([res.status, res.json]).toEqual([409, expect.objectContaining({ error: 'not-empty', revision: 1 })]);
    expect(source.calls).toBe(0);
    expect(fs.readFileSync(dslFile(fx), 'utf8')).toBe(before);
  });

  it('gives one success and one 409 when two builders load at once, and reads the source once (GATE-02, E7)', async () => {
    const source = fakeSource(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return { map: sampleMap(), withheld: [] };
    });
    fx = await startFixture({ sources: { dsl: source } });
    const [a, b] = [signInAs(fx, 'builder', 'one'), signInAs(fx, 'builder', 'two')];
    const results = await Promise.all([call(fx, 'POST', '/api/worlds/dsl/load', { token: a }), call(fx, 'POST', '/api/worlds/dsl/load', { token: b })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)?.json.error).toBe('not-empty');
    expect(source.calls).toBe(1);
    expect(fx.store.read().revision).toBe(1);
    expect(auditLines(fx)).toHaveLength(1);
  });

  it('stores nothing and says why when the source fails: a source failure keeps its reason, anything else is unreadable (SRCIMP-01, E4)', async () => {
    const failing = fakeSource(async () => {
      throw new SourceError('source-invalid', 'The folder is not a published map. Nothing was stored.', { files: ['x'] });
    });
    fx = await startFixture({ sources: { dsl: failing } });
    const token = signInAs(fx, 'builder');
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token });
    expect([res.status, res.json]).toEqual([502, { error: 'source-invalid', message: 'The folder is not a published map. Nothing was stored.', files: ['x'] }]);
    expect(fs.existsSync(dslFile(fx))).toBe(false);
    expect(fs.existsSync(path.join(fx.dir, AUDIT_FILE))).toBe(false);

    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const odd = fakeSource(async () => {
      throw new Error('ENOENT /host/private/path');
    });
    const fx2 = await startFixture({ sources: { dsl: odd } });
    try {
      const res2 = await call(fx2, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx2, 'builder') });
      expect([res2.status, res2.json.error]).toEqual([502, 'source-unreadable']);
      expect(JSON.stringify(res2.json)).not.toContain('/host/private');
    } finally {
      error.mockRestore();
      await fx2.stop();
    }
    // the failed load did not use up the world: a later load can still fill it
    expect(fx.store.read().revision).toBe(0);
  });

  it('answers 504 when the source is slower than the deadline, and stores nothing (E16)', async () => {
    let signal: AbortSignal | undefined;
    const slow = fakeSource(
      (s) =>
        new Promise<SourceMap>(() => {
          signal = s;
        }),
    );
    fx = await startFixture({ sources: { dsl: slow }, env: { SOURCE_TIMEOUT_MS: '1000' } });
    const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') });
    expect([res.status, res.json.error]).toEqual([504, 'source-timeout']);
    expect(signal?.aborted).toBe(true);
    expect(fs.existsSync(dslFile(fx))).toBe(false);
  });

  it('loads the DSL world from a real published folder through the configured source (E3, E18, E29)', async () => {
    const published = makePublishedFolder(sampleMap());
    try {
      fx = await startFixture({ env: { DSL_WORLD_MAP_DIR: published.dir } });
      const listed = await call(fx, 'GET', '/api/worlds');
      expect(listed.json.worlds[0]).toMatchObject({ id: 'dsl', configured: true, empty: true });
      const res = await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') });
      expect(res.status).toBe(200);
      expect(res.json).toMatchObject({ world: 'dsl', revision: 1, counts: { areas: 2 }, withheld: [] });
      const stored = (await call(fx, 'GET', '/api/worlds/dsl/map')).json;
      expect(stored.map.continents.flatMap((c: { areas: { id: string }[] }) => c.areas.map((a) => a.id)).sort()).toEqual(['a-fields', 'a-harbor']);
      expect(stored.log.decisions).toEqual([]);
    } finally {
      published.stop();
    }
  });

  it('records which published set the DSL copy was loaded from, and does so for no other world (E21)', async () => {
    const published = makePublishedFolder(sampleMap(), '2026-12-25', 'abcdef0123456789');
    try {
      fx = await startFixture({ env: { DSL_WORLD_MAP_DIR: published.dir } });
      expect(new PublishState(fx.dir).readBase('dsl')).toBeNull();
      expect((await call(fx, 'POST', '/api/worlds/dsl/load', { token: signInAs(fx, 'builder') })).status).toBe(200);
      expect(new PublishState(fx.dir).readBase('dsl')).toBe('abcdef0123456789');
      expect(new PublishState(fx.dir).readBase('sandbox')).toBeNull();
    } finally {
      published.stop();
    }
  });
});

describe('POST /api/worlds/sandbox/load (the Builder\'s area files)', () => {
  let builder: FakeBuilder | undefined;
  afterEach(async () => {
    await builder?.stop();
    builder = undefined;
  });
  const sandboxFile = (f: Fixture) => path.join(f.dir, 'worlds', 'sandbox', WORKING_COPY_FILE);
  const load = (f: Fixture, tier: 'builder' | 'trusted' = 'builder') => call(f, 'POST', '/api/worlds/sandbox/load', { token: signInAs(f, tier) });

  it('fills the Simulacrum from the Builder, leaves the withheld file out and names it, and the DSL world stays empty (E5, E10)', async () => {
    builder = await startFakeBuilder();
    fx = await startFixture({ env: { BUILDER_URL: builder.url, SANDBOX_WITHHOLD: 'hidden.are' } });
    const res = await load(fx);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ world: 'sandbox', revision: 1, counts: { areas: 2, rooms: 4 }, withheld: ['hidden.are'] });
    const stored = (await call(fx, 'GET', '/api/worlds/sandbox/map')).json;
    expect(JSON.stringify(stored.map)).not.toContain('Hidden Hollow');
    expect(JSON.stringify(stored.map)).toContain('Town Square');
    expect(builder.requests).not.toContain('/api/areas/hidden.are');
    expect((await call(fx, 'GET', '/api/worlds/dsl/map')).json.revision).toBe(0);
    expect(auditLines(fx)).toEqual([expect.objectContaining({ action: 'load', world: 'sandbox', revision: 1, areas: 2, rooms: 4, withheld: 1 })]);
    expect(JSON.stringify((await call(fx, 'GET', '/api/worlds')).json)).not.toContain('hidden.are');
  });

  it('refuses a withhold name that matches no file, naming it, and stores nothing (E5)', async () => {
    builder = await startFakeBuilder();
    fx = await startFixture({ env: { BUILDER_URL: builder.url, SANDBOX_WITHHOLD: 'hiden.are' } });
    const res = await load(fx);
    expect([res.status, res.json.error, res.json.unmatched]).toEqual([502, 'source-invalid', ['hiden.are']]);
    expect(fs.existsSync(sandboxFile(fx))).toBe(false);
    expect(builder.requests).toEqual(['/api/areas']);
  });

  it('answers 502 when the Builder is down and says nothing about where it is (E4)', async () => {
    builder = await startFakeBuilder();
    const url = builder.url;
    await builder.stop();
    builder = undefined;
    fx = await startFixture({ env: { BUILDER_URL: url } });
    const res = await load(fx);
    expect([res.status, res.json.error]).toEqual([502, 'source-unreadable']);
    expect(JSON.stringify(res.json)).not.toContain(url);
    expect(fs.existsSync(sandboxFile(fx))).toBe(false);
  });

  it('refuses a trusted account before the Builder is asked (E20)', async () => {
    builder = await startFakeBuilder();
    fx = await startFixture({ env: { BUILDER_URL: builder.url } });
    expect((await load(fx, 'trusted')).status).toBe(403);
    expect(builder.requests).toEqual([]);
  });
});

describe('replace from source: preview and commit', () => {
  /** The source's answer, changed by a test between calls. */
  let answer: MapFile;
  let calls: number;
  let failWith: Error | undefined;
  let withVersion: string | undefined;
  const source = {
    kind: 'published-folder' as const,
    read: async (): Promise<SourceMap> => {
      calls++;
      if (failWith) throw failWith;
      return { map: clone(answer), withheld: [], ...(withVersion ? { versionId: withVersion } : {}) };
    },
  };

  /** What an editor made on top of the sample: an edit to the gate, and a room and a link of their own. */
  const editorsMap = () =>
    edited((m) => {
      const fields = subzoneOf(m, 's-fields');
      fields.rooms[0].title = 'The Grand Gate';
      fields.rooms.push(room('r-mine', 'My Room', 2, 0, { exits: { W: 'l-mine' } }));
      m.links.push(link('l-mine', 'r-mine', 'W', 'r-barn'));
    });
  /** What the source says: the sample with one more room in the harbor. */
  const sourceMap = () => edited((m) => subzoneOf(m, 's-quay').rooms.push(room('r-new', 'New Dock', 1, 0)));

  const person = { accountId: 'acct-flagger', username: 'flagger-person' };
  const at = '2026-12-24T10:00:00.000Z';
  const storedFlags = (f: Fixture) => f.flags.read().map((x) => [x.target.id, x.status]);
  const dslFile = (f: Fixture) => path.join(f.dir, 'worlds', 'dsl', WORKING_COPY_FILE);
  const prevFile = (f: Fixture) => path.join(f.dir, 'worlds', 'dsl', 'working-copy.prev.json');

  /** A DSL world at revision 1 holding the editors' map, a review log and a layout, with four flags. */
  async function filled(options: Parameters<typeof startFixture>[0] = {}): Promise<Fixture> {
    const f = await startFixture({ sources: { dsl: source }, ...options });
    f.store.commit({ map: editorsMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    for (const [id, kind] of [['r-gate', 'room'], ['r-mine', 'room'], ['l-mine', 'link'], ['l1', 'link']] as const) f.flags.add({ target: { kind, id }, note: `about ${id}`, by: person, at });
    f.flags.add({ target: { kind: 'room', id: 'r-mine' }, note: 'old', by: person, at });
    f.flags.close(f.flags.read()[4].id, 'resolved', person, at, 'fixed');
    fx = f;
    return f;
  }
  const preview = (f: Fixture, tier: 'manager' | 'builder' = 'manager') => call(f, 'POST', '/api/worlds/dsl/replace/preview', { token: signInAs(f, tier) });
  const replace = (f: Fixture, body: unknown, tier: 'manager' | 'builder' = 'manager') => call(f, 'POST', '/api/worlds/dsl/replace', { token: signInAs(f, tier), body });

  beforeEach(() => {
    answer = sourceMap();
    calls = 0;
    failWith = undefined;
    withVersion = undefined;
  });

  it('records which published set the copy now matches, and a source with no version id records none (E21)', async () => {
    const f = await filled();
    const state = new PublishState(f.dir);
    state.writeBase('dsl', 'oldoldoldoldold0', new Date());
    const first = (await preview(f)).json;
    expect((await replace(f, { baseRevision: first.baseRevision })).status).toBe(200);
    expect(state.readBase('dsl')).toBe('oldoldoldoldold0'); // this source has no version id: the earlier record is left as it was

    withVersion = 'newnewnewnewnew1';
    const second = (await preview(f)).json;
    expect((await replace(f, { baseRevision: second.baseRevision })).status).toBe(200);
    expect(state.readBase('dsl')).toBe('newnewnewnewnew1');
  });

  it('does not record anything when the replace is refused (stale base)', async () => {
    const f = await filled();
    withVersion = 'newnewnewnewnew1';
    expect((await replace(f, { baseRevision: 99 })).status).toBe(409);
    expect(new PublishState(f.dir).readBase('dsl')).toBeNull();
  });

  it('previews what would be added, changed back and lost, and which flags stay, and changes nothing', async () => {
    const f = await filled();
    const before = fs.readFileSync(dslFile(f), 'utf8');
    const flagsBefore = storedFlags(f);
    const res = await preview(f);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      world: 'dsl',
      baseRevision: 1,
      source: { areas: 2, rooms: 4 },
      current: { areas: 2, rooms: 4 },
      added: { total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-new' }] },
      modified: { total: 1, byKind: { room: 1 }, examples: [{ kind: 'room', id: 'r-gate' }] },
      removed: { total: 2, byKind: { room: 1, link: 1 } },
      arrangedLost: 2,
      logKept: 1,
      flags: { open: 4, kept: 2, closing: 2, closingList: [{ target: { kind: 'room', id: 'r-mine' } }, { target: { kind: 'link', id: 'l-mine' } }] },
    });
    expect(calls).toBe(1);
    expect(fs.readFileSync(dslFile(f), 'utf8')).toBe(before);
    expect(storedFlags(f)).toEqual(flagsBefore);
    expect(fs.existsSync(prevFile(f))).toBe(false);
    expect(fs.existsSync(path.join(f.dir, AUDIT_FILE))).toBe(false);
  });

  it('replaces the copy, keeps the log, resets the layout, keeps the old copy as the previous one, and closes only the flags whose target is gone (E8, E9)', async () => {
    const f = await filled();
    const shown = (await preview(f)).json;
    const res = await replace(f, { baseRevision: 1 });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ world: 'dsl', revision: 2, counts: { areas: 2, rooms: 4 }, added: shown.added, modified: shown.modified, removed: shown.removed, arrangedLost: 2, logKept: 1 });
    expect(res.json.flags).toEqual(shown.flags); // the numbers the manager confirmed are the numbers that happened (E8)

    const copy = f.store.read();
    expect(copy).toMatchObject({ revision: 2, savedBy: 'acct-manager' });
    expect(copy.map).toEqual(sourceMap());
    expect(copy.log).toEqual(sampleLog());
    expect(copy.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });
    expect(JSON.parse(fs.readFileSync(prevFile(f), 'utf8'))).toMatchObject({ revision: 1, map: editorsMap() });

    expect(storedFlags(f)).toEqual([
      ['r-gate', 'open'],
      ['r-mine', 'dismissed'],
      ['l-mine', 'dismissed'],
      ['l1', 'open'],
      ['r-mine', 'resolved'],
    ]);
    const closed = f.flags.read().filter((x) => x.resolution?.note === 'replaced from source');
    expect(closed.map((x) => x.target.id)).toEqual(['r-mine', 'l-mine']);
    expect(closed.every((x) => x.resolution?.by.username === 'manager-person')).toBe(true);
    expect(f.flags.read()[4].resolution).toMatchObject({ note: 'fixed', by: { username: 'flagger-person' } }); // an earlier resolution is not rewritten

    const lines = fs.readFileSync(path.join(f.dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toEqual([expect.objectContaining({ action: 'replace', world: 'dsl', accountId: 'acct-manager', revision: 2, added: 1, modified: 1, removed: 2, flagsKept: 2, flagsClosed: 2, withheld: 0 })]);
    expect(f.worldStores('sandbox').store.read().revision).toBe(0);
  });

  it('reads the source again at the commit, and does not trust what the preview saw (E8)', async () => {
    const f = await filled();
    await preview(f);
    answer = edited((m) => subzoneOf(m, 's-quay').rooms.push(room('r-newer', 'Newer Dock', 2, 0)));
    const res = await replace(f, { baseRevision: 1 });
    expect(calls).toBe(2);
    expect(res.json.added.examples).toEqual([{ kind: 'room', id: 'r-newer' }]);
    expect(JSON.stringify(f.store.read().map)).toContain('Newer Dock');
    expect(JSON.stringify(f.store.read().map)).not.toContain('New Dock');
  });

  it('answers 409 stale-revision for a base the copy has moved past, and 409 when two replaces start together (GATE-02, E21)', async () => {
    const f = await filled();
    const stale = await replace(f, { baseRevision: 0 });
    expect([stale.status, stale.json]).toEqual([409, expect.objectContaining({ error: 'stale-revision', revision: 1 })]);
    expect(calls).toBe(0);
    expect(f.store.read().revision).toBe(1);

    const [a, b] = await Promise.all([replace(f, { baseRevision: 1 }), replace(f, { baseRevision: 1 })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(calls).toBe(1);
    expect(f.store.read().revision).toBe(2);
  });

  it.each([
    ['no body field', {}, 'missing-base'],
    ['a text base', { baseRevision: '1' }, 'bad-base'],
    ['a negative base', { baseRevision: -1 }, 'bad-base'],
    ['a fractional base', { baseRevision: 1.5 }, 'bad-base'],
    ['a null base', { baseRevision: null }, 'bad-base'],
    ['a body that is a list', [1], 'missing-base'],
  ])('answers 400 for %s and does not touch the source (E21)', async (_name, body, code) => {
    const f = await filled();
    const res = await replace(f, body);
    expect([res.status, res.json.error]).toEqual([400, code]);
    expect(calls).toBe(0);
  });

  it('answers 400 for a body that is missing or not JSON, and 413 for a body over its cap', async () => {
    const f = await filled();
    const token = signInAs(f, 'manager');
    expect((await call(f, 'POST', '/api/worlds/dsl/replace', { token })).json.error).toBe('empty-body');
    expect((await call(f, 'POST', '/api/worlds/dsl/replace', { token, headers: { 'Content-Type': 'application/json' }, body: undefined })).status).toBe(400);
    expect((await call(f, 'POST', '/api/worlds/dsl/replace', { token, body: { baseRevision: 1, pad: 'x'.repeat(2000) } })).status).toBe(413);
    for (const body of [null, 'one', 7, {}]) expect([body, (await call(f, 'POST', '/api/worlds/dsl/replace', { token, body })).json.error]).toEqual([body, 'missing-base']);
    for (const baseRevision of ['1', -1, 1.5, null]) expect([baseRevision, (await call(f, 'POST', '/api/worlds/dsl/replace', { token, body: { baseRevision } })).json.error]).toEqual([baseRevision, 'bad-base']);
    expect(calls).toBe(0);
  });

  it('refuses an empty world on both routes and points to Load instead', async () => {
    fx = await startFixture({ sources: { dsl: source } });
    for (const res of [await preview(fx), await replace(fx, { baseRevision: 0 })]) expect([res.status, res.json.error]).toEqual([409, 'empty']);
    expect(calls).toBe(0);
  });

  it('refuses before the source is touched: anonymous 401, builder and trusted 403 needs-manager, cross-site, roles locked (GATE-01, GATE-03, E20, E22)', async () => {
    const f = await filled();
    for (const route of ['/api/worlds/dsl/replace/preview', '/api/worlds/dsl/replace']) {
      const body = { baseRevision: 1 };
      expect((await call(f, 'POST', route, { body })).status).toBe(401);
      for (const tier of ['user', 'trusted', 'builder'] as const) {
        const res = await call(f, 'POST', route, { token: signInAs(f, tier), body });
        expect([route, tier, res.status, res.json.error]).toEqual([route, tier, 403, 'needs-manager']);
      }
      const token = signInAs(f, 'manager');
      expect((await call(f, 'POST', route, { token, body, noRequestedWith: true })).json.error).toBe('cross-site');
      expect((await call(f, 'POST', route, { token, body, headers: { Origin: 'https://other.example.test' } })).json.error).toBe('cross-site');
    }
    expect(calls).toBe(0);
    expect(f.store.read().revision).toBe(1);

    await f.stop();
    const locked = await filled({ roles: { isLocked: () => true, tierFor: () => 'manager' } });
    for (const route of ['/api/worlds/dsl/replace/preview', '/api/worlds/dsl/replace']) {
      const res = await call(locked, 'POST', route, { token: signInAs(locked, 'manager'), body: { baseRevision: 1 } });
      expect([res.status, res.json.error]).toEqual([503, 'roles-locked']);
    }
    expect(calls).toBe(0);
  });

  it('answers 503 source-not-configured for a world with no source', async () => {
    const f = await filled({ sources: {} });
    for (const res of [await preview(f), await replace(f, { baseRevision: 1 })]) expect([res.status, res.json.error]).toEqual([503, 'source-not-configured']);
    expect(f.store.read().revision).toBe(1);
  });

  it('changes nothing when the source fails, on the preview or on the replace', async () => {
    const f = await filled();
    const before = fs.readFileSync(dslFile(f), 'utf8');
    const flagsBefore = storedFlags(f);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    failWith = new SourceError('source-invalid', 'The folder is not a published map. Nothing was stored.');
    for (const res of [await preview(f), await replace(f, { baseRevision: 1 })]) expect([res.status, res.json.error]).toEqual([502, 'source-invalid']);
    failWith = new Error('ENOENT /host/path');
    expect((await replace(f, { baseRevision: 1 })).json.error).toBe('source-unreadable');
    error.mockRestore();
    expect(fs.readFileSync(dslFile(f), 'utf8')).toBe(before);
    expect(storedFlags(f)).toEqual(flagsBefore);
    expect(fs.existsSync(prevFile(f))).toBe(false);
    expect(fs.existsSync(path.join(f.dir, AUDIT_FILE))).toBe(false);
  });

  it('lets an owner replace as well (manager or higher)', async () => {
    const f = await filled();
    expect((await call(f, 'POST', '/api/worlds/dsl/replace', { token: signInAs(f, 'owner'), body: { baseRevision: 1 } })).status).toBe(200);
  });

  it('judges a flag raised while the replace was reading the source against the new map, and closes it when its target is gone', async () => {
    const slow = { ...source, read: async (): Promise<SourceMap> => { await new Promise((r) => setTimeout(r, 40)); return source.read(); } };
    const g = await startFixture({ sources: { dsl: slow } });
    try {
      g.store.commit({ map: editorsMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
      const replacing = replace(g, { baseRevision: 1 });
      await new Promise((r) => setTimeout(r, 10));
      const flagged = await call(g, 'POST', '/api/worlds/dsl/flags', { token: signInAs(g, 'trusted'), body: { target: { kind: 'room', id: 'r-mine' }, note: 'late' } });
      expect((await replacing).status).toBe(200);
      // the flag was raised while the old map was still stored; the commit re-reads the flags under its lock, so this one is closed with the rest
      expect([flagged.status]).toEqual([201]);
      expect(g.flags.read().map((x) => [x.target.id, x.status])).toEqual([['r-mine', 'dismissed']]);
    } finally {
      await g.stop();
    }
  });
});
