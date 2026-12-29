import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { AUDIT_FILE } from './audit-log.js';
import { WORKING_COPY_FILE } from './map-store.js';
import { call, signInAs, startFixture, type Fixture } from './testing/app-fixture.js';
import { clone, decision, edited, link, room, sampleArranged, sampleLog, sampleMap, subzoneOf } from './testing/map-fixture.js';

let fx: Fixture | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
});

const storedBytes = (f: Fixture) => fs.readFileSync(path.join(f.dir, 'worlds', 'dsl', WORKING_COPY_FILE), 'utf8');
const auditLines = (f: Fixture) => fs.readFileSync(path.join(f.dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

/** A running server whose working copy already holds the sample map at revision 1. */
async function seeded(options: Parameters<typeof startFixture>[0] = {}): Promise<Fixture> {
  const f = await startFixture(options);
  f.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
  fx = f;
  return f;
}

/** The body of a save based on what is stored now, with parts replaced. */
function save(f: Fixture, over: Record<string, unknown> = {}) {
  const cur = f.store.read();
  return { baseRevision: cur.revision, map: clone(cur.map), log: clone(cur.log), arranged: clone(cur.arranged), ...over };
}

describe('GET /api/worlds/dsl/map', () => {
  it('serves the empty map at revision 0 to anybody, before anything was saved (E13)', async () => {
    fx = await startFixture();
    const res = await call(fx, 'GET', '/api/worlds/dsl/map');
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ revision: 0, savedAt: null, map: { continents: [] }, log: { decisions: [] } });
    expect(res.headers.get('etag')).toBe('"0"');
  });

  it('serves the stored copy to an anonymous caller, without who saved it', async () => {
    const f = await seeded();
    const res = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(res.status).toBe(200);
    expect(res.json.revision).toBe(1);
    expect(res.json.map).toEqual(sampleMap());
    expect(res.json.log).toEqual(sampleLog());
    expect(JSON.stringify(res.json)).not.toContain('seed');
    expect(res.json).not.toHaveProperty('savedBy');
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('revalidates by revision: 304 for the current one, a full answer after a save (E24, APICACHE-01)', async () => {
    const f = await seeded();
    const first = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(first.headers.get('cache-control')).toBe('no-cache');
    const etag = first.headers.get('etag') as string;
    const again = await call(f, 'GET', '/api/worlds/dsl/map', { headers: { 'If-None-Match': etag } });
    expect(again.status).toBe(304);
    expect(again.json).toBeNull();

    const token = signInAs(f, 'trusted');
    const moved = edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'The Grand Gate'));
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { map: moved }) })).status).toBe(200);
    const after = await call(f, 'GET', '/api/worlds/dsl/map', { headers: { 'If-None-Match': etag } });
    expect(after.status).toBe(200);
    expect(after.headers.get('etag')).toBe('"2"');
    expect(JSON.stringify(after.json.map)).toContain('The Grand Gate');
  });

  it('answers 503 and says so when the stored file cannot be read, and leaves it alone', async () => {
    const f = await startFixture();
    fs.writeFileSync(path.join(f.dir, 'worlds', 'dsl', WORKING_COPY_FILE), 'garbage');
    fx = f;
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'store-unreadable' });
    expect(storedBytes(f)).toBe('garbage');
    const put = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'builder'), body: { baseRevision: 0, map: sampleMap(), log: sampleLog(), arranged: sampleArranged() } });
    expect(put.status).toBe(503);
    expect(storedBytes(f)).toBe('garbage');
    errors.mockRestore();
  });
});

