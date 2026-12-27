import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AUDIT_FILE, AuditLog } from './audit-log.js';
import { WORKING_COPY_FILE } from './map-store.js';
import { PublishState } from './publish-state.js';
import { SEED_ACCOUNT_ID, SEED_USERNAME, seedEmptyWorlds, seedWorld, startSeeding, type SeedDeps } from './seed.js';
import { SourceError, type SourceMap, type WorldSource } from './sources/source.js';
import { sampleArranged, sampleLog, sampleMap } from './testing/map-fixture.js';
import { WorldRegistry, type World } from './world-registry.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-seed-'));
});
afterEach(() => {
  jest.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

const NOW = new Date('2026-12-25T10:00:00Z');
const goodMap = (): SourceMap => ({ map: sampleMap(), withheld: ['one-file.are', 'two-file.are'] });
const sourceOf = (read: WorldSource['read']): WorldSource => ({ kind: 'published-folder', read });

interface Rig {
  deps: SeedDeps;
  registry: WorldRegistry;
  logs: string[];
}
function rig(sources: SeedDeps['sources']): Rig {
  const registry = new WorldRegistry(dir);
  const logs: string[] = [];
  const deps: SeedDeps = { config: { sourceTimeoutMs: 5000 }, registry, sources, audit: new AuditLog(dir), now: () => NOW, log: (l) => logs.push(l) };
  return { deps, registry, logs };
}
const dsl = (r: Rig) => r.registry.get('dsl') as World;
const sandbox = (r: Rig) => r.registry.get('sandbox') as World;
const auditLines = () => fs.readFileSync(path.join(dir, AUDIT_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const expectedCounts = () => {
  const map = sampleMap();
  let rooms = 0;
  for (const c of map.continents) for (const a of c.areas) for (const s of a.subzones) rooms += s.rooms.length;
  return { areas: map.continents.reduce((n, c) => n + c.areas.length, 0), rooms };
};

describe('seedWorld records which published set the copy was built from (E21)', () => {
  it('writes the alignment when the source gave a version id, and none when it did not', async () => {
    const state = new PublishState(dir);
    const withVersion = rig({ dsl: sourceOf(async () => ({ ...goodMap(), versionId: '0123456789abcdef' })) });
    withVersion.deps.publishState = state;
    expect(await seedWorld(withVersion.deps, dsl(withVersion))).toBe('filled');
    expect(state.readBase('dsl')).toBe('0123456789abcdef');

    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    const without = rig({ dsl: sourceOf(async () => goodMap()) });
    without.deps.publishState = state;
    expect(await seedWorld(without.deps, dsl(without))).toBe('filled');
    expect(state.readBase('dsl')).toBeNull();
  });

  it('does not need a state to fill the world', async () => {
    const r = rig({ dsl: sourceOf(async () => ({ ...goodMap(), versionId: '0123456789abcdef' })) });
    expect(await seedWorld(r.deps, dsl(r))).toBe('filled');
    expect(fs.existsSync(path.join(dir, 'source-dsl.json'))).toBe(false);
  });

  it('leaves the alignment alone for a world that already has a map', async () => {
    const state = new PublishState(dir);
    const r = rig({ dsl: sourceOf(async () => ({ ...goodMap(), versionId: '0123456789abcdef' })) });
    r.deps.publishState = state;
    dsl(r).store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'someone', NOW);
    expect(await seedWorld(r.deps, dsl(r))).toBe('has-map');
    expect(state.readBase('dsl')).toBeNull();
  });
});

describe('seedWorld', () => {
  it('fills an empty world from its source as the system account and audits it with counts and the withheld number', async () => {
    const r = rig({ dsl: sourceOf(async () => goodMap()) });
    expect(await seedWorld(r.deps, dsl(r))).toBe('filled');

    const copy = dsl(r).store.read();
    expect(copy).toMatchObject({ revision: 1, savedAt: NOW.toISOString(), savedBy: SEED_ACCOUNT_ID });
    expect(copy.map).toEqual(sampleMap());
    expect(copy.log).toEqual({ version: 1, decisions: [] });
    expect(copy.arranged).toEqual({ continents: {}, areas: {}, rooms: {} });

    expect(auditLines()).toEqual([{ at: NOW.toISOString(), action: 'load', world: 'dsl', accountId: SEED_ACCOUNT_ID, username: SEED_USERNAME, revision: 1, ...expectedCounts(), withheld: 2 }]);
    expect(r.logs).toEqual([`[maps-server] world dsl filled from its source (revision 1, ${expectedCounts().areas} areas, ${expectedCounts().rooms} rooms)`]);
  });

  it('never reads the source of a world that already has a map, and leaves the map as it was (revision, log, layout)', async () => {
    const read = jest.fn(async () => goodMap());
    const r = rig({ dsl: sourceOf(read) });
    dsl(r).store.commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'someone', new Date('2026-12-01T00:00:00Z'));

    expect(await seedWorld(r.deps, dsl(r))).toBe('has-map');
    expect(read).not.toHaveBeenCalled();
    expect(dsl(r).store.read()).toMatchObject({ revision: 1, savedBy: 'someone', log: sampleLog(), arranged: sampleArranged() });
    expect(fs.existsSync(path.join(dir, AUDIT_FILE))).toBe(false);
  });

  it('skips a world the config gives no source and leaves it empty', async () => {
    const r = rig({ dsl: sourceOf(async () => goodMap()) });
    expect(await seedWorld(r.deps, sandbox(r))).toBe('no-source');
    expect(sandbox(r).store.read().revision).toBe(0);
    expect(r.logs).toEqual([]);
  });

  it('leaves the world empty when the source fails and logs only the reason code', async () => {
    const r = rig({ dsl: sourceOf(async () => { throw new SourceError('source-unreadable', 'The DSL folder could not be read (/mounts/secret). Nothing was stored.'); }) });
    expect(await seedWorld(r.deps, dsl(r))).toBe('failed');
    expect(dsl(r).store.read().revision).toBe(0);
    expect(fs.existsSync(path.join(dir, AUDIT_FILE))).toBe(false);
    expect(r.logs).toEqual(['[maps-server] world dsl not filled yet (source-unreadable)']);
    expect(r.logs.join()).not.toContain('/mounts');
  });

  it('stops a source that takes longer than the deadline and reports the timeout code', async () => {
    const r = rig({ dsl: sourceOf(() => new Promise<SourceMap>(() => undefined)) });
    r.deps.config = { sourceTimeoutMs: 20 };
    expect(await seedWorld(r.deps, dsl(r))).toBe('failed');
    expect(r.logs).toEqual(['[maps-server] world dsl not filled yet (source-timeout)']);
  });

  it('reports a stored copy it cannot read and does not overwrite it', async () => {
    const r = rig({ dsl: sourceOf(async () => goodMap()) });
    const file = path.join(dir, 'worlds', 'dsl', WORKING_COPY_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ not json');
    const warned = jest.spyOn(console, 'error').mockImplementation(() => undefined); // the store reports the file itself

    expect(await seedWorld(r.deps, dsl(r))).toBe('failed');
    expect(warned).toHaveBeenCalledTimes(1);
    warned.mockRestore();
    expect(fs.readFileSync(file, 'utf8')).toBe('{ not json');
    expect(r.logs).toHaveLength(1);
    expect(r.logs[0]).toMatch(/^\[maps-server\] world dsl not filled yet \((?!source-)[a-z-]+\)$/);
  });

  it('reports a failure that is not an API or source error as unexpected', async () => {
    const r = rig({ dsl: sourceOf(async () => goodMap()) });
    const broken = {
      def: dsl(r).def,
      store: {
        withLock: <T>(fn: () => T | Promise<T>) => Promise.resolve().then(fn),
        read: () => ({ revision: 0 }),
        commit: () => {
          throw new Error('disk full at /data/secret');
        },
      },
    } as unknown as World;
    expect(await seedWorld(r.deps, broken)).toBe('failed');
    expect(r.logs).toEqual(['[maps-server] world dsl not filled yet (unexpected-error)']);
  });

  it('fills once when two passes run at the same moment: the second sees the first one\'s copy', async () => {
    const read = jest.fn(async () => goodMap());
    const r = rig({ dsl: sourceOf(read) });
    const outcomes = await Promise.all([seedWorld(r.deps, dsl(r)), seedWorld(r.deps, dsl(r))]);
    expect(outcomes.sort()).toEqual(['filled', 'has-map']);
    expect(read).toHaveBeenCalledTimes(1);
    expect(dsl(r).store.read().revision).toBe(1);
    expect(auditLines()).toHaveLength(1);
  });
});

describe('seedEmptyWorlds', () => {
  it('fills what it can and counts the worlds whose read failed', async () => {
    const r = rig({
      dsl: sourceOf(async () => { throw new SourceError('source-timeout', 'slow'); }),
      sandbox: { kind: 'builder-areas', read: async () => goodMap() },
    });
    expect(await seedEmptyWorlds(r.deps)).toEqual({ pending: 1 });
    expect(dsl(r).store.read().revision).toBe(0);
    expect(sandbox(r).store.read().revision).toBe(1);
  });

  it('has nothing pending when no world has a source or every world has a map', async () => {
    expect(await seedEmptyWorlds(rig({}).deps)).toEqual({ pending: 0 });
    const r = rig({ dsl: sourceOf(async () => goodMap()), sandbox: { kind: 'builder-areas', read: async () => goodMap() } });
    expect(await seedEmptyWorlds(r.deps)).toEqual({ pending: 0 });
    expect(await seedEmptyWorlds(r.deps)).toEqual({ pending: 0 });
    expect(auditLines()).toHaveLength(2);
  });
});

describe('startSeeding', () => {
  it('retries a failing source with pauses that double up to the maximum, then stops once the world is filled', async () => {
    jest.useFakeTimers();
    let calls = 0;
    const r = rig({
      dsl: sourceOf(async () => {
        calls++;
        if (calls < 5) throw new SourceError('source-unreadable', 'not yet');
        return goodMap();
      }),
    });
    const stop = startSeeding(r.deps, { first: 10, max: 20 });

    await jest.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1); // at once
    await jest.advanceTimersByTimeAsync(9);
    expect(calls).toBe(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2); // after 10
    await jest.advanceTimersByTimeAsync(19);
    expect(calls).toBe(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(calls).toBe(3); // 20 later (doubled)
    await jest.advanceTimersByTimeAsync(20);
    expect(calls).toBe(4); // capped at 20
    await jest.advanceTimersByTimeAsync(20);
    expect(calls).toBe(5);
    expect(dsl(r).store.read().revision).toBe(1);

    await jest.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(5); // filled: no pass is scheduled any more
    expect(jest.getTimerCount()).toBe(0);
    stop();
  });

  it('stop() cancels the next pass', async () => {
    jest.useFakeTimers();
    const read = jest.fn(async (): Promise<SourceMap> => { throw new SourceError('source-invalid', 'bad'); });
    const r = rig({ dsl: sourceOf(read) });
    const stop = startSeeding(r.deps, { first: 10, max: 20 });
    await jest.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);

    stop();
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not schedule another pass when stopped while a pass was still reading', async () => {
    jest.useFakeTimers();
    let release: (() => void) | undefined;
    const read = jest.fn(
      () =>
        new Promise<SourceMap>((_, reject) => {
          release = () => reject(new SourceError('source-unreadable', 'late'));
        }),
    );
    const r = rig({ dsl: sourceOf(read) });
    const stop = startSeeding(r.deps, { first: 10, max: 20 });
    await jest.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);

    stop(); // the server is shutting down while the first read is in flight
    release?.();
    await jest.advanceTimersByTimeAsync(0);
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(1000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('uses the production pauses by default: 5 seconds first', async () => {
    jest.useFakeTimers();
    const read = jest.fn(async (): Promise<SourceMap> => { throw new SourceError('source-unreadable', 'no'); });
    const r = rig({ dsl: sourceOf(read) });
    const stop = startSeeding(r.deps);
    await jest.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(4999);
    expect(read).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
  });
});
