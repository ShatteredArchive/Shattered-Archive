import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MAX_SUGGESTIONS, suggestNames } from './suggest.js';

// Every name here is invented.
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'suggest-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

it('offers folders and cards that start with what was typed, once each, in order', async () => {
  await mkdir(path.join(dir, 'Testvorn'));
  await mkdir(path.join(dir, 'Kessa'));
  await writeFile(path.join(dir, 'Testfile.md'), '');
  expect(await suggestNames('te', ['testvorn', 'Teodric', 'Aubade'], dir)).toEqual(['Teodric', 'testvorn']);
});

it('makes do with the cards when there is no player folder', async () => {
  expect(await suggestNames('Au', ['Aubade'], undefined)).toEqual(['Aubade']);
  expect(await suggestNames('Au', ['Aubade'], path.join(dir, 'gone'))).toEqual(['Aubade']);
});

it('stops at the limit', async () => {
  const names = Array.from({ length: MAX_SUGGESTIONS + 3 }, (_, i) => `Name${String.fromCharCode(97 + i)}`);
  expect(await suggestNames('na', names, undefined)).toEqual(names.slice(0, MAX_SUGGESTIONS));
});
