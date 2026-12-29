import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AUDIT_FILE } from './audit-log.js';
import { DECISIONS_FILE } from './submissions.js';
import { call, signInAs, startFixture, type Fixture, type FixtureOptions } from './testing/app-fixture.js';
import { sampleArranged, sampleLog, sampleMap } from './testing/map-fixture.js';

const ID = '0123456789abcdef0123456789abcdef';
const SECOND = 'fedcba9876543210fedcba9876543210';
const BASE = `/api/worlds/dsl/submissions`;

let fx: Fixture | undefined;
let box: string;
beforeEach(() => {
  box = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-submissions-'));
  fs.mkdirSync(path.join(box, 'inbox'));
});
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
  fs.rmSync(box, { recursive: true, force: true });
});

async function seeded(options: FixtureOptions = {}): Promise<Fixture> {
  const f = await startFixture({ env: { MAPS_SUBMISSIONS_DIR: box }, ...options });
  f.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
  fx = f;
  return f;
}

const submission = (over: Record<string, unknown> = {}) => ({
  format: 'map-submission/1',
  world: 'dsl',
  rooms: [{ id: 'mine-mill', title: 'The Mill', place: { continent: 'Greenmarch', area: 'Fields', subzone: 'Open fields' }, exits: { S: 'r-gate' } }],
  portals: [{ from: 'r-gate', command: 'enter race', to: 'r-quay' }],
  routes: [{ id: 'rt-1', name: 'To the quay', rooms: ['r-gate', 'r-quay'], waypoints: [], areaIds: [] }],
  ...over,
});

const inbox = (name: string) => path.join(box, 'inbox', name);
const put = (id: string, body = submission(), createdAt = '2026-12-28T00:00:00Z') => fs.writeFileSync(inbox(`${id}.json`), JSON.stringify({ id, submitter: 'abc123', createdAt, submission: body }));
const outcome = (id: string) => JSON.parse(fs.readFileSync(path.join(box, 'outbox', `${id}.json`), 'utf8'));
const decide = (f: Fixture, id: string, body: Record<string, unknown>, token = signInAs(f, 'builder')) => call(f, 'POST', `${BASE}/${id}/decide`, { token, body });
const all = ['room:mine-mill', 'portal:0', 'route:rt-1'];

describe('the review queue', () => {
  it('lists this world’s waiting submissions oldest first, with what cannot be read named', async () => {
    const f = await seeded();
    put(SECOND, submission(), '2026-12-28T02:00:00Z');
    put(ID, submission(), '2026-12-28T01:00:00Z');
    put('a'.repeat(32), submission({ world: 'sandbox' }));
    fs.writeFileSync(inbox('notes.json'), '{}');
    fs.writeFileSync(inbox(`${'b'.repeat(32)}.json`), '{"id":"b');
    fs.writeFileSync(inbox(`${'c'.repeat(32)}.json`), JSON.stringify({ id: ID, submitter: 'x', createdAt: 'y', submission: submission() }));
    fs.writeFileSync(inbox(`${'d'.repeat(32)}.json`), 'x'.repeat(300 * 1024));
    fs.writeFileSync(inbox(`${'e'.repeat(32)}.json`), JSON.stringify({ id: 'e'.repeat(32), submitter: 'x', createdAt: 'y', submission: { format: 'other' } }));

    const res = await call(f, 'GET', BASE, { token: signInAs(f, 'builder') });

    expect(res.status).toBe(200);
    expect(res.json.submissions.map((s: { id: string }) => s.id)).toEqual([ID, SECOND]);
    expect(res.json.submissions[0].submission.rooms[0].title).toBe('The Mill');
    expect(res.json).toMatchObject({ revision: 1, routes: [] });
    expect(res.json.unreadable).toHaveLength(5);
  });

  it('is empty before the job has ever run', async () => {
    const f = await seeded();
    fs.rmSync(path.join(box, 'inbox'), { recursive: true });
    expect((await call(f, 'GET', BASE, { token: signInAs(f, 'builder') })).json.submissions).toEqual([]);
  });

  it('answers 503 when the folder cannot be listed', async () => {
    const f = await seeded();
    fs.rmSync(path.join(box, 'inbox'), { recursive: true });
    fs.writeFileSync(path.join(box, 'inbox'), 'a file, not a folder');
    expect((await call(f, 'GET', BASE, { token: signInAs(f, 'builder') })).status).toBe(503);
  });

  it('does not exist without a submissions folder', async () => {
    const f = await seeded({ env: {} });
    const token = signInAs(f, 'builder');
    expect((await call(f, 'GET', BASE, { token })).json.error).toBe('no-submissions');
    expect((await decide(f, ID, { baseRevision: 1, accept: all }, token)).status).toBe(404);
  });

  it('is for builders only', async () => {
    const f = await seeded();
    put(ID);
    expect((await call(f, 'GET', BASE)).status).toBe(401);
    const trusted = signInAs(f, 'trusted');
    expect((await call(f, 'GET', BASE, { token: trusted })).status).toBe(403);
    expect((await decide(f, ID, { baseRevision: 1, accept: all }, trusted)).status).toBe(403);
    expect(f.store.read().revision).toBe(1);
  });

  it('answers 503 while the roles file cannot be read', async () => {
    const f = await seeded({ roles: { isLocked: () => true, tierFor: () => 'builder' as const } });
    f.accounts.signIn('t', { accountId: 'a', username: 'a' });
    expect((await call(f, 'GET', BASE, { token: 't' })).status).toBe(503);
  });
});