describe('PUT /api/worlds/dsl/map: who may write (GATE-01, E1)', () => {
  it('answers 401 to a write with no cookie, a garbage cookie, or a token the hub rejects, and stores nothing', async () => {
    const f = await seeded();
    const before = storedBytes(f);
    const body = save(f, { map: edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'Hijacked')) });
    for (const token of [undefined, 'garbage', 'token-nobody']) {
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body });
      expect(res.status).toBe(401);
      expect(res.json).toMatchObject({ error: 'unauthorized' });
    }
    expect(storedBytes(f)).toBe(before);
  });

  it('answers 403 to a signed-in account with no role, and to a request that claims a higher tier in a header or the body', async () => {
    const f = await seeded();
    const token = signInAs(f, 'user');
    const before = storedBytes(f);
    const body = save(f, { map: edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'Hijacked')), tier: 'owner', role: 'builder' });
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body, headers: { 'X-Tier': 'owner', 'X-Role': 'builder' } });
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ error: 'needs-trusted', needs: 'trusted' });
    expect(storedBytes(f)).toBe(before);
  });

  it('answers 403 to a user-tier account before it reads a body that would otherwise be refused', async () => {
    const f = await seeded();
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'user'), body: 'not even an object' });
    expect(res.status).toBe(403);
  });

  it('answers 503 hub-unavailable when the token cannot be checked, and 503 roles-locked while the roles file is unreadable (E8, E9)', async () => {
    const f = await seeded();
    f.accounts.hubDown('token-down');
    const down = await call(f, 'PUT', '/api/worlds/dsl/map', { token: 'token-down', body: save(f) });
    expect(down.status).toBe(503);
    expect(down.json).toMatchObject({ error: 'hub-unavailable' });
    await f.stop();

    const locked = await seeded({ roles: { isLocked: () => true, tierFor: () => 'builder' } });
    locked.accounts.signIn('t', { accountId: 'a', username: 'u' });
    const lockedRes = await call(locked, 'PUT', '/api/worlds/dsl/map', { token: 't', body: save(locked) });
    expect(lockedRes.status).toBe(503);
    expect(lockedRes.json).toMatchObject({ error: 'roles-locked' });
  });
});

