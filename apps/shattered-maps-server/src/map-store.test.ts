import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ApiError } from './errors.js';
import { MapStore, PREVIOUS_COPY_FILE, WORKING_COPY_FILE, initialCopy } from './map-store.js';
import { edited, sampleArranged, sampleLog, sampleMap } from './testing/map-fixture.js';

let dir: string;
const file = () => path.join(dir, WORKING_COPY_FILE);
const next = (title = 'The Gate') => ({ map: edited((m) => (m.continents[0].areas[0].subzones[0].rooms[0].title = title)), log: sampleLog(), arranged: sampleArranged() });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-store-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('MapStore reads', () => {
  it('is empty at revision 0 before anything is saved, and serves that as a body', () => {
    const store = new MapStore(dir);
    expect(store.read()).toEqual(initialCopy());
    const { revision, text } = store.body();
    expect(revision).toBe(0);
    expect(JSON.parse(text)).toMatchObject({ revision: 0, savedAt: null, map: { continents: [] }, log: { decisions: [] } });
  });

  it('creates the data folder, and removes a temp file a dead write left behind', () => {
    const nested = path.join(dir, 'a', 'b');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, `${WORKING_COPY_FILE}.tmp`), 'half a file');
    new MapStore(nested);
    expect(fs.existsSync(path.join(nested, `${WORKING_COPY_FILE}.tmp`))).toBe(false);
    new MapStore(path.join(dir, 'fresh'));
    expect(fs.existsSync(path.join(dir, 'fresh'))).toBe(true);
  });

  it('never puts who saved in the body it serves', () => {
    const store = new MapStore(dir);
    store.commit(next(), 'acct-private-id', new Date('2026-12-25T12:00:00Z'));
    expect(store.body().text).not.toContain('acct-private-id');
    expect(store.body().text).not.toContain('savedBy');
  });

  it('builds the body once per revision', () => {
    const store = new MapStore(dir);
    store.commit(next(), 'a');
    const first = store.body().text;
    expect(store.body().text).toBe(first);
    store.commit(next('The Gate 2'), 'a');
    expect(store.body().text).not.toBe(first);
    expect(store.body().revision).toBe(2);
  });
});

describe('MapStore commits', () => {
  it('raises the revision by one each time, stamps who and when, and reads the same from a fresh store', () => {
    const store = new MapStore(dir);
    const one = store.commit(next(), 'acct-1', new Date('2026-12-25T12:00:00Z'));
    expect(one).toMatchObject({ revision: 1, savedAt: '2026-12-25T12:00:00.000Z', savedBy: 'acct-1' });
    expect(store.commit(next('Two'), 'acct-2').revision).toBe(2);
    const fresh = new MapStore(dir).read();
    expect(fresh.revision).toBe(2);
    expect(fresh.savedBy).toBe('acct-2');
    expect(fresh.map.continents[0].areas[0].subzones[0].rooms[0].title).toBe('Two');
    expect(fs.existsSync(`${file()}.tmp`)).toBe(false);
  });

  it('keeps the copy it replaced as the previous copy, once', () => {
    const store = new MapStore(dir);
    store.commit(next('One'), 'a');
    expect(fs.existsSync(path.join(dir, PREVIOUS_COPY_FILE))).toBe(false);
    store.commit(next('Two'), 'a');
    store.commit(next('Three'), 'a');
    const prev = JSON.parse(fs.readFileSync(path.join(dir, PREVIOUS_COPY_FILE), 'utf8'));
    expect(prev.revision).toBe(2);
    expect(prev.map.continents[0].areas[0].subzones[0].rooms[0].title).toBe('Two');
  });

  it('leaves the stored copy exactly as it was when the write fails (E27)', () => {
    const store = new MapStore(dir);
    store.commit(next('One'), 'a');
    const before = fs.readFileSync(file(), 'utf8');
    fs.mkdirSync(`${file()}.tmp`); // a directory where the temp file goes: the write cannot happen
    expect(() => store.commit(next('Two'), 'a')).toThrow();
    expect(fs.readFileSync(file(), 'utf8')).toBe(before);
    expect(store.read().revision).toBe(1);
  });

  it('picks up a copy the host put in place while the server is running (import-map)', () => {
    const store = new MapStore(dir);
    expect(store.read().revision).toBe(0);
    new MapStore(dir).commit(next('From the host'), 'host-cli');
    expect(store.read().revision).toBe(1);
    expect(store.body().text).toContain('From the host');
  });
});

describe('MapStore with a file it cannot read', () => {
  it.each([
    ['not JSON', 'garbage'],
    ['not an object', '5'],
    ['a bad revision', JSON.stringify({ ...initialCopy(), revision: -1 })],
    ['a bad savedAt', JSON.stringify({ ...initialCopy(), savedAt: 5 })],
    ['a bad savedBy', JSON.stringify({ ...initialCopy(), savedBy: 5 })],
    ['a map that is not valid', JSON.stringify({ ...initialCopy(), map: { version: 9 } })],
  ])('answers 503 and does not touch it (%s)', (_name, text) => {
    fs.writeFileSync(file(), text);
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = new MapStore(dir);
    for (const attempt of [() => store.read(), () => store.body(), () => store.commit(next(), 'a')]) {
      try {
        attempt();
        throw new Error('was not refused');
      } catch (e) {
        expect(e).toBeInstanceOf(ApiError);
        expect(e).toMatchObject({ status: 503, code: 'store-unreadable' });
      }
    }
    expect(fs.readFileSync(file(), 'utf8')).toBe(text);
    errors.mockRestore();
  });

  it('reads again once the file is fixed, with no restart', () => {
    fs.writeFileSync(file(), 'garbage');
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = new MapStore(dir);
    expect(() => store.read()).toThrow();
    errors.mockRestore();
    fs.rmSync(file());
    expect(store.read().revision).toBe(0);
  });
});

