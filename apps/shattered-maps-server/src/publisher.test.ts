import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SLICE_FILE, publishToFolder, publishToFolders, versionIdOf } from './publisher.js';
import { edited, room, sampleMap } from './testing/map-fixture.js';

// The script that publishes by hand is the reference: the server's files must be the same bytes.
const SCRIPT = path.resolve(__dirname, '../../../services/shattered-maps-core/scripts/publish-audited.mjs');
const DAY = '2026-12-26';

let root: string;
let out: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-publish-'));
  out = path.join(root, 'world-map');
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

const files = (dir: string) => fs.readdirSync(dir).sort();
const bytes = (dir: string, name: string) => fs.readFileSync(path.join(dir, name));
/** The sample map with one more area, so a later publish without it has a file to take away. */
const withExtraArea = () =>
  edited((m) => {
    m.continents[0].areas.push({ id: 'a-extra', name: 'Extra', placement: null, subzones: [{ id: 's-extra', name: 'Extra', kind: 'consistent', rooms: [room('r-extra', 'Extra Hall', 0, 0)] }] });
  });

describe('publishToFolder output', () => {
  it('writes the same files, byte for byte, as the publish script for the same map and day', () => {
    const map = sampleMap();
    const input = path.join(root, 'audited.json');
    fs.writeFileSync(input, JSON.stringify(map));
    const scriptOut = path.join(root, 'by-script');
    const run = spawnSync(process.execPath, [SCRIPT, '--in', input, '--out', scriptOut, '--date', DAY], { encoding: 'utf8' });
    expect(run.status).toBe(0);

    const result = publishToFolder(map, out, { date: DAY });
    expect(result.ok).toBe(true);
    expect(files(out)).toEqual(files(scriptOut));
    for (const name of files(scriptOut)) expect(bytes(out, name).equals(bytes(scriptOut, name))).toBe(true);
    if (result.ok) {
      const manifest = JSON.parse(bytes(out, 'manifest.json').toString('utf8')) as { versionId: string; areas: { file: string; bytes: number }[]; counts: unknown; publishedAt: string };
      expect(result.versionId).toBe(manifest.versionId);
      expect(result.versionId).toMatch(/^[0-9a-f]{16}$/);
      expect(result.publishedAt).toBe(DAY);
      expect(result.counts).toEqual(manifest.counts);
      expect(result.files).toBe(manifest.areas.length);
      expect(result.bytes).toBe(manifest.areas.reduce((n, a) => n + a.bytes, 0));
      expect(result.removed).toBe(0);
      expect(result.leftOut).toEqual({ playerRecords: 0, roomHistories: 0 });
    }
  });

  it('creates the folder when it is missing and writes only area slices and the manifest (E6)', () => {
    expect(fs.existsSync(out)).toBe(false);
    expect(publishToFolder(sampleMap(), out, { date: DAY }).ok).toBe(true);
    const names = files(out);
    expect(names).toContain('manifest.json');
    for (const name of names) expect(name === 'manifest.json' || SLICE_FILE.test(name)).toBe(true);
    expect(names.some((n) => n.endsWith('.tmp'))).toBe(false);
  });

  it('gives the same id for the same map and day, another for another day or another map', () => {
    const first = publishToFolder(sampleMap(), out, { date: DAY });
    const again = publishToFolder(sampleMap(), path.join(root, 'again'), { date: DAY });
    const nextDay = publishToFolder(sampleMap(), path.join(root, 'next'), { date: '2026-12-27' });
    const changed = publishToFolder(edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = 'Another Gate')), path.join(root, 'changed'), { date: DAY });
    if (!first.ok || !again.ok || !nextDay.ok || !changed.ok) throw new Error('every publish should succeed');
    expect(again.versionId).toBe(first.versionId);
    expect(nextDay.versionId).not.toBe(first.versionId);
    expect(changed.versionId).not.toBe(first.versionId);
  });

  it('versionIdOf depends on the manifest and on every slice name and body', () => {
    const manifest = { version: 1 } as never;
    const area = { areaId: 'a', continentId: 'c', fileName: 'a.json.gz', map: sampleMap() };
    const base = versionIdOf(manifest, [area]);
    expect(versionIdOf(manifest, [area])).toBe(base);
    expect(versionIdOf(manifest, [{ ...area, fileName: 'b.json.gz' }])).not.toBe(base);
    expect(versionIdOf(manifest, [])).not.toBe(base);
  });
});

