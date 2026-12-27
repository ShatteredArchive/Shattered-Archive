import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AUDIT_FILE } from './audit-log.js';
import { PublishState } from './publish-state.js';
import { publishToFolder } from './publisher.js';
import { makePublishedFolder } from './testing/published-folder.js';
import { call, signInAs, startFixture, type Fixture } from './testing/app-fixture.js';
import { edited, room, sampleArranged, sampleLog, sampleMap } from './testing/map-fixture.js';

/**
 * POST /api/worlds/:world/publish, run against the real express app with the real publisher and a temp folder (never the DSL folder).
 * Edge cases: E1 to E5, E10, E14, E15, E17 of the work item 2026-12-26_map-editor-publish-to-game-clients.
 */

let fx: Fixture | undefined;
let folder: { dir: string; versionId: string; stop: () => void } | undefined;
let outside: string | undefined;
afterEach(async () => {
  await fx?.stop();
  fx = undefined;
  folder?.stop();
  folder = undefined;
  if (outside) fs.rmSync(outside, { recursive: true, force: true });
  outside = undefined;
});

const DAY = '2026-12-25'; // the fixture's fixed clock
const publish = (f: Fixture, token: string | undefined, body: unknown = { baseRevision: 1 }, world = 'dsl') => call(f, 'POST', `/api/worlds/${world}/publish`, { token, body });
const auditLines = (f: Fixture) => {
  const file = path.join(f.dir, AUDIT_FILE);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};
const snapshot = (dir: string) => Object.fromEntries(fs.readdirSync(dir).sort().map((n) => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]));

/** A host with publishing on, a published folder made from an older invented map, and a saved copy at revision 1. */
async function host(env: NodeJS.ProcessEnv = {}, map = sampleMap(), aligned = true) {
  folder = makePublishedFolder(edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = 'The Old Gate')));
  fx = await startFixture({ env: { DSL_WORLD_MAP_DIR: folder.dir, DSL_WORLD_MAP_PUBLISH: 'true', ...env } });
  fx.store.commit({ map, log: sampleLog(), arranged: sampleArranged() }, 'seed', new Date('2026-12-25T09:00:00Z'));
  // the copy was loaded from this folder, as the seed, a Load or a Replace records (E21)
  if (aligned) new PublishState(fx.dir).writeBase('dsl', folder.versionId, new Date('2026-12-25T09:00:00Z'));
  return { fx, dir: folder.dir, builder: signInAs(fx, 'builder') };
}

describe('POST /api/worlds/dsl/publish: a builder publishes the saved copy', () => {
  it('writes the slices and the manifest, and answers counts and the version id and no folder (E17)', async () => {
    const { fx, dir, builder } = await host();
    const res = await publish(fx, builder);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({
      world: 'dsl',
      revision: 1,
      versionId: expect.stringMatching(/^[0-9a-f]{16}$/),
      publishedAt: '2026-12-25T12:00:00.000Z',
      counts: { continents: 1, areas: 2, subzones: 2, rooms: 3, links: 2, offPageLinks: 0 },
      files: 2,
      bytes: expect.any(Number),
      removed: 0,
      released: false,
      leftOut: { playerRecords: 0, roomHistories: 0 },
    });
    const text = JSON.stringify(res.json);
    for (const secret of [dir, path.basename(dir), os.tmpdir()]) expect(text).not.toContain(secret);

    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    expect(manifest).toMatchObject({ status: 'audited', publishedAt: DAY, versionId: res.json.versionId });
    expect(fs.readdirSync(dir).sort()).toEqual(['a-fields.json.gz', 'a-harbor.json.gz', 'manifest.json']);
  });

  it('lets a manager and an owner publish too (builder or higher)', async () => {
    const { fx } = await host();
    expect((await publish(fx, signInAs(fx, 'owner'))).status).toBe(200);
  });

  it('remembers what was published: the worlds list carries it, and a second press of the same revision is a 409 (E2)', async () => {
    const { fx, builder } = await host();
    const first = await publish(fx, builder);
    const list = await call(fx, 'GET', '/api/worlds');
    expect(list.json.worlds[0].publish).toEqual({
      enabled: true,
      publishedRevision: 1,
      versionId: first.json.versionId,
      publishedAt: first.json.publishedAt,
      folder: { state: 'current', versionId: first.json.versionId, publishedAt: DAY },
      release: false,
    });
    expect(list.json.worlds[1].publish).toBeUndefined();
    const again = await publish(fx, builder);
    expect(again.status).toBe(409);
    expect(again.json).toMatchObject({ error: 'already-published', revision: 1, versionId: first.json.versionId });
  });

  it('answers one success and one 409 for two publishes sent at the same moment (E2)', async () => {
    const { fx, builder } = await host();
    const answers = await Promise.all([publish(fx, builder), publish(fx, builder)]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toHaveLength(1);
  });

  it('writes one audit line with the account, the revision, the version id and the counts, and prints nothing (E17)', async () => {
    const { fx, builder } = await host();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await publish(fx, builder);
    const lines = auditLines(fx).filter((l) => l.action === 'publish');
    expect(lines).toEqual([
      { at: '2026-12-25T12:00:00.000Z', action: 'publish', world: 'dsl', accountId: 'acct-builder', username: 'builder-person', revision: 1, versionId: res.json.versionId, areas: 2, rooms: 3, files: 2, removed: 0, released: false },
    ]);
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    log.mockRestore();
    warn.mockRestore();
  });

  it('removes the file of an area the saved copy no longer has, and leaves other files alone', async () => {
    const { fx, dir, builder } = await host(
      {},
      edited((m) => m.continents[0].areas.pop()),
    );
    expect(fs.readdirSync(dir)).toContain('a-harbor.json.gz');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'the owner wrote this');
    const res = await publish(fx, builder);
    expect(res.json).toMatchObject({ files: 1, removed: 1 });
    expect(fs.readdirSync(dir).sort()).toEqual(['a-fields.json.gz', 'manifest.json', 'notes.txt']);
  });
});

