import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

import { AUDIT_FILE } from './audit-log.js';
import { FLAGS_FILE, MAX_OPEN, MAX_OPEN_PER_ACCOUNT, type Flag } from './flag-store.js';
import { MAX_FLAG_BODY_BYTES } from './flag-routes.js';
import { call, signInAs, startFixture, type Fixture } from './testing/app-fixture.js';
import { edited, link, sampleArranged, sampleLog, sampleMap, subzoneOf } from './testing/map-fixture.js';

let fx: Fixture | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
});

async function seeded(options: Parameters<typeof startFixture>[0] = {}): Promise<Fixture> {
  const f = await startFixture(options);
  f.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
  fx = f;
  return f;
}

const roomFlag = { target: { kind: 'room', id: 'r-gate' }, note: 'The east exit looks wrong' };
const flagFile = (f: Fixture) => path.join(f.dir, 'worlds', 'dsl', FLAGS_FILE);
const stored = (f: Fixture): Flag[] => (fs.existsSync(flagFile(f)) ? JSON.parse(fs.readFileSync(flagFile(f), 'utf8')).flags : []);
const auditLines = (f: Fixture) => fs.readFileSync(path.join(f.dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

function seedFlags(f: Fixture, count: number, by: { accountId: string; username: string }, status: Flag['status'] = 'open') {
  const flags: Flag[] = Array.from({ length: count }, (_, i) => ({ id: `f-seed${by.accountId}${i}`, target: { kind: 'room', id: 'r-gate' }, note: 'seeded', by, at: 't', status }));
  fs.writeFileSync(flagFile(f), JSON.stringify({ version: 1, flags: [...stored(f), ...flags] }));
}

describe('POST /api/worlds/dsl/flags', () => {
  it('lets a trusted account flag a room, answers 201 without any account id, and stores one open flag with an audit line', async () => {
    const f = await seeded();
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'trusted'), body: roomFlag });
    expect(res.status).toBe(201);
    expect(res.json.flag).toMatchObject({ target: roomFlag.target, note: roomFlag.note, by: 'trusted-person', status: 'open', mine: true, at: '2026-12-25T12:00:00.000Z' });
    expect(JSON.stringify(res.json)).not.toContain('acct-trusted');
    expect(stored(f)).toHaveLength(1);
    expect(auditLines(f)).toEqual([{ at: '2026-12-25T12:00:00.000Z', action: 'flag', world: 'dsl', accountId: 'acct-trusted', username: 'trusted-person', flag: res.json.flag.id, target: 'room' }]);
  });

  it('flags a link, and a typed link counts as a link', async () => {
    const f = await seeded();
    const typed = edited((m) => {
      m.typedLinks = [{ id: 't-cave', from: 'r-gate', command: 'enter cave', to: null, state: 'unknown-target', confidence: 0, offPage: false, traversals: 0 }];
    });
    f.store.commit({ map: typed, log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const token = signInAs(f, 'trusted');
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: { target: { kind: 'link', id: 'l1' }, note: 'wrong' } })).status).toBe(201);
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: { target: { kind: 'link', id: 't-cave' }, note: 'wrong' } })).status).toBe(201);
  });

  it('trims the note, and accepts one of exactly 500 characters', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const padded = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: { ...roomFlag, note: '  spaced out  ' } });
    expect(padded.json.flag.note).toBe('spaced out');
    const exact = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: { ...roomFlag, note: 'x'.repeat(500) } });
    expect(exact.status).toBe(201);
  });

  it('refuses a note over 500 characters, an empty one, one that is not text, and a target that is not in the map (E16), storing nothing', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    const cases: [unknown, number, string][] = [
      [{ ...roomFlag, note: 'x'.repeat(501) }, 422, 'note-too-long'],
      [{ ...roomFlag, note: '   ' }, 422, 'invalid-flag'],
      [{ ...roomFlag, note: 7 }, 422, 'invalid-flag'],
      [{ target: { kind: 'room', id: 'r-nowhere' }, note: 'x' }, 422, 'unknown-target'],
      [{ target: { kind: 'link', id: 'r-gate' }, note: 'x' }, 422, 'unknown-target'],
      [{ target: { kind: 'room', id: 'l1' }, note: 'x' }, 422, 'unknown-target'],
      [{ target: { kind: 'area', id: 'a-fields' }, note: 'x' }, 422, 'invalid-flag'],
      [{ target: { kind: 'room', id: '' }, note: 'x' }, 422, 'invalid-flag'],
      [{ target: { kind: 'room', id: 'r'.repeat(300) }, note: 'x' }, 422, 'invalid-flag'],
      [{ note: 'x' }, 400, 'bad-flag'],
      [['not', 'an', 'object'], 400, 'bad-flag'],
    ];
    for (const [body, status, code] of cases) {
      const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body });
      expect([res.status, res.json.error]).toEqual([status, code]);
    }
    expect(stored(f)).toEqual([]);
  });

  it('refuses the 101st open flag of one account (E16), while another account can still flag', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    seedFlags(f, MAX_OPEN_PER_ACCOUNT, { accountId: 'acct-trusted', username: 'trusted-person' });
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: roomFlag });
    expect(res.status).toBe(422);
    expect(res.json.error).toBe('too-many-flags');
    expect(stored(f)).toHaveLength(MAX_OPEN_PER_ACCOUNT);
    const other = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'builder'), body: roomFlag });
    expect(other.status).toBe(201);
  });

  it('counts only open flags toward the cap: closed ones free the room', async () => {
    const f = await seeded();
    seedFlags(f, MAX_OPEN_PER_ACCOUNT, { accountId: 'acct-trusted', username: 'trusted-person' }, 'resolved');
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'trusted'), body: roomFlag });
    expect(res.status).toBe(201);
  });

  it('refuses a flag when the whole queue is full', async () => {
    const f = await seeded();
    for (let i = 0; i < MAX_OPEN / 100; i++) seedFlags(f, 100, { accountId: `acct-fill-${i}`, username: `fill-${i}` });
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'trusted'), body: roomFlag });
    expect(res.status).toBe(422);
    expect(res.json.error).toBe('queue-full');
  });

  it('answers 401 to nobody, 403 below trusted, 503 when the hub or the roles file is down (E17)', async () => {
    const f = await seeded();
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { body: roomFlag })).status).toBe(401);
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { token: 'garbage', body: roomFlag })).status).toBe(401);
    const denied = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'user'), body: roomFlag });
    expect(denied.status).toBe(403);
    expect(denied.json).toMatchObject({ error: 'needs-trusted', needs: 'trusted' });
    f.accounts.signIn('token-down', { accountId: 'a', username: 'u' });
    f.accounts.hubDown('token-down');
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { token: 'token-down', body: roomFlag })).status).toBe(503);
    expect(stored(f)).toEqual([]);
    await f.stop();

    const locked = await seeded({ roles: { isLocked: () => true, tierFor: () => 'builder' } });
    locked.accounts.signIn('t', { accountId: 'a', username: 'u' });
    const lockedRes = await call(locked, 'POST', '/api/worlds/dsl/flags', { token: 't', body: roomFlag });
    expect([lockedRes.status, lockedRes.json.error]).toEqual([503, 'roles-locked']);
  });

  it('refuses a post from another site or without the editor header, and an oversize body (E7, GATE-03)', async () => {
    const f = await seeded();
    const token = signInAs(f, 'trusted');
    expect((await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: roomFlag, noRequestedWith: true })).status).toBe(403);
    const foreign = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: roomFlag, headers: { Origin: 'https://elsewhere.example.test' } });
    expect([foreign.status, foreign.json.error]).toEqual([403, 'cross-site']);
    // a raw request: the answer comes before the body is read, so the socket must be closed by the server and not left to a client pool
    const big = await new Promise<number>((resolve, reject) => {
      const url = new URL(f.url);
      const req = http.request(
        { host: url.hostname, port: url.port, method: 'POST', path: '/api/worlds/dsl/flags', agent: false, headers: { Cookie: `shattered_maps_token=${token}`, 'X-Requested-With': 'shattered-maps', 'Content-Type': 'application/json', 'Content-Length': String(MAX_FLAG_BODY_BYTES + 1) } },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', (e) => (/ECONNRESET|EPIPE/.test(String(e)) ? resolve(413) : reject(e)));
      req.end('x'.repeat(MAX_FLAG_BODY_BYTES + 1));
    });
    expect(big).toBe(413);
    expect(stored(f)).toEqual([]);
  });

  it('answers 503 and does not touch a flags file it cannot read', async () => {
    const f = await seeded();
    fs.writeFileSync(flagFile(f), 'damaged');
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'trusted'), body: roomFlag });
    error.mockRestore();
    expect([res.status, res.json.error]).toEqual([503, 'flags-unreadable']);
    expect(fs.readFileSync(flagFile(f), 'utf8')).toBe('damaged');
  });
});

