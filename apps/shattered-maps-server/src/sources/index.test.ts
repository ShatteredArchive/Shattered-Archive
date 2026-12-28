import { loadConfig } from '../config.js';
import { createSources, readSource } from './index.js';
import { SourceError, type SourceMap, type WorldSource } from './source.js';
import { sampleMap } from '../testing/map-fixture.js';
import { startFakeBuilder } from '../testing/fake-builder.js';

const source = (read: WorldSource['read']): WorldSource => ({ kind: 'published-folder', read });

describe('createSources', () => {
  it('builds no source when none is configured (E23)', () => {
    expect(createSources(loadConfig({}))).toEqual({});
  });

  it('builds the DSL folder source when the folder is named, and nothing for the Simulacrum', () => {
    const sources = createSources(loadConfig({ DSL_WORLD_MAP_DIR: '/world-map' }));
    expect(Object.keys(sources)).toEqual(['dsl']);
    expect(sources.dsl?.kind).toBe('published-folder');
  });
});

describe('the Simulacrum source', () => {
  it('is built from BUILDER_URL and the withhold list, and writes the date of the given clock (or today) into the map', async () => {
    const builder = await startFakeBuilder();
    try {
      const config = loadConfig({ BUILDER_URL: builder.url, SANDBOX_WITHHOLD: 'hidden.are' });
      const sources = createSources(config, () => new Date('2031-02-03T10:00:00Z'));
      expect(Object.keys(sources)).toEqual(['sandbox']);
      expect(sources.sandbox?.kind).toBe('builder-areas');
      const fixed = await sources.sandbox!.read(new AbortController().signal);
      expect(JSON.stringify(fixed.map)).toContain('2031-02-03');
      expect(fixed.withheld).toEqual(['hidden.are']);
      const real = await createSources(config).sandbox!.read(new AbortController().signal);
      expect(JSON.stringify(real.map)).toContain(new Date().toISOString().slice(0, 10));
    } finally {
      await builder.stop();
    }
  });
});

describe('readSource', () => {
  it('returns what the source read', async () => {
    const answer: SourceMap = { map: sampleMap(), withheld: [] };
    expect(await readSource(source(async () => answer), 1000)).toBe(answer);
  });

  it('passes a source failure through unchanged', async () => {
    const failure = new SourceError('source-invalid', 'bad');
    await expect(readSource(source(async () => Promise.reject(failure)), 1000)).rejects.toBe(failure);
  });

  it('turns anything else into a short unreadable failure with no detail, and logs only a code', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const secret = Object.assign(new Error('ENOENT: /host/secret/path'), { code: 'ENOENT' });
      await expect(readSource(source(async () => Promise.reject(secret)), 1000)).rejects.toThrow(expect.objectContaining({ reason: 'source-unreadable', message: 'The source could not be read. Nothing was stored.' }));
      await expect(readSource(source(async () => Promise.reject(new Error('odd'))), 1000)).rejects.toThrow(expect.objectContaining({ reason: 'source-unreadable' }));
      const logged = error.mock.calls.map((c) => String(c[0])).join('\n');
      expect(logged).toContain('ENOENT');
      expect(logged).toContain('unexpected error');
      expect(logged).not.toContain('/host/secret');
    } finally {
      error.mockRestore();
    }
  });

  it('stops waiting at the deadline, tells the read to stop, and drops a late answer or failure', async () => {
    let seen: AbortSignal | undefined;
    const slow = source(
      (signal) =>
        new Promise<SourceMap>((_, reject) => {
          seen = signal;
          signal.addEventListener('abort', () => setTimeout(() => reject(new Error('late failure')), 5));
        }),
    );
    await expect(readSource(slow, 20)).rejects.toThrow(expect.objectContaining({ reason: 'source-timeout' }));
    expect(seen?.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 30)); // the late rejection must not surface as an unhandled rejection
  });
});