describe('publishToFolder stale files (E6)', () => {
  it('removes a file the previous manifest listed and the new one does not, and nothing else', () => {
    expect(publishToFolder(withExtraArea(), out, { date: DAY }).ok).toBe(true);
    expect(files(out)).toContain('a-extra.json.gz');
    fs.writeFileSync(path.join(out, 'unlisted.json.gz'), 'not from the manifest');
    fs.writeFileSync(path.join(out, 'notes.txt'), 'the owner wrote this');

    const result = publishToFolder(sampleMap(), out, { date: DAY });
    expect(result.ok && result.removed).toBe(1);
    expect(files(out)).not.toContain('a-extra.json.gz');
    expect(files(out)).toEqual(expect.arrayContaining(['unlisted.json.gz', 'notes.txt', 'manifest.json']));
  });

  it('never removes a listed name that is not slice-shaped', () => {
    expect(publishToFolder(sampleMap(), out, { date: DAY }).ok).toBe(true);
    const manifestPath = path.join(out, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { areas: { file: unknown }[] };
    manifest.areas.push({ file: 'notes.txt' }, { file: '../outside.json.gz' }, { file: 42 });
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    fs.writeFileSync(path.join(out, 'notes.txt'), 'the owner wrote this');
    fs.writeFileSync(path.join(root, 'outside.json.gz'), 'outside the folder');

    const result = publishToFolder(sampleMap(), out, { date: DAY });
    expect(result.ok && result.removed).toBe(0);
    expect(fs.existsSync(path.join(out, 'notes.txt'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'outside.json.gz'))).toBe(true);
  });

  it('reads a manifest with no area list as having nothing to remove', () => {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ status: 'audited' }));
    expect(publishToFolder(sampleMap(), out, { date: DAY }).ok).toBe(true);
  });
});

describe('publishToFolder refusals leave the folder alone', () => {
  it('refuses a folder with a candidates segment, whatever its case (E11)', () => {
    const candidates = path.join(root, 'Candidates', 'world-map');
    expect(publishToFolder(sampleMap(), candidates, { date: DAY })).toEqual({ ok: false, reason: 'candidates-folder', errors: [] });
    expect(fs.existsSync(path.join(root, 'Candidates'))).toBe(false);
  });

  it('refuses a manifest that is not an audited one, or is not JSON, or is not an object (E11)', () => {
    fs.mkdirSync(out, { recursive: true });
    const manifest = path.join(out, 'manifest.json');
    for (const [text, reason] of [
      [JSON.stringify({ status: 'candidates', areas: [] }), 'not-audited'],
      ['null', 'not-audited'],
      ['{ not json', 'manifest-unreadable'],
    ] as const) {
      fs.writeFileSync(manifest, text);
      expect(publishToFolder(sampleMap(), out, { date: DAY })).toEqual({ ok: false, reason, errors: [] });
      expect(files(out)).toEqual(['manifest.json']);
      expect(fs.readFileSync(manifest, 'utf8')).toBe(text);
    }
  });

  it('refuses a map that fails the strict reader and names the first problems (E15)', () => {
    const bad = edited((m) => (m.continents[0].areas[0].id = 'Not A Slug'));
    const result = publishToFolder(bad, out, { date: DAY });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('invalid-map');
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors.length).toBeLessThanOrEqual(10);
    }
    expect(fs.existsSync(out)).toBe(false);
  });

  it('refuses a day that is not a date', () => {
    const result = publishToFolder(sampleMap(), out, { date: 'yesterday' });
    expect(result).toMatchObject({ ok: false, reason: 'invalid-map' });
    expect(fs.existsSync(out)).toBe(false);
  });
});

describe('publishToFolder write failures (E5)', () => {
  it('answers write-failed when the folder cannot be made', () => {
    const blocked = path.join(root, 'a-file');
    fs.writeFileSync(blocked, 'not a folder');
    expect(publishToFolder(sampleMap(), path.join(blocked, 'world-map'), { date: DAY })).toEqual({ ok: false, reason: 'write-failed', errors: [], written: 0 });
  });

  it('keeps the old manifest and leaves no temp file when the manifest cannot be written', () => {
    expect(publishToFolder(sampleMap(), out, { date: DAY }).ok).toBe(true);
    const before = bytes(out, 'manifest.json');
    const realRename = fs.renameSync;
    jest.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      if (String(to).endsWith('manifest.json')) throw new Error('disk full');
      realRename(from, to);
    });

    const result = publishToFolder(withExtraArea(), out, { date: '2026-12-27' });
    expect(result).toEqual({ ok: false, reason: 'write-failed', errors: [], written: 0 });
    expect(bytes(out, 'manifest.json').equals(before)).toBe(true);
    expect(files(out).some((n) => n.endsWith('.tmp'))).toBe(false);
  });
});