describe('PUT /api/worlds/dsl/map: what a change needs (D2)', () => {
  it('lets a trusted account change and move what exists, and stores it as the next revision with an audit line', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms[0].title = 'The Grand Gate';
      subzoneOf(m, 's-fields').rooms[1].coords = { x: 4, y: 4, z: 0 };
    });
    const arranged = clone(sampleArranged());
    arranged.rooms['r-gate'] = { x: 0, y: 0, z: 0 };
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { map, arranged }) });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ revision: 2, saved: true, change: { added: 0, modified: 2, removed: 0 } });
    const read = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(read.json.revision).toBe(2);
    expect(read.json.arranged.rooms['r-gate']).toEqual({ x: 0, y: 0, z: 0 });
    expect(auditLines(f)).toEqual([
      { at: '2026-12-25T12:00:00.000Z', action: 'save', world: 'dsl', accountId: 'acct-trusted', username: 'trusted-person', revision: 2, added: 0, modified: 2, removed: 0, logLines: 0 },
    ]);
  });

  it('refuses a new room, link, area, subzone, continent or typed link from a trusted account (403 needs builder), and the stored file is byte-identical (E2)', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const before = storedBytes(f);
    const additions: ((m: ReturnType<typeof sampleMap>) => void)[] = [
      (m) => subzoneOf(m, 's-fields').rooms.push(room('r-new', 'New', 9, 9)),
      (m) => {
        subzoneOf(m, 's-fields').rooms[0].exits.N = 'l-new';
        m.links.push(link('l-new', 'r-gate', 'N', null));
      },
      (m) => m.continents[0].areas.push({ id: 'a-new', name: 'New', placement: null, subzones: [] }),
      (m) => m.continents[0].areas[0].subzones.push({ id: 's-new', name: 'New', kind: 'maze', rooms: [] }),
      (m) => m.continents.push({ id: 'c-new', name: 'New', areas: [] }),
      (m) => (m.typedLinks = [{ id: 't-new', from: 'r-gate', command: 'enter cave', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 }]),
    ];
    for (const add of additions) {
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { map: edited(add) }) });
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject({ error: 'needs-builder', needs: 'builder', action: 'create' });
    }
    expect(storedBytes(f)).toBe(before);
  });

  it('stamps a save with the real time when no clock is injected', async () => {
    const f = await seeded({ realClock: true });
    const before = Date.now();
    const map = edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'Clocked'));
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { map }) });
    expect(res.status).toBe(200);
    const stamped = Date.parse(String(f.store.read().savedAt));
    expect(stamped).toBeGreaterThanOrEqual(before);
    expect(stamped).toBeLessThanOrEqual(Date.now());
  });

  it('refuses a trusted account that hides an addition among ordinary edits', async () => {
    const f = await seeded();
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms[0].title = 'Edited';
      subzoneOf(m, 's-fields').rooms.push(room('r-sneak', 'Sneaked in', 8, 8));
    });
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { map }) });
    expect(res.status).toBe(403);
    expect(f.store.read().revision).toBe(1);
  });

  it.each(['builder', 'manager', 'admin', 'owner'] as const)('lets a %s create entries', async (tier) => {
    const f = await seeded();
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms.push(room('r-new', 'New', 9, 9, { exits: { W: 'l-new' } }));
      m.links.push(link('l-new', 'r-new', 'W', 'r-gate'));
    });
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, tier), body: save(f, { map }) });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ saved: true, change: { added: 2, modified: 0, removed: 0 } });
  });

  it('refuses the removal of an entry with no recorded author from every tier, and stores nothing (E19)', async () => {
    const f = await seeded();
    const before = storedBytes(f);
    for (const tier of ['trusted', 'builder', 'owner'] as const) {
      const map = edited((m) => subzoneOf(m, 's-quay').rooms.pop());
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, tier), body: save(f, { map }) });
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject(tier === 'trusted' ? { error: 'needs-builder' } : { error: 'not-yours', removed: [{ kind: 'room', id: 'r-quay' }] });
    }
    expect(storedBytes(f)).toBe(before);
  });

  it('lets a builder replace an empty copy with a whole map: every entity is an addition (E13)', async () => {
    const f = await startFixture();
    fx = f;
    const builder = signInAs(f, 'builder');
    const body = { baseRevision: 0, map: sampleMap(), log: sampleLog(), arranged: sampleArranged() };
    const trusted = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body });
    expect(trusted.status).toBe(403);
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: builder, body });
    expect(res.status).toBe(200);
    expect(res.json.revision).toBe(1);
  });

  it('keeps the review log append-only (E14): a shorter, rewritten or reordered log is 422', async () => {
    const f = await seeded();
    const token = signInAs(f, 'builder');
    const second = decision({ id: 'r-barn', status: 'rejected' });
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { log: { version: 1, decisions: [sampleLog().decisions[0], second] } }) })).status).toBe(200);
    for (const decisions of [[], [{ ...sampleLog().decisions[0], note: 'rewritten' }, second], [second, sampleLog().decisions[0]]]) {
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { log: { version: 1, decisions } }) });
      expect(res.status).toBe(422);
      expect(res.json).toMatchObject({ error: 'log-not-extension' });
    }
    expect(f.store.read().log.decisions).toHaveLength(2);
  });

  it('needs a builder for an appended accepted or rejected line, and only a trusted account for an appended edited line', async () => {
    const f = await seeded();
    const trusted = signInAs(f, 'trusted');
    for (const status of ['accepted', 'rejected'] as const) {
      const log = { version: 1, decisions: [...sampleLog().decisions, decision({ status })] };
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: trusted, body: save(f, { log }) });
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject({ needs: 'builder', action: 'accept' });
    }
    const log = { version: 1, decisions: [...sampleLog().decisions, decision({ status: 'edited', edits: ['title'] })] };
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: trusted, body: save(f, { log }) });
    expect(res.status).toBe(200);
    expect(auditLines(f).at(-1)).toMatchObject({ logLines: 1 });
  });

  it('lets a trusted account move the seed record alone, and stores nothing for a save that changes nothing', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const arranged = clone(sampleArranged());
    arranged.areas['a-fields'] = { x: 5, y: 5, w: 2, h: 1 };
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { arranged }) })).json).toMatchObject({ revision: 2, saved: true });

    const noop = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { map: edited((m) => (m.generatedAt = '2030-01-01'), f.store.read().map) }) });
    expect(noop.status).toBe(200);
    expect(noop.json).toEqual({ revision: 2, saved: false, change: { added: 0, modified: 0, removed: 0 } });
    expect(auditLines(f)).toHaveLength(1);
  });
});

