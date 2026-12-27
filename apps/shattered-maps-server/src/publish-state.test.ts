import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { PublishState } from './publish-state.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-published-'));
});
afterEach(() => {
  jest.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const marker = { revision: 4, versionId: '0123456789abcdef', publishedAt: '2026-12-26T10:00:00.000Z' };

describe('PublishState', () => {
  it('reads what was written, per world, and nothing for a world never published', () => {
    const state = new PublishState(dir);
    expect(state.read('dsl')).toBeNull();
    expect(state.write('dsl', marker)).toBe(true);
    expect(state.read('dsl')).toEqual(marker);
    expect(state.read('sandbox')).toBeNull();
    expect(fs.readdirSync(dir)).toEqual(['published-dsl.json']);
  });

  it('keeps only the three fields, and no name', () => {
    const state = new PublishState(dir);
    state.write('dsl', { ...marker, username: 'someone' } as typeof marker);
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'published-dsl.json'), 'utf8'))).sort()).toEqual(['publishedAt', 'revision', 'versionId']);
    fs.writeFileSync(path.join(dir, 'published-dsl.json'), JSON.stringify({ ...marker, accountId: 'acct-1' }));
    expect(state.read('dsl')).toEqual(marker);
  });

  it('reads a damaged or foreign file as never published (E16)', () => {
    const state = new PublishState(dir);
    const file = path.join(dir, 'published-dsl.json');
    for (const text of [
      '{ not json',
      'null',
      '[]',
      JSON.stringify({ ...marker, revision: 0 }),
      JSON.stringify({ ...marker, revision: 1.5 }),
      JSON.stringify({ ...marker, revision: '4' }),
      JSON.stringify({ ...marker, versionId: 'XYZ' }),
      JSON.stringify({ ...marker, versionId: 7 }),
      JSON.stringify({ ...marker, publishedAt: 'yesterday' }),
      JSON.stringify({ ...marker, publishedAt: 5 }),
    ]) {
      fs.writeFileSync(file, text);
      expect(state.read('dsl')).toBeNull();
    }
  });

  it('reads a data folder that is gone as never published, and reports (does not throw) a write that fails', () => {
    const gone = new PublishState(path.join(dir, 'missing'));
    expect(gone.read('dsl')).toBeNull();
    expect(gone.write('dsl', marker)).toBe(false);
  });

  it('leaves no temp file when the rename fails, and keeps the old marker (E16)', () => {
    const state = new PublishState(dir);
    state.write('dsl', marker);
    jest.spyOn(fs, 'renameSync').mockImplementation(() => {
      throw new Error('disk full');
    });
    expect(state.write('dsl', { ...marker, revision: 5 })).toBe(false);
    expect(fs.readdirSync(dir)).toEqual(['published-dsl.json']);
    expect(state.read('dsl')?.revision).toBe(4);
  });
});

describe('PublishState alignment (E20, E21)', () => {
  it('reads what was written, per world, and nothing for a world never aligned', () => {
    const state = new PublishState(dir);
    expect(state.readBase('dsl')).toBeNull();
    expect(state.writeBase('dsl', '0123456789abcdef', new Date('2026-12-26T10:00:00Z'))).toBe(true);
    expect(state.readBase('dsl')).toBe('0123456789abcdef');
    expect(state.readBase('sandbox')).toBeNull();
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'source-dsl.json'), 'utf8'))).toEqual({ versionId: '0123456789abcdef', at: '2026-12-26T10:00:00.000Z' });
  });

  it('replaces the earlier alignment and leaves no temp file', () => {
    const state = new PublishState(dir);
    state.writeBase('dsl', 'aaaa', new Date());
    state.writeBase('dsl', 'bbbb', new Date());
    expect(state.readBase('dsl')).toBe('bbbb');
    expect(fs.readdirSync(dir)).toEqual(['source-dsl.json']);
  });

  it('refuses to record a version id that is not a plain token, and reads none back from a damaged file', () => {
    const state = new PublishState(dir);
    for (const bad of ['', 'a/b', '..', 'x'.repeat(65), 'a b']) expect(state.writeBase('dsl', bad, new Date())).toBe(false);
    expect(fs.readdirSync(dir)).toEqual([]);
    for (const text of ['{ not json', 'null', '{"versionId": 5}', '{"versionId": "../x"}', '{}']) {
      fs.writeFileSync(path.join(dir, 'source-dsl.json'), text);
      expect(state.readBase('dsl')).toBeNull();
    }
  });

  it('answers false, and leaves no temp file, when the file cannot be written', () => {
    const state = new PublishState(path.join(dir, 'not-there'));
    expect(state.writeBase('dsl', 'aaaa', new Date())).toBe(false);
    expect(state.write('dsl', marker)).toBe(false);
  });

  it('keeps the alignment apart from the published marker', () => {
    const state = new PublishState(dir);
    state.writeBase('dsl', 'aaaa', new Date());
    expect(state.read('dsl')).toBeNull();
    state.write('dsl', marker);
    expect(state.readBase('dsl')).toBe('aaaa');
  });
});