describe('publishToFolders: the staging folder and the release folder (E22)', () => {
  const release = () => path.join(root, 'release');

  it('writes the same bytes to both folders and answers once, with the primary folder\'s removal count', () => {
    const result = publishToFolders(sampleMap(), [out, release()], { date: DAY });
    expect(result.ok).toBe(true);
    expect(files(release())).toEqual(files(out));
    for (const name of files(out)) expect(bytes(release(), name).equals(bytes(out, name))).toBe(true);
    const single = publishToFolder(sampleMap(), path.join(root, 'single'), { date: DAY });
    expect(single).toEqual(result); // one folder or two, the answer is the same set
  });

  it('removes a stale slice from each folder by that folder\'s own previous manifest, and counts the first folder\'s', () => {
    expect(publishToFolders(withExtraArea(), [out, release()], { date: DAY }).ok).toBe(true);
    const next = publishToFolders(sampleMap(), [out, release()], { date: '2026-12-27' });
    expect(next).toMatchObject({ ok: true, removed: 1 });
    expect(files(out).includes('a-extra.json.gz')).toBe(false);
    expect(files(release()).includes('a-extra.json.gz')).toBe(false);
  });

  it('writes nothing anywhere when the second folder is one that must not be overwritten', () => {
    const candidates = path.join(root, 'candidates');
    expect(publishToFolders(sampleMap(), [out, candidates], { date: DAY })).toEqual({ ok: false, reason: 'candidates-folder', errors: [] });
    expect(fs.existsSync(out)).toBe(false);
    expect(fs.existsSync(candidates)).toBe(false);
  });

  it('writes nothing anywhere when the second folder holds a manifest that is not an audited one', () => {
    fs.mkdirSync(release(), { recursive: true });
    fs.writeFileSync(path.join(release(), 'manifest.json'), JSON.stringify({ status: 'candidates', areas: [] }));
    expect(publishToFolders(sampleMap(), [out, release()], { date: DAY })).toMatchObject({ ok: false, reason: 'not-audited' });
    expect(fs.existsSync(out)).toBe(false);
  });

  it('says how many folders were written when the second one fails, and the first stays complete', () => {
    const blocked = path.join(root, 'a-file');
    fs.writeFileSync(blocked, 'not a folder');
    const result = publishToFolders(sampleMap(), [out, path.join(blocked, 'release')], { date: DAY });
    expect(result).toEqual({ ok: false, reason: 'write-failed', errors: [], written: 1, versionId: expect.stringMatching(/^[0-9a-f]{16}$/) });
    expect(JSON.parse(bytes(out, 'manifest.json').toString('utf8'))).toMatchObject({ status: 'audited' });
  });

  it('writes a folder named twice once', () => {
    expect(publishToFolders(sampleMap(), [out, path.join(out, '..', 'world-map')], { date: DAY })).toMatchObject({ ok: true, files: 2 });
  });
});

describe('published named routes', () => {
  const route = (id: string, rooms: string[]) => ({ id, name: id, rooms, waypoints: [], areaIds: ['a-fields'] });

  it('writes the routes whose rooms the map has beside the slices, without the id they replaced', () => {
    const result = publishToFolder(sampleMap(), out, { date: DAY, routes: [{ ...route('keep', ['r-gate', 'r-barn']), publishedId: 'old' }, route('drop', ['r-gate', 'r-gone'])] });

    expect(result.ok).toBe(true);
    expect(JSON.parse(bytes(out, 'routes.json').toString('utf8'))).toEqual({ format: 'map-routes/1', routes: [route('keep', ['r-gate', 'r-barn'])] });
  });

  it('removes the file when there is no route left to publish', () => {
    publishToFolder(sampleMap(), out, { date: DAY, routes: [route('keep', ['r-gate', 'r-barn'])] });
    publishToFolder(sampleMap(), out, { date: DAY, routes: [] });
    expect(fs.existsSync(path.join(out, 'routes.json'))).toBe(false);
  });
});