describe('POST /api/worlds/dsl/publish: who may (E1, E3)', () => {
  it('refuses an anonymous caller, a garbage cookie, a user and a trusted account, and writes nothing (GATE-01)', async () => {
    const { fx, dir } = await host();
    const before = snapshot(dir);
    const trusted = signInAs(fx, 'trusted');
    const user = signInAs(fx, 'user');
    expect((await publish(fx, undefined)).status).toBe(401);
    expect((await publish(fx, 'not-a-token')).status).toBe(401);
    for (const token of [user, trusted]) {
      const res = await publish(fx, token);
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject({ error: 'needs-builder', needs: 'builder' });
    }
    expect(snapshot(dir)).toEqual(before);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toEqual([]);
    expect(fx.worldStores('dsl').store.read().revision).toBe(1);
  });

  it('does not take a tier from the request: a claimed higher tier in a header or the body changes nothing', async () => {
    const { fx, dir } = await host();
    const before = snapshot(dir);
    const trusted = signInAs(fx, 'trusted');
    const res = await call(fx, 'POST', '/api/worlds/dsl/publish', { token: trusted, headers: { 'X-Tier': 'owner', 'X-Service-Tier': 'owner' }, body: { baseRevision: 1, tier: 'owner', role: 'owner' } });
    expect(res.status).toBe(403);
    expect(snapshot(dir)).toEqual(before);
  });

  it('answers 503 while the roles file cannot be read, without writing', async () => {
    const { fx, dir } = await host();
    const before = snapshot(dir);
    const token = signInAs(fx, 'builder', 'locked');
    jest.spyOn(fx.roles, 'isLocked').mockReturnValue(true);
    const res = await publish(fx, token);
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'roles-locked' });
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses a request from another site or without the editor header, and writes nothing (GATE-03)', async () => {
    const { fx, dir, builder } = await host();
    const before = snapshot(dir);
    const foreign = await call(fx, 'POST', '/api/worlds/dsl/publish', { token: builder, body: { baseRevision: 1 }, headers: { Origin: 'https://evil.example.test' } });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(foreign.headers.get('access-control-allow-origin')).toBeNull();
    const bare = await call(fx, 'POST', '/api/worlds/dsl/publish', { token: builder, body: { baseRevision: 1 }, noRequestedWith: true });
    expect(bare.status).toBeGreaterThanOrEqual(400);
    expect(bare.headers.get('access-control-allow-origin')).toBeNull();
    expect(snapshot(dir)).toEqual(before);
  });
});