describe('GET /api/worlds/dsl/flags', () => {
  async function twoPeople(f: Fixture) {
    const trusted = signInAs(f, 'trusted');
    const builder = signInAs(f, 'builder');
    const other = signInAs(f, 'trusted', 'second');
    await call(f, 'POST', '/api/worlds/dsl/flags', { token: trusted, body: roomFlag });
    await call(f, 'POST', '/api/worlds/dsl/flags', { token: other, body: { target: { kind: 'link', id: 'l1' }, note: 'one way only' } });
    return { trusted, builder, other };
  }

  it('answers 401 to nobody and 403 below trusted (E17)', async () => {
    const f = await seeded();
    expect((await call(f, 'GET', '/api/worlds/dsl/flags')).status).toBe(401);
    expect((await call(f, 'GET', '/api/worlds/dsl/flags', { token: signInAs(f, 'user') })).status).toBe(403);
  });

  it('shows a trusted account only its own flags, and a builder the whole queue (E17)', async () => {
    const f = await seeded();
    const { trusted, builder } = await twoPeople(f);
    const own = await call(f, 'GET', '/api/worlds/dsl/flags', { token: trusted });
    expect(own.status).toBe(200);
    expect(own.json.canReview).toBe(false);
    expect(own.json.flags.map((x: { by: string }) => x.by)).toEqual(['trusted-person']);
    expect(own.json.flags[0].mine).toBe(true);
    const all = await call(f, 'GET', '/api/worlds/dsl/flags', { token: builder });
    expect(all.json.canReview).toBe(true);
    expect(all.json.flags.map((x: { by: string }) => x.by).sort()).toEqual(['second-person', 'trusted-person']);
    expect(all.json.flags.filter((x: { mine: boolean }) => x.mine)).toHaveLength(0);
    expect(JSON.stringify(all.json)).not.toMatch(/acct-/);
  });

  it('filters by status, defaulting to open', async () => {
    const f = await seeded();
    const { builder } = await twoPeople(f);
    const first = (await call(f, 'GET', '/api/worlds/dsl/flags', { token: builder })).json.flags[0];
    await call(f, 'POST', `/api/worlds/dsl/flags/${first.id}/resolve`, { token: builder, body: { status: 'dismissed' } });
    const status = async (q: string) => (await call(f, 'GET', `/api/worlds/dsl/flags${q}`, { token: builder })).json.flags.length;
    expect([await status(''), await status('?status=open'), await status('?status=dismissed'), await status('?status=resolved'), await status('?status=all')]).toEqual([1, 1, 1, 0, 2]);
    const bad = await call(f, 'GET', '/api/worlds/dsl/flags?status=whatever', { token: builder });
    expect([bad.status, bad.json.error]).toEqual([400, 'bad-status']);
  });

  it('answers 503 when the hub does not answer', async () => {
    const f = await seeded();
    f.accounts.signIn('token-down', { accountId: 'a', username: 'u' });
    f.accounts.hubDown('token-down');
    expect((await call(f, 'GET', '/api/worlds/dsl/flags', { token: 'token-down' })).status).toBe(503);
  });
});

