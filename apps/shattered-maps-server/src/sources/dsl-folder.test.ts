import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { makePublishedFolder } from '../testing/published-folder.js';
import { sampleMap } from '../testing/map-fixture.js';
import { dslFolderSource, MAX_MANIFEST_BYTES, MAX_SLICES } from './dsl-folder.js';
import { SourceError } from './source.js';

const BIG = 32 * 1024 * 1024;
let folder: ReturnType<typeof makePublishedFolder>;
beforeEach(() => {
  folder = makePublishedFolder(sampleMap());
});
afterEach(() => folder.stop());

const manifestPath = () => path.join(folder.dir, 'manifest.json');
const writeManifest = (over: Record<string, unknown>) => fs.writeFileSync(manifestPath(), JSON.stringify({ ...folder.manifest, ...over }));
const read = (maxBytes = BIG, signal: AbortSignal = new AbortController().signal) => dslFolderSource(folder.dir, maxBytes).read(signal);

/** The failure a read ends with: its reason and message. Checks that no failure ever shows the folder's path. */
async function failure(promise: Promise<unknown>): Promise<{ reason: string; message: string }> {
  const error = await promise.then(
    () => {
      throw new Error('the read should have failed');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(SourceError);
  const { reason, message } = error as SourceError;
  expect(message).not.toContain(folder.dir);
  expect(message).not.toContain(path.basename(folder.dir));
  return { reason, message };
}

describe('dslFolderSource', () => {
  it('hands back no version id when the manifest has none or one that is not text', async () => {
    for (const versionId of [undefined, '', 7]) {
      writeManifest({ versionId });
      expect((await read()).versionId).toBeUndefined();
    }
  });

  it('reads a published folder back as the map it was made from (E18, lossless for what the editor shows)', async () => {
    const { map, withheld, versionId } = await read();
    expect(withheld).toEqual([]);
    expect(versionId).toBe(folder.versionId);
    const original = sampleMap();
    const rooms = (m: typeof original) => m.continents.flatMap((c) => c.areas.flatMap((a) => a.subzones.flatMap((s) => s.rooms.map((r) => [a.id, s.id, r.id, r.title, JSON.stringify(r.exits)]))));
    expect(rooms(map).sort()).toEqual(rooms(original).sort());
    expect(map.continents.map((c) => [c.id, c.name, c.areas.map((a) => [a.id, a.name, a.placement])])).toEqual(original.continents.map((c) => [c.id, c.name, c.areas.map((a) => [a.id, a.name, a.placement])]));
    expect(map.links.map((l) => l.id).sort()).toEqual(original.links.map((l) => l.id).sort());
  });

  it('refuses a folder that is missing or has no manifest, saying so without the path', async () => {
    fs.rmSync(manifestPath());
    expect(await failure(read())).toEqual({ reason: 'source-unreadable', message: expect.stringContaining('the manifest is missing') });
    expect((await failure(dslFolderSource(path.join(folder.dir, 'no-such-folder'), BIG).read(new AbortController().signal))).reason).toBe('source-unreadable');
  });

  it.each([
    ['a manifest that is not JSON', () => fs.writeFileSync(manifestPath(), '{ nope'), 'the manifest is not JSON'],
    ['a manifest that is a folder', () => (fs.rmSync(manifestPath()), fs.mkdirSync(manifestPath())), 'the manifest is not a plain file'],
    ['a manifest over the cap', () => fs.writeFileSync(manifestPath(), ' '.repeat(MAX_MANIFEST_BYTES + 1)), 'the manifest is too large'],
    ['a manifest with no area list', () => fs.writeFileSync(manifestPath(), JSON.stringify({ status: 'audited' })), 'no area list'],
    ['a manifest that lists no area', () => writeManifest({ areas: [] }), 'lists no areas'],
    ['a manifest that lists too many areas', () => writeManifest({ areas: Array.from({ length: MAX_SLICES + 1 }, (_, i) => ({ id: `a${i}`, file: `a${i}.json.gz` })) }), 'more than 2000 areas'],
    ['an area entry that is not an object', () => writeManifest({ areas: ['a-fields'] }), 'is malformed'],
    ['an area entry with no file', () => writeManifest({ areas: [{ id: 'a-fields' }] }), 'is malformed'],
    ['a manifest that is a candidate layer', () => writeManifest({ status: 'candidate' }), 'not the audited layer'],
    ['a manifest with no status', () => writeManifest({ status: undefined }), 'not the audited layer'],
  ])('refuses %s and stores nothing', async (_name, arrange, expected) => {
    arrange();
    const failed = await failure(read());
    expect(['source-unreadable', 'source-invalid']).toContain(failed.reason);
    expect(failed.message).toContain(expected);
    expect(failed.message).toContain('Nothing was stored');
  });

  it.each(['../outside.json.gz', 'sub/slice.json.gz', '/etc/passwd.json.gz', 'C:\\secret.json.gz', 'UPPER.json.gz', 'slice.json', 'slice.json.gz.exe', '.json.gz', '..json.gz', 'a--b.json.gz', `${'a'.repeat(100)}.json.gz`, 'a\u0000b.json.gz'])(
    'refuses a slice name that is not one the publisher writes: %j (E3)',
    async (file) => {
      writeManifest({ areas: [{ id: 'a-fields', file }] });
      const failed = await failure(read());
      expect(failed).toEqual({ reason: 'source-invalid', message: expect.stringContaining('not a slice name') });
    },
  );

  it('refuses a slice that vanishes between the check and the read, as unreadable', async () => {
    const original = fs.promises.readFile;
    const spy = jest.spyOn(fs.promises, 'readFile').mockImplementation(async (...args: Parameters<typeof original>) => {
      if (String(args[0]).endsWith('a-harbor.json.gz')) throw Object.assign(new Error('EIO'), { code: 'EIO' });
      return original(...args);
    });
    try {
      expect(await failure(read())).toEqual({ reason: 'source-unreadable', message: expect.stringContaining('a slice cannot be read') });
    } finally {
      spy.mockRestore();
    }
  });

  it('refuses a manifest that names a slice that is not there', async () => {
    fs.rmSync(path.join(folder.dir, 'a-harbor.json.gz'));
    expect(await failure(read())).toEqual({ reason: 'source-unreadable', message: expect.stringContaining('a slice is missing') });
  });

  it('refuses a slice that is a folder or a link and not a plain file, and one over the cap', async () => {
    const slice = path.join(folder.dir, 'a-harbor.json.gz');
    fs.rmSync(slice);
    fs.mkdirSync(slice);
    expect(await failure(read())).toEqual({ reason: 'source-invalid', message: expect.stringContaining('a slice is not a plain file') });
    fs.rmSync(slice, { recursive: true });
    fs.writeFileSync(slice, Buffer.alloc(2048, 1));
    expect(await failure(read(1024))).toEqual({ reason: 'source-invalid', message: expect.stringContaining('a slice is too large') });
  });

  it('refuses a slice that is not gzip, one that is not JSON, and one that is JSON but not a map', async () => {
    const slice = path.join(folder.dir, 'a-fields.json.gz');
    fs.writeFileSync(slice, 'plain text');
    expect(await failure(read())).toEqual({ reason: 'source-invalid', message: expect.stringContaining('not a gzip file') });
    fs.writeFileSync(slice, gzipSync('{ nope'));
    expect(await failure(read())).toEqual({ reason: 'source-invalid', message: expect.stringContaining('not JSON') });
    fs.writeFileSync(slice, gzipSync('null'));
    expect(await failure(read())).toEqual({ reason: 'source-invalid', message: expect.stringContaining('could not be combined') });
    fs.writeFileSync(slice, gzipSync('{"version":1,"continents":"x","links":[]}'));
    expect((await failure(read())).reason).toBe('source-invalid');
  });

  it('refuses slices that inflate past the map cap, even when each file is small (zip bomb)', async () => {
    fs.writeFileSync(path.join(folder.dir, 'a-fields.json.gz'), gzipSync(Buffer.alloc(4 * 1024 * 1024, 0x20)));
    expect(await failure(read(2 * 1024 * 1024))).toEqual({ reason: 'source-invalid', message: expect.stringContaining('larger than the server keeps') });
  });

  it('reads a slice named twice once, and a manifest area with extra fields', async () => {
    writeManifest({ areas: [...folder.manifest.areas, folder.manifest.areas[0]].map((a) => ({ ...a, extra: 'ignored' })) });
    const { map } = await read();
    expect(map.continents.flatMap((c) => c.areas.map((a) => a.id)).sort()).toEqual(['a-fields', 'a-harbor']);
  });

  it('does not let a slice with a __proto__ key change what every object inherits (E30)', async () => {
    const slice = path.join(folder.dir, 'a-fields.json.gz');
    const text = JSON.parse(fs.readFileSync(path.join(folder.dir, 'manifest.json'), 'utf8')) as unknown;
    expect(text).toBeTruthy();
    const original = JSON.parse(JSON.stringify(sampleMap()));
    const packed = `{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},${JSON.stringify(original).slice(1)}`;
    fs.writeFileSync(slice, gzipSync(packed));
    await read().catch(() => undefined);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('stops with the timeout failure when the deadline has already passed', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await failure(read(BIG, controller.signal))).toEqual({ reason: 'source-timeout', message: expect.stringContaining('too long') });
  });

  it('stops between slices when the deadline passes while it reads', async () => {
    const controller = new AbortController();
    const original = fs.promises.readFile;
    const spy = jest.spyOn(fs.promises, 'readFile').mockImplementation(async (...args: Parameters<typeof original>) => {
      const out = await original(...args);
      if (String(args[0]).endsWith('manifest.json')) controller.abort();
      return out;
    });
    try {
      expect(await failure(read(BIG, controller.signal))).toEqual({ reason: 'source-timeout', message: expect.stringContaining('too long') });
    } finally {
      spy.mockRestore();
    }
  });
});