describe('POST /api/worlds/:world/publish: the world and the switch (E4, E10)', () => {
  it('answers 404 for a world id that is not one of ours, whatever it holds, and touches no folder (GATE-04)', async () => {
    const { fx, dir, builder } = await host();
    const before = snapshot(dir);
    for (const id of ['..', '..%2f..%2fetc', 'DSL', 'dsl%00', 'dsl.json', 'other', '%2e%2e']) {
      const res = await publish(fx, builder, { baseRevision: 1 }, id);
      expect(res.status).toBe(404);
    }
    expect(snapshot(dir)).toEqual(before);
  });

  it('answers not-publishable for the Simulacrum, which has no published folder', async () => {
    const { fx, dir, builder } = await host();
    const before = snapshot(dir);
    const res = await publish(fx, builder, { baseRevision: 1 }, 'sandbox');
    expect(res.status).toBe(400);
    expect(res.json).toMatchObject({ error: 'not-publishable' });
    expect(snapshot(dir)).toEqual(before);
  });

  it('answers 503 publish-off when the host did not switch it on, or gave no folder, and writes nothing', async () => {
    for (const env of [{ DSL_WORLD_MAP_PUBLISH: 'false' }, { DSL_WORLD_MAP_PUBLISH: '' }, { DSL_WORLD_MAP_PUBLISH: 'TRUE' }]) {
      const { fx, dir, builder } = await host(env);
      const before = snapshot(dir);
      const res = await publish(fx, builder);
      expect(res.status).toBe(503);
      expect(res.json).toMatchObject({ error: 'publish-off' });
      expect(snapshot(dir)).toEqual(before);
      const list = await call(fx, 'GET', '/api/worlds');
      expect(list.json.worlds[0].publish.enabled).toBe(false);
      await fx.stop();
      folder?.stop();
    }
    fx = await startFixture({ env: { DSL_WORLD_MAP_PUBLISH: 'true' } });
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const noFolder = await publish(fx, signInAs(fx, 'builder'));
    expect(noFolder.status).toBe(503);
    expect(noFolder.json).toMatchObject({ error: 'publish-off' });
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.enabled).toBe(false);
  });
});

describe('POST /api/worlds/dsl/publish: the revision (E2, E14)', () => {
  it('answers 400 for a missing or malformed base, 409 for a stale one with the current revision, and writes nothing', async () => {
    const { fx, dir, builder } = await host();
    const before = snapshot(dir);
    expect((await publish(fx, builder, {})).json).toMatchObject({ error: 'missing-base' });
    expect((await publish(fx, builder, null)).status).toBe(400);
    for (const bad of ['1', 1.5, -1, null, true]) {
      const res = await publish(fx, builder, { baseRevision: bad });
      expect(res.status).toBe(400);
    }
    const stale = await publish(fx, builder, { baseRevision: 0 });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({ error: 'stale-revision', revision: 1 });
    const ahead = await publish(fx, builder, { baseRevision: 7 });
    expect(ahead.status).toBe(409);
    expect(snapshot(dir)).toEqual(before);
  });

  it('refuses an empty world (revision 0) with 409 empty', async () => {
    folder = makePublishedFolder(sampleMap());
    fx = await startFixture({ env: { DSL_WORLD_MAP_DIR: folder.dir, DSL_WORLD_MAP_PUBLISH: 'true' } });
    const before = snapshot(folder.dir);
    const res = await publish(fx, signInAs(fx, 'builder'), { baseRevision: 0 });
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ error: 'empty', revision: 0 });
    expect(snapshot(folder.dir)).toEqual(before);
  });

  it('publishes a revision again after a new save, and the marker follows it', async () => {
    const { fx, builder } = await host();
    expect((await publish(fx, builder)).status).toBe(200);
    fx.store.commit({ map: edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = 'The New Gate')), log: sampleLog(), arranged: sampleArranged() }, 'seed', new Date('2026-12-25T10:00:00Z'));
    const next = await publish(fx, builder, { baseRevision: 2 });
    expect(next.status).toBe(200);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish).toMatchObject({ publishedRevision: 2, versionId: next.json.versionId });
  });
});