describe('POST /api/worlds/dsl/flags/:id/resolve', () => {
  async function oneFlag(f: Fixture) {
    const trusted = signInAs(f, 'trusted');
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: trusted, body: roomFlag });
    return { id: res.json.flag.id as string, trusted };
  }

  it('lets a builder resolve a flag with a note, and records who and when, with an audit line', async () => {
    const f = await seeded();
    const { id } = await oneFlag(f);
    const res = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: signInAs(f, 'builder'), body: { status: 'resolved', note: 'moved the exit' } });
    expect(res.status).toBe(200);
    expect(res.json.flag).toMatchObject({ id, status: 'resolved', resolution: { by: 'builder-person', at: '2026-12-25T12:00:00.000Z', note: 'moved the exit' } });
    expect(stored(f)[0].resolution?.by.accountId).toBe('acct-builder');
    expect(auditLines(f).at(-1)).toMatchObject({ action: 'flag-resolve', accountId: 'acct-builder', flag: id, outcome: 'resolved' });
  });

  it('lets any tier above builder dismiss, and the note is optional', async () => {
    const f = await seeded();
    const { id } = await oneFlag(f);
    const res = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: signInAs(f, 'owner'), body: { status: 'dismissed' } });
    expect(res.status).toBe(200);
    expect(res.json.flag.resolution.note).toBe('');
  });

  it('refuses a trusted account (even for its own flag), nobody, and a user (E17)', async () => {
    const f = await seeded();
    const { id, trusted } = await oneFlag(f);
    const own = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: trusted, body: { status: 'resolved' } });
    expect([own.status, own.json.error]).toEqual([403, 'needs-builder']);
    expect((await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { body: { status: 'resolved' } })).status).toBe(401);
    expect((await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: signInAs(f, 'user'), body: { status: 'resolved' } })).status).toBe(403);
    expect(stored(f)[0].status).toBe('open');
  });

  it('answers 404 for an unknown id and 409 for a flag that is already closed', async () => {
    const f = await seeded();
    const { id } = await oneFlag(f);
    const builder = signInAs(f, 'builder');
    const missing = await call(f, 'POST', '/api/worlds/dsl/flags/f-nothing/resolve', { token: builder, body: { status: 'resolved' } });
    expect([missing.status, missing.json.error]).toEqual([404, 'no-such-flag']);
    await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: builder, body: { status: 'resolved' } });
    const again = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: builder, body: { status: 'dismissed' } });
    expect([again.status, again.json.error]).toEqual([409, 'already-closed']);
    expect(stored(f)[0].status).toBe('resolved');
  });

  it('refuses a status that is not resolved or dismissed, and a note that is too long or not text', async () => {
    const f = await seeded();
    const { id } = await oneFlag(f);
    const builder = signInAs(f, 'builder');
    for (const [body, error] of [
      [{ status: 'open' }, 'invalid-resolution'],
      [{}, 'invalid-resolution'],
      [['resolved'], 'invalid-resolution'],
      [{ status: 'resolved', note: 'x'.repeat(501) }, 'note-too-long'],
      [{ status: 'resolved', note: 5 }, 'invalid-flag'],
    ] as const) {
      const res = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: builder, body });
      expect([res.status, res.json.error]).toEqual([422, error]);
    }
    expect(stored(f)[0].status).toBe('open');
  });

  it('refuses a post from another site (GATE-03)', async () => {
    const f = await seeded();
    const { id } = await oneFlag(f);
    const res = await call(f, 'POST', `/api/worlds/dsl/flags/${id}/resolve`, { token: signInAs(f, 'builder'), body: { status: 'resolved' }, noRequestedWith: true });
    expect(res.status).toBe(403);
    expect(stored(f)[0].status).toBe('open');
  });
});