describe('MapStore.withLock', () => {
  it('runs the calls one after the other, in order, even when the first is slow', async () => {
    const store = new MapStore(dir);
    const order: string[] = [];
    const first = store.withLock(async () => {
      order.push('first start');
      await new Promise((r) => setTimeout(r, 30));
      order.push('first end');
      return 1;
    });
    const second = store.withLock(() => {
      order.push('second');
      return 2;
    });
    expect(await Promise.all([first, second])).toEqual([1, 2]);
    expect(order).toEqual(['first start', 'first end', 'second']);
  });

  it('carries on with the next call after one fails, and reports the failure to its own caller', async () => {
    const store = new MapStore(dir);
    const failing = store.withLock(() => {
      throw new Error('boom');
    });
    const after = store.withLock(() => 'still runs');
    await expect(failing).rejects.toThrow('boom');
    await expect(after).resolves.toBe('still runs');
  });
});

describe('MapStore with decimal positions (free placement)', () => {
  it('reads back a copy saved with decimals, whatever the flag says now, so turning the flag off never locks the file', () => {
    const store = new MapStore(dir);
    const map = edited((m) => {
      m.continents[0].areas[0].placement = { x: 0.5, y: 0, w: 2.25, h: 1 };
      m.continents[0].areas[0].subzones[0].rooms[1].coords = { x: 1.25, y: 0.5, z: 0 };
    });
    const arranged = { continents: {}, areas: { 'a-fields': { x: 0.5, y: 1, w: 2.25, h: 1 } }, rooms: { 'r-barn': { x: 2.75, y: 0, z: 0 } } };
    store.commit({ map, log: sampleLog(), arranged }, 'a');
    const fresh = new MapStore(dir).read();
    expect(fresh.map.continents[0].areas[0].placement).toEqual({ x: 0.5, y: 0, w: 2.25, h: 1 });
    expect(fresh.arranged.rooms['r-barn']).toEqual({ x: 2.75, y: 0, z: 0 });
  });
});

describe('sample map', () => {
  it('is a valid map (the other tests rely on it)', () => {
    expect(() => new MapStore(dir).commit({ map: sampleMap(), log: sampleLog(), arranged: sampleArranged() }, 'a')).not.toThrow();
  });
});

describe('MapStore authors', () => {
  const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), 'authors-'));
  const stored = { map: sampleMap(), log: sampleLog(), arranged: sampleArranged() };
  const copyOf = (d: string) => path.join(d, WORKING_COPY_FILE);

  it('stores them, keeps them through a commit that names none, and reads a copy without them as having none', () => {
    const d = fresh();
    new MapStore(d).commit({ ...stored, authors: { 'room:r-gate': 'me', 'room:gone': 'me' } }, 'me');
    const store = new MapStore(d);
    expect(store.read().authors).toEqual({ 'room:r-gate': 'me' });
    store.commit(stored, 'other');
    expect(store.read().authors).toEqual({ 'room:r-gate': 'me' });
    expect(store.body().text).not.toContain('authors');

    const raw = JSON.parse(fs.readFileSync(copyOf(d), 'utf8'));
    delete raw.authors;
    fs.writeFileSync(copyOf(d), JSON.stringify(raw));
    expect(new MapStore(d).read().authors).toEqual({});
  });

  it.each([[['a']], [{ 'room:r-gate': 5 }], ['text'], [null]])('refuses a copy whose authors are %j', (authors) => {
    const d = fresh();
    new MapStore(d).commit(stored, 'me');
    const raw = JSON.parse(fs.readFileSync(copyOf(d), 'utf8'));
    fs.writeFileSync(copyOf(d), JSON.stringify({ ...raw, authors }));
    expect(() => new MapStore(d).read()).toThrow();
  });
});

describe('MapStore named routes', () => {
  const route = { id: 'rt', name: 'Across', rooms: ['r-gate', 'r-barn'], waypoints: [], areaIds: ['a-fields'] };
  const stored = { map: sampleMap(), log: sampleLog(), arranged: sampleArranged() };
  const seededDir = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'routes-'));
    new MapStore(d).commit({ ...stored, routes: [route] }, 'me');
    return d;
  };

  it('keeps the routes across a save that says nothing of them, and reads a copy from before them as none', () => {
    const d = seededDir();
    const store = new MapStore(d);
    store.commit(stored, 'me');
    expect(store.read().routes).toEqual([route]);
    expect(store.body().text).not.toContain('Across');

    const file = path.join(d, WORKING_COPY_FILE);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete raw.routes;
    fs.writeFileSync(file, JSON.stringify(raw));
    expect(new MapStore(d).read().routes).toEqual([]);
  });

  it.each([['text'], [[{ id: 'rt' }]]])('refuses a copy whose routes are %j', (routes) => {
    const d = seededDir();
    const file = path.join(d, WORKING_COPY_FILE);
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), routes }));
    expect(() => new MapStore(d).read()).toThrow(expect.objectContaining({ status: 503 }));
  });
});