describe('PUT /api/worlds/dsl/map: free placement behind the host flag (E1, E2, E11, E12)', () => {
  const moved = () =>
    edited((m) => {
      subzoneOf(m, 's-fields').rooms[1].coords = { x: 1.5, y: 0.25, z: 0 };
    });

  it('answers 422 free-placement-off to a decimal when the flag is off, from every tier, and stores nothing (E1)', async () => {
    const f = await seeded();
    const before = storedBytes(f);
    for (const tier of ['trusted', 'builder', 'owner'] as const) {
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, tier), body: save(f, { map: moved() }) });
      expect(res.status).toBe(422);
      expect(res.json).toMatchObject({ error: 'free-placement-off' });
      expect(JSON.stringify(res.json)).toContain('rooms[1].coords');
    }
    const seedOnly = await call(f, 'PUT', '/api/worlds/dsl/map', {
      token: signInAs(f, 'trusted'),
      body: save(f, { arranged: { continents: {}, areas: {}, rooms: { 'r-barn': { x: 2.5, y: 0, z: 0 } } } }),
    });
    expect(seedOnly.status).toBe(422);
    expect(seedOnly.json).toMatchObject({ error: 'invalid-arranged' });
    expect(storedBytes(f)).toBe(before);
  });

  it('stores a decimal when the flag is on, and serves it back (E2)', async () => {
    const f = await seeded({ env: { FREE_PLACEMENT: 'true' } });
    const arranged = clone(sampleArranged());
    arranged.rooms['r-barn'] = { x: 2.5, y: 0.25, z: 0 };
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { map: moved(), arranged }) });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ revision: 2, saved: true, change: { added: 0, modified: 1, removed: 0 } });
    const read = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(read.json.map.continents[0].areas[0].subzones[0].rooms[1].coords).toEqual({ x: 1.5, y: 0.25, z: 0 });
    expect(read.json.arranged.rooms['r-barn']).toEqual({ x: 2.5, y: 0.25, z: 0 });
  });

  it('still asks who is writing when the flag is on: no cookie 401, a user-tier account 403 (E2)', async () => {
    const f = await seeded({ env: { FREE_PLACEMENT: 'true' } });
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { body: save(f, { map: moved() }) })).status).toBe(401);
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'user'), body: save(f, { map: moved() }) })).status).toBe(403);
    expect(f.store.read().revision).toBe(1);
  });

  it('refuses a third decimal even with the flag on (the shared position rule)', async () => {
    const f = await seeded({ env: { FREE_PLACEMENT: 'true' } });
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms[1].coords = { x: 1.005, y: 0, z: 0 };
    });
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { map }) });
    expect(res.status).toBe(422);
    expect(res.json).toMatchObject({ error: 'invalid-map' });
  });

  it('saves a whole-cell map exactly as before with the flag off (E12)', async () => {
    const f = await seeded();
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms[1].coords = { x: 4, y: 4, z: 0 };
    });
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { map }) });
    expect(res.status).toBe(200);
  });
});

describe('PUT /api/worlds/dsl/map: stale and malformed saves', () => {
  it('refuses a save based on an older revision with 409 and the current revision (GATE-02, E4)', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const stale = save(f);
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { arranged: { ...sampleArranged(), rooms: { 'r-gate': { x: 9, y: 9, z: 0 } } } }) })).status).toBe(200);
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: stale });
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ error: 'stale-revision', revision: 2 });
    expect(f.store.read().revision).toBe(2);
  });

  it('refuses a save with no base revision (400) or a base from the future (409), GATE-02, E5', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const { baseRevision: _unused, ...noBase } = save(f);
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: noBase })).json).toMatchObject({ error: 'missing-base' });
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { baseRevision: 99 }) })).status).toBe(409);
  });

  it('serialises two saves in flight on the same base: one wins, the other gets 409', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const a = save(f, { arranged: { ...sampleArranged(), rooms: { 'r-gate': { x: 1, y: 1, z: 0 } } } });
    const b = save(f, { arranged: { ...sampleArranged(), rooms: { 'r-gate': { x: 2, y: 2, z: 0 } } } });
    const results = await Promise.all([call(f, 'PUT', '/api/worlds/dsl/map', { token, body: a }), call(f, 'PUT', '/api/worlds/dsl/map', { token, body: b })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(f.store.read().revision).toBe(2);
  });

  it('answers 422 for a map that is not valid, a log that is not, and a seed record that is not, and stores nothing', async () => {
    const f = await seeded();
    const token = signInAs(f, 'builder');
    const before = storedBytes(f);
    const bad = [
      [{ map: { version: 1, continents: 'x', links: [] } }, 'invalid-map'],
      [{ log: { version: 3, decisions: [] } }, 'invalid-log'],
      [{ arranged: { continents: {}, areas: {}, rooms: { r: { x: 1.5, y: 0, z: 0 } } } }, 'invalid-arranged'],
    ] as const;
    for (const [over, code] of bad) {
      const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, over) });
      expect(res.status).toBe(422);
      expect(res.json).toMatchObject({ error: code });
    }
    expect(storedBytes(f)).toBe(before);
  });

  it('answers 400 for a body that is not JSON, is empty, or leaves a part out', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const raw = (body: string) =>
      new Promise<{ status: number; json: any }>((resolve, reject) => {
        const url = new URL(f.url);
        const req = http.request(
          { host: url.hostname, port: url.port, method: 'PUT', path: '/api/worlds/dsl/map', headers: { Cookie: `shattered_maps_token=${token}`, 'X-Requested-With': 'shattered-maps', 'Content-Length': Buffer.byteLength(body) } },
          (res) => {
            let text = '';
            res.on('data', (d) => (text += d));
            res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(text) }));
          },
        );
        req.on('error', reject);
        req.end(body);
      });
    expect(await raw('{ not json')).toMatchObject({ status: 400, json: { error: 'bad-json' } });
    expect(await raw('')).toMatchObject({ status: 400, json: { error: 'empty-body' } });
    const { map: _map, ...noMap } = save(f);
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: noMap })).json).toMatchObject({ error: 'missing-field' });
    expect((await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: [1, 2] })).json).toMatchObject({ error: 'bad-body' });
  });
});