describe('what flags write about people (E26)', () => {
  it('puts accounts in flags.json and the audit file, and in no stdout or stderr line', async () => {
    const f = await seeded();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const token = signInAs(f, 'trusted');
    const made = await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: roomFlag });
    await call(f, 'POST', '/api/worlds/dsl/flags', { token, body: { ...roomFlag, note: 'x'.repeat(501) } });
    await call(f, 'POST', `/api/worlds/dsl/flags/${made.json.flag.id}/resolve`, { token: signInAs(f, 'builder'), body: { status: 'resolved' } });
    const written = JSON.stringify([log.mock.calls, warn.mock.calls, error.mock.calls]);
    log.mockRestore();
    warn.mockRestore();
    error.mockRestore();
    expect(written).not.toMatch(/trusted-person|builder-person|acct-/);
    expect(JSON.stringify(stored(f))).toContain('trusted-person');
  });

  it('still stores the flag when the audit line cannot be written', async () => {
    const f = await seeded();
    fs.mkdirSync(path.join(f.dir, AUDIT_FILE));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: signInAs(f, 'trusted'), body: roomFlag });
    error.mockRestore();
    expect(res.status).toBe(201);
    expect(stored(f)).toHaveLength(1);
  });
});

describe('flags and the map together', () => {
  it('lets a flag stay when the map it points at changes, and a new room can be flagged at once', async () => {
    const f = await seeded();
    const trusted = signInAs(f, 'trusted');
    await call(f, 'POST', '/api/worlds/dsl/flags', { token: trusted, body: roomFlag });
    const map = edited((m) => {
      subzoneOf(m, 's-fields').rooms.push({ id: 'r-new', title: 'New', exits: { W: 'l-new' }, coords: { x: 9, y: 9, z: 0 }, sources: [{ kind: 'azah', ref: 'r-new', credit: 'Test Author', date: '2026-10-01' }] });
      m.links.push(link('l-new', 'r-new', 'W', 'r-gate'));
    });
    f.store.commit({ map, log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const res = await call(f, 'POST', '/api/worlds/dsl/flags', { token: trusted, body: { target: { kind: 'room', id: 'r-new' }, note: 'new one' } });
    expect(res.status).toBe(201);
    expect(stored(f)).toHaveLength(2);
  });
});