describe('POST /api/worlds/dsl/publish: when the files cannot be made or written (E5, E15)', () => {
  it('answers 422 with the first problems when the saved map cannot be published, and writes nothing', async () => {
    const { fx, dir, builder } = await host();
    const before = snapshot(dir);
    // the editor's reader accepts an area id with a dot, a slice file name cannot have one: the publisher is the stricter check
    fx.store.commit({ map: edited((m) => (m.continents[0].areas[0].id = 'a.fields')), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const res = await publish(fx, builder, { baseRevision: 2 });
    expect(res.status).toBe(422);
    expect(res.json).toMatchObject({ error: 'invalid-map' });
    expect(res.json.problems.length).toBeGreaterThan(0);
    expect(snapshot(dir)).toEqual(before);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toEqual([]);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.publishedRevision).toBeNull();
  });

  it('answers 503 with a fixed sentence for a folder it may not write, and never names the folder', async () => {
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-candidates-'));
    const candidates = path.join(outside, 'candidates');
    fs.mkdirSync(candidates);
    fx = await startFixture({ env: { DSL_WORLD_MAP_DIR: candidates, DSL_WORLD_MAP_PUBLISH: 'true' } });
    fx.store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'seed');
    const res = await publish(fx, signInAs(fx, 'builder'));
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'publish-failed' });
    expect(JSON.stringify(res.json)).not.toContain(outside);
    expect(fs.readdirSync(candidates)).toEqual([]);
  });

  it('answers 503 and keeps the old manifest when a write fails, with no marker and no audit line', async () => {
    const { fx, dir, builder } = await host();
    const before = fs.readFileSync(path.join(dir, 'manifest.json'));
    const realRename = fs.renameSync;
    jest.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith('manifest.json')) throw new Error('disk full');
      realRename(from, to);
    });
    const res = await publish(fx, builder);
    jest.restoreAllMocks();
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'publish-failed' });
    expect(JSON.stringify(res.json)).not.toContain(dir);
    expect(fs.readFileSync(path.join(dir, 'manifest.json')).equals(before)).toBe(true);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toEqual([]);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.publishedRevision).toBeNull();
  });

  it('keeps the changed map out of the published files: only the saved copy is published, with another room title', async () => {
    const { fx, dir, builder } = await host({}, edited((m) => m.continents[0].areas[0].subzones[0].rooms.push(room('r-new', 'New Room', 5, 5))));
    const res = await publish(fx, builder);
    expect(res.json.counts.rooms).toBe(4);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).counts.rooms).toBe(4);
  });
});

/** What a script does behind the editor's back: publishes another map into the folder, so the folder holds a set this copy does not know. */
const scriptPublishes = (dir: string, date = '2026-12-26') => {
  const result = publishToFolder(edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = 'Rebuilt By A Script')), dir, { date });
  if (!result.ok) throw new Error('the test publish failed');
  return result;
};

describe('POST /api/worlds/dsl/publish: never replaces newer data (E19, E20, E28, E29)', () => {
  it('refuses 409 folder-changed (newer) when a script published since this copy was loaded, writes nothing, and the list says so', async () => {
    const { fx, dir, builder } = await host();
    const script = scriptPublishes(dir);
    const before = snapshot(dir);
    const res = await publish(fx, builder);
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ error: 'folder-changed', state: 'newer' });
    expect(res.json.message).toMatch(/newer data/);
    expect(snapshot(dir)).toEqual(before);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toEqual([]);
    const listed = (await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish;
    expect(listed).toMatchObject({ publishedRevision: null, folder: { state: 'newer', versionId: script.versionId, publishedAt: '2026-12-26' } });
  });

  it('refuses 409 folder-changed (unknown) when no alignment was ever recorded for this copy', async () => {
    const { fx, dir, builder } = await host({}, sampleMap(), false);
    const before = snapshot(dir);
    const res = await publish(fx, builder);
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ error: 'folder-changed', state: 'unknown' });
    expect(res.json.message).toMatch(/once/);
    expect(snapshot(dir)).toEqual(before);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.folder.state).toBe('unknown');
  });

  it('treats a damaged alignment file as none, and a manifest without a version id as unknown, never as current', async () => {
    const { fx, dir, builder } = await host();
    fs.writeFileSync(path.join(fx.dir, 'source-dsl.json'), '{ not json');
    expect((await publish(fx, builder)).json).toMatchObject({ error: 'folder-changed', state: 'unknown' });
    new PublishState(fx.dir).writeBase('dsl', folder?.versionId as string, new Date());
    const manifestPath = path.join(dir, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    delete manifest.versionId;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    expect((await publish(fx, builder)).json).toMatchObject({ error: 'folder-changed', state: 'unknown' });
  });

  it('answers 503 publish-failed for a manifest that is not JSON, and lists the folder as unreadable', async () => {
    const { fx, dir, builder } = await host();
    fs.writeFileSync(path.join(dir, 'manifest.json'), 'garbage');
    const res = await publish(fx, builder);
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'publish-failed' });
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.folder).toEqual({ state: 'unreadable', versionId: null, publishedAt: null });
  });

  it('publishes into a folder with nothing in it, then is aligned with what it wrote', async () => {
    const { fx, dir, builder } = await host();
    for (const name of fs.readdirSync(dir)) fs.rmSync(path.join(dir, name));
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.folder.state).toBe('empty');
    const res = await publish(fx, builder);
    expect(res.status).toBe(200);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.folder).toEqual({ state: 'current', versionId: res.json.versionId, publishedAt: DAY });
  });

  it('is aligned with its own publish, so the next save publishes without a Replace (E21)', async () => {
    const { fx, builder } = await host();
    expect((await publish(fx, builder)).status).toBe(200);
    fx.store.commit({ map: edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = 'Next')), log: sampleLog(), arranged: sampleArranged() }, 'seed', new Date('2026-12-25T10:00:00Z'));
    expect((await publish(fx, builder, { baseRevision: 2 })).status).toBe(200);
  });

  it('has no folder block while publishing is off, and the list never names a path', async () => {
    const { fx, dir } = await host({ DSL_WORLD_MAP_PUBLISH: 'false' });
    const publishBlock = (await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish;
    expect(publishBlock).toEqual({ enabled: false, publishedRevision: null, versionId: null, publishedAt: null });
    expect(JSON.stringify(publishBlock)).not.toContain(dir);
  });
});

