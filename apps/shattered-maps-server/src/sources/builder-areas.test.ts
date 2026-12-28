import type { MapFile } from '@shatteredarchive/shattered-maps-core';

import { FIXTURE_AREAS, startFakeBuilder, type FakeBuilder } from '../testing/fake-builder.js';
import { CONCURRENCY, MAX_AREAS, builderAreasSource, type BuilderAreasOptions } from './builder-areas.js';
import { SourceError } from './source.js';

let builder: FakeBuilder;
beforeEach(async () => {
  builder = await startFakeBuilder();
});
afterEach(() => builder.stop());

const BIG = 32 * 1024 * 1024;
const source = (over: Partial<BuilderAreasOptions> = {}) => builderAreasSource({ baseUrl: builder.url, withhold: [], maxMapBytes: BIG, today: () => '2026-12-25', ...over });
const read = (over: Partial<BuilderAreasOptions> = {}, signal: AbortSignal = new AbortController().signal) => source(over).read(signal);
const areaIds = (map: MapFile) => map.continents.flatMap((c) => c.areas.map((a) => a.id));
const fileRequests = () => builder.requests.filter((r) => r !== '/api/areas');

/** The failure a read ends with. No failure ever shows the Builder's address. */
async function failure(promise: Promise<unknown>): Promise<SourceError> {
  const error = await promise.then(
    () => {
      throw new Error('the read should have failed');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(SourceError);
  expect((error as SourceError).message).not.toContain(builder.url);
  expect((error as SourceError).message).not.toContain('127.0.0.1');
  expect((error as SourceError).message).toContain('Nothing was stored');
  return error as SourceError;
}

describe('builderAreasSource', () => {
  it('reads the list, then every file once, in the list order, and converts them to one valid map', async () => {
    const { map, withheld } = await read();
    expect(builder.requests[0]).toBe('/api/areas');
    expect(fileRequests().sort()).toEqual(['/api/areas/hidden.are', '/api/areas/hills.are', '/api/areas/town.are']);
    expect(areaIds(map)).toEqual(['ma-town', 'ma-hills', 'ma-hidden']);
    expect(withheld).toEqual([]);
  });

  it('leaves the withheld file out, never asks the Builder for it, and says what it held back (E5)', async () => {
    const { map, withheld } = await read({ withhold: ['hidden.are'] });
    expect(areaIds(map)).toEqual(['ma-town', 'ma-hills']);
    expect(fileRequests()).not.toContain('/api/areas/hidden.are');
    expect(JSON.stringify(map)).not.toContain('Hidden Hollow');
    expect(withheld).toEqual(['hidden.are']);
  });

  it('refuses the whole load when a withhold name matches no listed file, before asking for any file (E5)', async () => {
    const failed = await failure(read({ withhold: ['hidden.are', 'hiden.are', 'other.are'] }));
    expect(failed.reason).toBe('source-invalid');
    expect(failed.message).toContain('2 entries that match no file');
    expect(failed.extra).toEqual({ unmatched: ['hiden.are', 'other.are'] });
    expect(fileRequests()).toEqual([]);
  });

  it('says "1 entry" for a single unmatched entry', async () => {
    expect((await failure(read({ withhold: ['hiden.are'] }))).message).toContain('1 entry that matches no file');
  });

  it('holds back every file a prefix entry matches, names them all, and counts a file two entries match once (E5)', async () => {
    builder.areas.push({ file: 'hidden_two.are', area: FIXTURE_AREAS[2].area }, { file: 'hiddenness.are', area: FIXTURE_AREAS[2].area });
    const { map, withheld } = await read({ withhold: ['hidden*', 'hidden.are', 'town.are'] });
    expect(withheld).toEqual(['town.are', 'hidden.are', 'hidden_two.are', 'hiddenness.are']);
    expect(areaIds(map)).toEqual(['ma-hills']);
    expect(fileRequests()).toEqual(['/api/areas/hills.are']);
  });

  it('refuses a prefix that matches no listed file, and never matches inside a name (E5)', async () => {
    const failed = await failure(read({ withhold: ['arkane_*', 'idden*'] }));
    expect(failed.extra).toEqual({ unmatched: ['arkane_*', 'idden*'] });
    expect(fileRequests()).toEqual([]);
  });

  it('refuses when nothing is left to load', async () => {
    const failed = await failure(read({ withhold: ['town.are', 'hills.are', 'hidden.are'] }));
    expect(failed).toMatchObject({ reason: 'source-invalid', message: expect.stringContaining('no area file to load') });
  });

  it('refuses the whole load when the Builder itself flags a file with an error, naming up to ten, without asking for files (E4)', async () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ file: `broken${i}.are`, error: 'does not parse' }));
    builder.reply = (route) => (route === '/api/areas' ? { body: { areas: [{ file: 'town.are' }, ...many] } } : undefined);
    const failed = await failure(read());
    expect(failed.reason).toBe('source-invalid');
    expect(failed.message).toContain('13 area files in the Builder have errors');
    expect(failed.extra).toEqual({ files: many.slice(0, 10).map((m) => m.file), more: 3 });
    expect(fileRequests()).toEqual([]);

    builder.reply = (route) => (route === '/api/areas' ? { body: { areas: [{ file: 'town.are' }, { file: 'hills.are', error: 'x' }] } } : undefined);
    expect((await failure(read())).message).toContain('1 area file in the Builder has errors');
  });

  it('does not mind an error on a file that is withheld', async () => {
    builder.reply = (route) => (route === '/api/areas' ? { body: { areas: [{ file: 'town.are' }, { file: 'hidden.are', error: 'does not parse' }, { file: 'hills.are', error: null }, { file: 'x.are', error: '' }] } } : undefined);
    builder.areas.push({ file: 'x.are', area: FIXTURE_AREAS[2].area });
    const { map } = await read({ withhold: ['hidden.are'] });
    expect(areaIds(map)).toContain('ma-town');
  });

  it.each([
    ['not an object', [1, 2]],
    ['no list', { nope: true }],
    ['an entry that is not an object', { areas: ['town.are'] }],
    ['an entry with no file name', { areas: [{ name: 'x' }] }],
    ['a file name with a path', { areas: [{ file: '../etc/passwd' }] }],
    ['a file name with a separator', { areas: [{ file: 'a/b.are' }] }],
    ['a dot name', { areas: [{ file: '..' }] }],
    ['an empty file name', { areas: [{ file: '' }] }],
    ['a control character in a file name', { areas: [{ file: 'a\u0001.are' }] }],
  ])('refuses a malformed area list: %s', async (_name, body) => {
    builder.reply = (route) => (route === '/api/areas' ? { body } : undefined);
    expect((await failure(read())).reason).toBe('source-invalid');
    expect(fileRequests()).toEqual([]);
  });

  it(`refuses a list of more than ${MAX_AREAS} areas (and honours a smaller cap)`, async () => {
    builder.reply = (route) => (route === '/api/areas' ? { body: { areas: Array.from({ length: MAX_AREAS + 1 }, (_, i) => ({ file: `a${i}.are` })) } } : undefined);
    expect((await failure(read())).message).toContain(`more than ${MAX_AREAS} areas`);
    builder.reply = () => undefined;
    expect((await failure(read({ limits: { areas: 2 } }))).message).toContain('more than 2 areas');
  });

  it('reports a Builder that answers an error, that cannot be reached, or that redirects, as unreadable', async () => {
    builder.reply = () => ({ status: 500, body: {} });
    expect(await failure(read())).toMatchObject({ reason: 'source-unreadable', message: expect.stringContaining('it answered 500') });
    builder.reply = () => ({ status: 302, headers: { location: 'http://127.0.0.1:1/elsewhere' }, body: {} });
    expect((await failure(read())).reason).toBe('source-unreadable');
    await builder.stop();
    expect(await failure(read())).toMatchObject({ reason: 'source-unreadable', message: expect.stringContaining('could not be reached') });
    builder = await startFakeBuilder(); // so afterEach has a server to stop
  });

  it('refuses an answer with no body at all as not JSON', async () => {
    builder.reply = (route) => (route === '/api/areas' ? { status: 204 } : undefined);
    expect(await failure(read())).toMatchObject({ reason: 'source-invalid', message: expect.stringContaining('not JSON') });
  });

  it('reports an answer that is cut off half way as unreadable, and one that stalls half way as a timeout', async () => {
    builder.reply = (route) => (route === '/api/areas' ? { cutOff: true } : undefined);
    expect(await failure(read())).toMatchObject({ reason: 'source-unreadable', message: expect.stringContaining('cut off') });
    builder.reply = (route) => (route === '/api/areas' ? { stall: true } : undefined);
    expect(await failure(read({ requestTimeoutMs: 80 }))).toMatchObject({ reason: 'source-timeout', message: expect.stringContaining('did not answer in time') });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 80);
    expect((await failure(read({}, controller.signal))).reason).toBe('source-timeout');
  });

  it('reports a file the list names but the Builder no longer has as unreadable (E4)', async () => {
    builder.reply = (route) => (route === '/api/areas/hills.are' ? { status: 404, body: { error: 'gone' } } : undefined);
    expect(await failure(read())).toMatchObject({ reason: 'source-unreadable', message: expect.stringContaining('answered 404') });
  });

  it.each([
    ['an answer that is not JSON', { raw: 'not json' }],
    ['a file that names another file', { body: { file: 'other.are', area: {}, baseHash: 'h' } }],
    ['a file with no area', { body: { file: 'hills.are', baseHash: 'h' } }],
    ['a file whose area is a list', { body: { file: 'hills.are', area: [], baseHash: 'h' } }],
    ['a file that is not an object', { body: [] }],
  ])('refuses %s as source-invalid', async (_name, answer) => {
    builder.reply = (route) => (route === '/api/areas/hills.are' ? answer : undefined);
    expect((await failure(read())).reason).toBe('source-invalid');
  });

  it('refuses an area that cannot be converted to a map', async () => {
    builder.reply = (route) => (route === '/api/areas/hills.are' ? { body: { file: 'hills.are', area: {}, baseHash: 'h' } } : undefined);
    expect((await failure(read())).reason).toBe('source-invalid');
  });

  it('refuses a converted map that is bigger than the cap (E6)', async () => {
    expect(await failure(read({ maxMapBytes: 200 }))).toMatchObject({ reason: 'source-invalid', message: expect.stringContaining('larger than') });
  });

  it('refuses answers over the caps: a list, a file, and the files together, with or without a declared length (E4)', async () => {
    expect((await failure(read({ limits: { listBytes: 20 } }))).message).toContain('too large');
    expect((await failure(read({ limits: { areaBytes: 200 } }))).message).toContain('too large');
    expect((await failure(read({ limits: { totalBytes: 600 } }))).message).toContain('together are too large');

    builder.reply = (route) => (route === '/api/areas' ? { body: { areas: [{ file: 'town.are' }] }, headers: { 'transfer-encoding': 'chunked' } } : undefined);
    expect((await failure(read({ limits: { listBytes: 10 } }))).message).toContain('too large');
  });

  it('refuses an answer whose declared length is over the cap without reading it', async () => {
    const fetchFn = async () => new Response('{"areas":[]}', { headers: { 'content-length': '99999999' } });
    expect((await failure(read({ fetchFn }))).message).toContain('too large');
  });

  it('asks for at most four files at a time, and asks for each file once', async () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ file: `town${i}.are`, area: FIXTURE_AREAS[0].area }));
    await builder.stop();
    builder = await startFakeBuilder(many);
    builder.reply = (route) => (route.startsWith('/api/areas/') ? undefined : undefined);
    const slowed = builder.reply;
    builder.reply = (route) => (slowed(route) ?? (route === '/api/areas' ? undefined : undefined));
    // answer every file slowly so the requests overlap
    builder.reply = (route) => (route !== '/api/areas' ? { delayMs: 30, body: { file: decodeURIComponent(route.slice('/api/areas/'.length)), area: FIXTURE_AREAS[0].area, baseHash: 'h' } } : undefined);
    await read().catch(() => undefined); // the same area ten times may not make a valid map; only the requests matter here
    expect(builder.maxInFlight).toBeLessThanOrEqual(CONCURRENCY);
    expect(builder.maxInFlight).toBeGreaterThan(1);
    expect(fileRequests().sort()).toEqual(many.map((m) => `/api/areas/${m.file}`).sort());
  });

  it('stops the other requests when one file fails, and reports that failure', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ file: `f${i}.are`, area: FIXTURE_AREAS[0].area }));
    await builder.stop();
    builder = await startFakeBuilder(many);
    builder.reply = (route) => (route === '/api/areas/f1.are' ? { status: 500, body: {} } : route !== '/api/areas' ? { delayMs: 40, body: { file: decodeURIComponent(route.slice('/api/areas/'.length)), area: FIXTURE_AREAS[0].area, baseHash: 'h' } } : undefined);
    expect(await failure(read())).toMatchObject({ reason: 'source-unreadable', message: expect.stringContaining('answered 500') });
    expect(fileRequests().length).toBeLessThan(12);
  });

  it('asks for a file by its encoded name', async () => {
    builder.areas.push({ file: 'odd name.are', area: FIXTURE_AREAS[1].area });
    const { map } = await read({ withhold: ['hidden.are', 'hills.are', 'town.are'] });
    expect(builder.requests).toContain('/api/areas/odd%20name.are');
    expect(areaIds(map)).toEqual(['ma-odd-name']);
  });

  it('stops with the timeout failure when the overall deadline passes, and when one request is too slow (E16)', async () => {
    builder.reply = () => ({ hang: true });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 60);
    expect(await failure(read({}, controller.signal))).toMatchObject({ reason: 'source-timeout', message: expect.stringContaining('too long') });
    expect(await failure(read({ requestTimeoutMs: 60 }))).toMatchObject({ reason: 'source-timeout', message: expect.stringContaining('did not answer in time') });
    builder.reply = (route) => (route === '/api/areas' ? undefined : { hang: true });
    expect((await failure(read({ requestTimeoutMs: 60 }))).reason).toBe('source-timeout');
  });

  it('stops before the first request when the deadline has already passed', async () => {
    const controller = new AbortController();
    controller.abort();
    expect((await failure(read({}, controller.signal))).reason).toBe('source-timeout');
    expect(builder.requests).toEqual([]);
  });

  it('stops after the files arrive when the deadline passes before conversion', async () => {
    const controller = new AbortController();
    builder.reply = (route) => (route === '/api/areas/town.are' ? undefined : undefined);
    const original = builder.reply;
    builder.reply = (route) => {
      if (route === '/api/areas/hidden.are') controller.abort();
      return original(route);
    };
    expect((await failure(read({ withhold: ['town.are', 'hills.are'] }, controller.signal))).reason).toBe('source-timeout');
  });

  it('writes the date it was given into the map', async () => {
    const { map } = await read({ today: () => '2031-02-03' });
    expect(JSON.stringify(map)).toContain('2031-02-03');
  });
});