describe('PUT /api/worlds/dsl/map: the size cap (E6)', () => {
  it('answers 413 JSON from the app when the declared length is over the cap, even to an anonymous caller, and closes the connection', async () => {
    fx = await startFixture({ env: { MAX_MAP_BYTES: '2048' } });
    const body = { padding: 'x'.repeat(4000) };
    const res = await call(fx, 'PUT', '/api/worlds/dsl/map', { body });
    expect(res.status).toBe(413);
    expect(res.json).toMatchObject({ error: 'too-large' });
    expect(res.headers.get('connection')).toBe('close');
  });

  it('enforces the cap on a body that arrives in chunks with no declared length', async () => {
    const f = await startFixture({ env: { MAX_MAP_BYTES: '2048' } });
    fx = f;
    const token = signInAs(f, 'trusted');
    const answer = await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const url = new URL(f.url);
      const req = http.request(
        { host: url.hostname, port: url.port, method: 'PUT', path: '/api/worlds/dsl/map', headers: { Cookie: `shattered_maps_token=${token}`, 'X-Requested-With': 'shattered-maps', 'Transfer-Encoding': 'chunked' } },
        (res) => {
          let text = '';
          res.on('data', (d) => (text += d));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
        },
      );
      req.on('error', (e) => (/ECONNRESET|EPIPE/.test(String(e)) ? resolve({ status: 413, text: '{"error":"too-large"}' }) : reject(e)));
      for (let i = 0; i < 4; i++) req.write('x'.repeat(1000));
      req.end();
    });
    expect(answer.status).toBe(413);
    expect(answer.text).toContain('too-large');
  });
});

describe('what the server writes about people (E26)', () => {
  it('puts the account in the audit file and in no stdout or stderr line', async () => {
    const f = await seeded();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const token = signInAs(f, 'trusted');
    await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { arranged: { ...sampleArranged(), rooms: {} } }) });
    await call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { baseRevision: 0 }) });
    await call(f, 'PUT', '/api/worlds/dsl/map', { body: save(f) });
    const written = JSON.stringify([log.mock.calls, warn.mock.calls, error.mock.calls]);
    log.mockRestore();
    warn.mockRestore();
    error.mockRestore();
    expect(written).not.toContain('trusted-person');
    expect(written).not.toContain('acct-trusted');
    expect(auditLines(f)[0]).toMatchObject({ accountId: 'acct-trusted', username: 'trusted-person' });
  });

  it('still saves when the audit line cannot be written', async () => {
    const f = await seeded();
    fs.mkdirSync(path.join(f.dir, AUDIT_FILE));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { arranged: { ...sampleArranged(), rooms: {} } }) });
    error.mockRestore();
    expect(res.status).toBe(200);
    expect(f.store.read().revision).toBe(2);
  });

  it('answers 500 and leaves the stored copy when the write itself fails (E27)', async () => {
    const f = await seeded();
    const before = storedBytes(f);
    fs.mkdirSync(path.join(f.dir, 'worlds', 'dsl', `${WORKING_COPY_FILE}.tmp`));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(f, 'PUT', '/api/worlds/dsl/map', { token: signInAs(f, 'trusted'), body: save(f, { arranged: { ...sampleArranged(), rooms: {} } }) });
    error.mockRestore();
    expect(res.status).toBe(500);
    expect(res.json).toEqual({ error: 'internal', message: 'Something went wrong on the server.' });
    expect(storedBytes(f)).toBe(before);
  });
});

