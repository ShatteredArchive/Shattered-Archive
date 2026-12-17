// node --test scripts/check-locator-parity.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { FILES, SOURCE, compare, copyOf, header } from './check-locator-parity.mjs';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'locator-parity-'));
const target = (mobile, name) => path.join(mobile, 'features', 'world-map', 'locate', name);

describe('copyOf', () => {
  it('points the schema import at the phone’s own and says where the file came from', () => {
    const copy = copyOf('locator.ts', "import { DIRECTIONS } from '../schema.js';\r\nexport const a = 1;\r\n");
    assert.equal(copy, `${header('locator.ts')}import { DIRECTIONS } from './schema';\nexport const a = 1;\n`);
  });
  it('points an import of another copied file at the copy', () => {
    const copy = copyOf('locator.ts', "import { exitMask } from './fingerprint.js';\n");
    assert.equal(copy, `${header('locator.ts')}import { exitMask } from './fingerprint';\n`);
  });
  it('copies the cases whole', () => {
    assert.equal(copyOf('cases.json', '{"a":1}\r\n'), '{"a":1}\n');
  });
  it('refuses an import the phone cannot resolve', () => {
    assert.throws(() => copyOf('locator.ts', "import { x } from './replay.js';\n"), /cannot resolve/);
  });
});

describe('compare', () => {
  it('names what is missing or changed, writes it only when asked, and ignores line endings', () => {
    const mobile = folder();
    assert.deepEqual(compare(SOURCE, mobile), FILES);
    assert.equal(fs.existsSync(target(mobile, 'locator.ts')), false);
    assert.deepEqual(compare(SOURCE, mobile, true), FILES);
    assert.deepEqual(compare(SOURCE, mobile), []);
    const file = target(mobile, 'roomText.ts');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    assert.deepEqual(compare(SOURCE, mobile), []);
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}// edited on the phone\n`);
    assert.deepEqual(compare(SOURCE, mobile), ['roomText.ts']);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
});