describe('deciding', () => {
  it('puts the accepted items into the map as the reviewer’s, answers the sender and stops offering it', async () => {
    const f = await seeded();
    put(ID);

    const res = await decide(f, ID, { baseRevision: 1, accept: all, edits: { 'room:mine-mill': { title: 'The Old Mill' } }, reason: '' });

    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ status: 'accepted', revision: 2 });
    const copy = f.store.read();
    expect(copy.map.typedLinks).toHaveLength(1);
    expect(JSON.stringify(copy.map)).toContain('The Old Mill');
    expect(copy.routes.map((r) => r.name)).toEqual(['To the quay']);
    expect(copy.authors[`typed-link:${copy.map.typedLinks![0]!.id}`]).toBe('acct-builder');
    expect(outcome(ID)).toEqual({ id: ID, status: 'accepted', reason: '' });
    expect((await call(f, 'GET', BASE, { token: signInAs(f, 'builder') })).json.submissions).toEqual([]);
    expect((await decide(f, ID, { baseRevision: 2, accept: all })).json.error).toBe('already-decided');
    expect(fs.readFileSync(path.join(f.dir, AUDIT_FILE), 'utf8')).toContain('"action":"decide"');
    // nothing about the sender or the reviewer goes back to the site
    expect(JSON.stringify(outcome(ID))).not.toContain('acct-');
  });

  it('rejects with a reason and leaves the map alone', async () => {
    const f = await seeded();
    put(ID);

    const res = await decide(f, ID, { baseRevision: 1, accept: [], reason: '  Not found in game.  ' });

    expect(res.json).toMatchObject({ status: 'rejected', revision: 1, added: 0 });
    expect(outcome(ID)).toEqual({ id: ID, status: 'rejected', reason: 'Not found in game.' });
  });

  it('writes a missing answer again, but not one the job already sent', async () => {
    const f = await seeded();
    put(ID);
    const token = signInAs(f, 'builder');
    await decide(f, ID, { baseRevision: 1, accept: all }, token);
    const file = path.join(box, 'outbox', `${ID}.json`);
    fs.rmSync(file);
    await call(f, 'GET', BASE, { token });
    expect(outcome(ID).status).toBe('accepted');

    fs.mkdirSync(path.join(box, 'outbox', 'sent'));
    fs.renameSync(file, path.join(box, 'outbox', 'sent', `${ID}.json`));
    await call(f, 'GET', BASE, { token });
    expect(fs.existsSync(file)).toBe(false);
  });

  it.each([
    ['no revision', { accept: all }, 400],
    ['a stale revision', { baseRevision: 0, accept: all }, 409],
    ['accept that is not a list', { baseRevision: 1, accept: 'all' }, 400],
    ['edits that are not fields', { baseRevision: 1, accept: all, edits: { 'room:mine-mill': 'x' } }, 400],
    ['a rejection with no reason', { baseRevision: 1, accept: [] }, 422],
    ['a reason too long', { baseRevision: 1, accept: [], reason: 'x'.repeat(501) }, 422],
    ['an edit the format refuses', { baseRevision: 1, accept: all, edits: { 'portal:0': { command: 'say;x' } } }, 422],
    ['an item that cannot go in', { baseRevision: 1, accept: all, edits: { 'portal:0': { to: 'r-nowhere' } } }, 422],
  ])('refuses %s and changes nothing', async (_name, body, status) => {
    const f = await seeded();
    put(ID);
    expect((await decide(f, ID, body)).status).toBe(status);
    expect(f.store.read().revision).toBe(1);
    expect(fs.existsSync(path.join(box, 'outbox'))).toBe(false);
  });

  it('refuses an id it does not have, and one of another world', async () => {
    const f = await seeded();
    put(ID, submission({ world: 'sandbox' }));
    expect((await decide(f, ID, { baseRevision: 1, accept: all })).status).toBe(404);
    expect((await decide(f, SECOND, { baseRevision: 1, accept: all })).status).toBe(404);
  });

  it('refuses everything while the record of decisions cannot be read', async () => {
    const f = await seeded();
    put(ID);
    const record = path.join(f.dir, 'worlds', 'dsl', DECISIONS_FILE);
    fs.writeFileSync(record, '{"version":1}');
    expect((await call(f, 'GET', BASE, { token: signInAs(f, 'builder') })).status).toBe(503);
    expect((await decide(f, ID, { baseRevision: 1, accept: all })).status).toBe(503);
    expect(fs.readFileSync(record, 'utf8')).toBe('{"version":1}');
  });
});