describe('POST /api/worlds/dsl/publish: the release folder (E22, E23, E24)', () => {
  const releaseDir = () => {
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-release-'));
    return path.join(outside, 'release');
  };

  it('writes the staging and the release folder with the same files, and says so in the answer, the list and the audit line', async () => {
    const release = releaseDir();
    const { fx, dir, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    const res = await publish(fx, builder);
    expect(res.status).toBe(200);
    expect(res.json.released).toBe(true);
    expect(snapshot(release)).toEqual(snapshot(dir));
    expect(JSON.stringify(res.json)).not.toContain(release);
    expect((await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish.release).toBe(true);
    expect(auditLines(fx).filter((l) => l.action === 'publish')[0]).toMatchObject({ released: true, versionId: res.json.versionId });
  });

  it('does not touch either folder when the release folder holds a manifest that is not an audited one', async () => {
    const release = releaseDir();
    fs.mkdirSync(release);
    fs.writeFileSync(path.join(release, 'manifest.json'), JSON.stringify({ status: 'candidates', areas: [] }));
    const { fx, dir, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    const before = snapshot(dir);
    const res = await publish(fx, builder);
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'publish-failed' });
    expect(snapshot(dir)).toEqual(before);
    expect(auditLines(fx).filter((l) => l.action === 'publish')).toEqual([]);
  });

  it('refuses 409 release-newer when the release folder is dated after the published one, and writes nothing', async () => {
    const release = releaseDir();
    scriptPublishes(release, '2026-12-30');
    const { fx, dir, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    const before = { staging: snapshot(dir), release: snapshot(release) };
    const res = await publish(fx, builder);
    expect(res.status).toBe(409);
    expect(res.json).toMatchObject({ error: 'release-newer' });
    expect({ staging: snapshot(dir), release: snapshot(release) }).toEqual(before);
  });

  it('does not guess when a day cannot be read: a staging manifest with no day, or a release one that is not a day, does not stop the publish', async () => {
    const release = releaseDir();
    scriptPublishes(release, '2026-12-30');
    const { fx, dir, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    const manifestPath = path.join(dir, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    delete manifest.publishedAt;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    expect((await publish(fx, builder)).status).toBe(200);
  });

  it('overwrites a release folder that is older, or the same day', async () => {
    const release = releaseDir();
    scriptPublishes(release, '2026-11-14');
    const { fx, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    expect((await publish(fx, builder)).status).toBe(200);
    expect(JSON.parse(fs.readFileSync(path.join(release, 'manifest.json'), 'utf8')).publishedAt).toBe(DAY);
  });

  it('answers 503 publish-partial when the release folder fails after the staging one was written: aligned, no marker, and a retry succeeds', async () => {
    outside = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-release-'));
    const blocker = path.join(outside, 'a-file');
    fs.writeFileSync(blocker, 'not a folder');
    const release = path.join(blocker, 'release');
    const { fx, dir, builder } = await host({ DSL_WORLD_MAP_RELEASE_DIR: release });
    const res = await publish(fx, builder);
    expect(res.status).toBe(503);
    expect(res.json).toMatchObject({ error: 'publish-partial' });
    expect(JSON.stringify(res.json)).not.toContain(outside);
    const written = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    expect(written.publishedAt).toBe(DAY);
    const listed = (await call(fx, 'GET', '/api/worlds')).json.worlds[0].publish;
    expect(listed).toMatchObject({ publishedRevision: null, folder: { state: 'current', versionId: written.versionId } });
    expect(auditLines(fx).filter((l) => l.action === 'publish')[0]).toMatchObject({ released: false, versionId: written.versionId });

    fs.rmSync(blocker); // the host fixed the release folder
    const retry = await publish(fx, builder);
    expect(retry.status).toBe(200);
    expect(retry.json).toMatchObject({ released: true, versionId: written.versionId });
    expect(fs.readdirSync(release)).toContain('manifest.json');
  });
});