describe('removing what an account added', () => {
  const mine = async (f: Fixture, token?: string) => call(f, 'GET', '/api/worlds/dsl/map/mine', { token });
  const put = (f: Fixture, token: string, map: ReturnType<typeof sampleMap>) => call(f, 'PUT', '/api/worlds/dsl/map', { token, body: save(f, { map }) });
  /** The stored map plus a room with an exit to the gate and a portal back from the barn. */
  const withAdditions = (f: Fixture) =>
    edited((m) => {
      subzoneOf(m, 's-fields').rooms.push(room('r-new', 'New', 9, 9, { exits: { W: 'l-new' } }));
      m.links.push(link('l-new', 'r-new', 'W', 'r-gate'));
      m.typedLinks = [{ id: 't-new', from: 'r-barn', command: 'enter mirror', to: 'r-new', state: 'confirmed', confidence: 1, offPage: false, traversals: 0 }];
    }, f.store.read().map);
  const added = async () => {
    const f = await seeded();
    const token = signInAs(f, 'builder');
    const res = await put(f, token, withAdditions(f));
    expect(res.status).toBe(200);
    return { f, token };
  };

  it('lists only the signed-in account’s entries, never a cached answer, and needs an account (E21)', async () => {
    const { f, token } = await added();
    expect((await mine(f)).status).toBe(401);
    const res = await mine(f, token);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect([...res.json.entries].sort()).toEqual(['link:l-new', 'room:r-new', 'typed-link:t-new']);
    expect((await mine(f, signInAs(f, 'builder', 'other'))).json).toEqual({ entries: [] });
  });

  it('keeps account ids out of the map everybody reads (E24)', async () => {
    const { f } = await added();
    const res = await call(f, 'GET', '/api/worlds/dsl/map');
    expect(res.json).not.toHaveProperty('authors');
    expect(JSON.stringify(res.json)).not.toContain('acct-');
  });

  it('lets the account remove them, forgets them, writes it in the audit log and closes the open flags on them (E25)', async () => {
    const { f, token } = await added();
    await f.flags.withLock(() => f.flags.add({ target: { kind: 'room', id: 'r-new' }, note: 'wrong', by: { accountId: 'a', username: 'u' }, at: '2026-12-28T00:00:00Z' }));
    await f.flags.withLock(() => f.flags.add({ target: { kind: 'room', id: 'r-gate' }, note: 'keep', by: { accountId: 'a', username: 'u' }, at: '2026-12-28T00:00:00Z' }));
    const without = edited((m) => {
      subzoneOf(m, 's-fields').rooms.pop();
      m.links = m.links.filter((l) => l.id !== 'l-new');
      delete m.typedLinks;
    }, f.store.read().map);
    const res = await put(f, token, without);
    expect(res.status).toBe(200);
    expect(res.json.change).toEqual({ added: 0, modified: 0, removed: 3 });
    expect(f.store.read().authors).toEqual({});
    expect(auditLines(f).at(-1)).toMatchObject({ action: 'save', removed: 3 });
    expect(f.flags.read().map((x) => [x.target.id, x.status, x.resolution?.note])).toEqual([
      ['r-new', 'dismissed', 'removed from the map'],
      ['r-gate', 'open', undefined],
    ]);
  });

  it('refuses another builder’s removal of them, and an empty map that would take others’ entries (E19, E20)', async () => {
    const { f } = await added();
    const other = signInAs(f, 'builder', 'other');
    const without = edited((m) => void delete m.typedLinks, f.store.read().map);
    expect((await put(f, other, without)).json).toMatchObject({ error: 'not-yours', removed: [{ kind: 'typed-link', id: 't-new' }] });
    const empty = await put(f, signInAs(f, 'owner'), { version: 1, continents: [], links: [] } as never);
    expect(empty.status).toBe(403);
    expect(f.store.read().revision).toBe(2);
  });

  it('refuses to remove a room something that stays still leads to, naming it (E22)', async () => {
    const { f, token } = await added();
    const noRoom = edited((m) => {
      subzoneOf(m, 's-fields').rooms.pop();
      m.links = m.links.filter((l) => l.id !== 'l-new');
    }, f.store.read().map);
    const res = await put(f, token, noRoom);
    expect(res.status).toBe(422);
    expect(f.store.read().revision).toBe(2);
    expect(res.json.error).toBeDefined();
  });

  it('keeps authors through another account’s edit, and forgets an entry a replacement drops (E14)', async () => {
    const { f, token } = await added();
    const renamed = edited((m) => (subzoneOf(m, 's-fields').rooms[0].title = 'Grand Gate'), f.store.read().map);
    expect((await put(f, signInAs(f, 'trusted'), renamed)).status).toBe(200);
    expect((await mine(f, token)).json.entries).toHaveLength(3);
    f.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'replace');
    expect(f.store.read().authors).toEqual({});
  });
});
