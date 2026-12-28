import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { folderStatus, mayPublishInto, readFolderManifest, type FolderRead } from './folder-state.js';
import { MAX_MANIFEST_BYTES } from './sources/dsl-folder.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-folder-state-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const manifest = () => path.join(dir, 'manifest.json');
const ok = (versionId: string | null, publishedAt: string | null = '2026-12-26'): FolderRead => ({ kind: 'ok', versionId, publishedAt });

describe('readFolderManifest (E28, E29)', () => {
  it('says empty when there is no manifest, and for a folder that is not there at all', () => {
    expect(readFolderManifest(dir)).toEqual({ kind: 'empty' });
    expect(readFolderManifest(path.join(dir, 'missing'))).toEqual({ kind: 'empty' });
  });

  it('reads the version id and the day of a manifest, and nothing else', () => {
    fs.writeFileSync(manifest(), JSON.stringify({ versionId: '0123456789abcdef', publishedAt: '2026-12-26', areas: [{ id: 'x' }], secret: 'no' }));
    expect(readFolderManifest(dir)).toEqual(ok('0123456789abcdef'));
  });

  it('leaves out a version id or a day that is missing, empty, not text or too long', () => {
    for (const body of [{}, { versionId: '', publishedAt: 5 }, { versionId: 7 }, { versionId: 'x'.repeat(65), publishedAt: 'y'.repeat(41) }]) {
      fs.writeFileSync(manifest(), JSON.stringify(body));
      expect(readFolderManifest(dir)).toEqual(ok(null, null));
    }
  });

  it('says unreadable for text that is not JSON, JSON that is not an object, a folder in its place and a file over the cap', () => {
    for (const text of ['garbage', '[1, 2]', 'null', '"text"']) {
      fs.writeFileSync(manifest(), text);
      expect(readFolderManifest(dir)).toEqual({ kind: 'unreadable' });
    }
    fs.rmSync(manifest());
    fs.mkdirSync(manifest());
    expect(readFolderManifest(dir)).toEqual({ kind: 'unreadable' });
    fs.rmdirSync(manifest());
    fs.writeFileSync(manifest(), `{"versionId":"${'a'.repeat(MAX_MANIFEST_BYTES)}"}`);
    expect(readFolderManifest(dir)).toEqual({ kind: 'unreadable' });
  });

  it('says unreadable, not empty, when the manifest cannot be looked at for a reason other than being absent', () => {
    const look = jest.spyOn(fs, 'lstatSync').mockImplementation(() => {
      throw Object.assign(new Error('denied'), { code: 'EACCES' });
    });
    expect(readFolderManifest(dir)).toEqual({ kind: 'unreadable' });
    look.mockRestore();
  });

  it('serves the list from a cache until the file changes, and a publish always reads the disk', () => {
    fs.writeFileSync(manifest(), JSON.stringify({ versionId: 'aaaa', publishedAt: '2026-12-26' }));
    const reads = jest.spyOn(fs, 'readFileSync');
    expect(readFolderManifest(dir, true)).toEqual(ok('aaaa'));
    expect(readFolderManifest(dir, true)).toEqual(ok('aaaa'));
    expect(reads).toHaveBeenCalledTimes(1);

    fs.writeFileSync(manifest(), JSON.stringify({ versionId: 'bbbbbb', publishedAt: '2026-12-26' })); // another size: the cache key changes
    expect(readFolderManifest(dir, true)).toEqual(ok('bbbbbb'));
    expect(reads).toHaveBeenCalledTimes(2);

    expect(readFolderManifest(dir)).toEqual(ok('bbbbbb'));
    expect(readFolderManifest(dir)).toEqual(ok('bbbbbb'));
    expect(reads).toHaveBeenCalledTimes(4); // not cached
    reads.mockRestore();
  });

  it('forgets a cached manifest that was removed', () => {
    fs.writeFileSync(manifest(), JSON.stringify({ versionId: 'aaaa' }));
    expect(readFolderManifest(dir, true)).toEqual(ok('aaaa', null));
    fs.rmSync(manifest());
    expect(readFolderManifest(dir, true)).toEqual({ kind: 'empty' });
  });
});

describe('folderStatus and mayPublishInto (E19, E20, E29)', () => {
  it('compares the folder with what the copy was aligned with', () => {
    expect(folderStatus('aaaa', ok('aaaa'))).toBe('current');
    expect(folderStatus('aaaa', ok('bbbb'))).toBe('newer');
    expect(folderStatus(null, ok('aaaa'))).toBe('unknown');
    expect(folderStatus('aaaa', ok(null))).toBe('unknown');
    expect(folderStatus(null, ok(null))).toBe('unknown');
    expect(folderStatus('aaaa', { kind: 'empty' })).toBe('empty');
    expect(folderStatus(null, { kind: 'empty' })).toBe('empty');
    expect(folderStatus('aaaa', { kind: 'unreadable' })).toBe('unreadable');
  });

  it('lets a publish into a folder it knows or one with nothing in it, and into nothing else', () => {
    expect(mayPublishInto('current')).toBe(true);
    expect(mayPublishInto('empty')).toBe(true);
    for (const state of ['newer', 'unknown', 'unreadable'] as const) expect(mayPublishInto(state)).toBe(false);
  });
});
