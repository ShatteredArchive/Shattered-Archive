import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { MapStore, PREVIOUS_COPY_FILE } from '../map-store.js';
import { edited, sampleArranged, sampleLog, sampleMap, subzoneOf } from '../testing/map-fixture.js';
import { runImportMap } from './import-map.js';

let dir: string;
let data: string;
let out: string[];
let err: string[];
const io = () => ({ out: (l: string) => out.push(l), err: (l: string) => err.push(l) });
const file = (name: string, value: unknown) => {
  const p = path.join(dir, name);
  fs.writeFileSync(p, typeof value === 'string' ? value : JSON.stringify(value));
  return p;
};
const run = (...argv: string[]) => runImportMap(['--world', 'dsl', ...argv], { DATA_DIR: data }, io(), new Date('2026-12-25T10:00:00Z'));
const worldFolder = (id: string) => path.join(data, 'worlds', id);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-import-'));
  data = path.join(dir, 'data');
  out = [];
  err = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('import-map', () => {
  it('puts the first working copy in place as revision 1 by the host, with an audit line', async () => {
    expect(await run(file('map.json', sampleMap()))).toBe(0);
    expect(out).toEqual(['imported 1 continents into dsl as revision 1']);
    const copy = new MapStore(worldFolder('dsl')).read();
    expect(copy).toMatchObject({ revision: 1, savedBy: 'host-cli', savedAt: '2026-12-25T10:00:00.000Z' });
    expect(copy.log.decisions).toEqual([]);
    const audit = fs.readFileSync(path.join(data, 'audit.jsonl'), 'utf8');
    expect(JSON.parse(audit.trim())).toMatchObject({ action: 'import', world: 'dsl', accountId: 'host-cli', revision: 1 });
  });

  it('reads the review log and the seed record when they are given', async () => {
    expect(await run(file('map.json', sampleMap()), '--log', file('log.json', sampleLog()), '--arranged', file('arr.json', sampleArranged()))).toBe(0);
    const copy = new MapStore(worldFolder('dsl')).read();
    expect(copy.log).toEqual(sampleLog());
    expect(copy.arranged).toEqual(sampleArranged());
  });

  it('refuses to overwrite a saved copy without --replace, and with it keeps the old one as the previous copy', async () => {
    await run(file('map.json', sampleMap()));
    out.length = 0;
    const other = edited((m) => (subzoneOf(m, 's-fields').name = 'Renamed'));
    expect(await run(file('other.json', other))).toBe(1);
    expect(err[0]).toContain('revision 1');
    expect(err[0]).toContain('--replace');
    expect(new MapStore(worldFolder('dsl')).read().revision).toBe(1);

    expect(await run(file('other.json', other), '--replace')).toBe(0);
    expect(new MapStore(worldFolder('dsl')).read().revision).toBe(2);
    expect(JSON.parse(fs.readFileSync(path.join(worldFolder('dsl'), PREVIOUS_COPY_FILE), 'utf8')).revision).toBe(1);
  });

  it('refuses a map that is not valid, naming why, and writes nothing', async () => {
    expect(await run(file('bad.json', { version: 1, continents: 'x', links: [] }))).toBe(1);
    expect(err[0]).toContain('The map is not valid');
    expect(fs.existsSync(path.join(worldFolder('dsl'), 'working-copy.json'))).toBe(false);
  });

  it('refuses a file that is missing, one that is not JSON, and a bad log', async () => {
    expect(await run(path.join(dir, 'nope.json'))).toBe(1);
    expect(await run(file('junk.json', '{ nope'))).toBe(1);
    expect(await run(file('map.json', sampleMap()), '--log', file('badlog.json', { version: 9 }))).toBe(1);
    expect(err.join('\n')).toContain('log must be an object with version 1');
  });

  it('puts the copy in the world named and leaves the other world empty (E10)', async () => {
    expect(await runImportMap(['--world', 'sandbox', file('map.json', sampleMap())], { DATA_DIR: data }, io(), new Date('2026-12-25T10:00:00Z'))).toBe(0);
    expect(out).toEqual(['imported 1 continents into sandbox as revision 1']);
    expect(new MapStore(worldFolder('sandbox')).read().revision).toBe(1);
    expect(new MapStore(worldFolder('dsl')).read().revision).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(data, 'audit.jsonl'), 'utf8').trim())).toMatchObject({ action: 'import', world: 'sandbox' });
  });

  it.each([['--world'], ['--world', 'DSL'], ['--world', 'dsl/..'], ['--world', '__proto__'], ['--world', '']])('prints the usage for a missing or unknown world %j and writes nothing (E1)', async (...flags) => {
    expect(await runImportMap([...flags, file('map.json', sampleMap())], { DATA_DIR: data }, io())).toBe(2);
    expect(err[0]).toContain('usage: import-map --world');
    expect(fs.existsSync(data)).toBe(false);
  });

  it('prints the usage when no world is given', async () => {
    expect(await runImportMap([file('map.json', sampleMap())], { DATA_DIR: data }, io())).toBe(2);
    expect(err[0]).toContain('usage: import-map --world');
  });

  it.each([[[]], [['--replace']], [['--world', 'dsl']], [['--world', 'dsl', 'a.json', 'b.json']], [['--world', 'dsl', 'a.json', '--log']], [['--world', 'dsl', 'a.json', '--frobnicate']]])('prints the usage for %j', async (argv) => {
    expect(await runImportMap(argv as string[], { DATA_DIR: data }, io())).toBe(2);
    expect(err[0]).toContain('usage: import-map');
  });

  it('refuses a bad environment value', async () => {
    expect(await runImportMap(['--world', 'dsl', file('map.json', sampleMap())], { DATA_DIR: data, MAX_MAP_BYTES: '1' }, io())).toBe(1);
    expect(err[0]).toContain('MAX_MAP_BYTES');
  });
});
