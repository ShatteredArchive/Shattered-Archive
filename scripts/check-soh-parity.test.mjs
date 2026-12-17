// node --test scripts/check-soh-parity.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FILES, SOURCE, compare, copyOf, header } from './check-soh-parity.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-soh-parity.mjs');
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'soh-parity-'));
const target = (mobile, name) => path.join(mobile, 'features', 'session-log', name);
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });

describe('copyOf', () => {
  it('puts a header naming the source in front of a TypeScript file and normalises line endings', () => {
    assert.equal(copyOf('soh-gate.ts', 'export const a = 1;\r\n'), `${header('soh-gate.ts')}export const a = 1;\n`);
  });
  it('copies the cases whole, with no header (JSON has no comments)', () => {
    assert.equal(copyOf('soh-gate.cases.json', '{"a":1}\r\n'), '{"a":1}\n');
  });
  it('refuses a source that imports something the phone copy could not resolve', () => {
    assert.throws(() => copyOf('soh-gate.ts', "import { x } from './strip-ansi.js';\n"), /cannot resolve/);
  });
});

describe('compare', () => {
  it('names what is missing or changed, writes it only when asked, and ignores line endings', () => {
    const mobile = folder();
    assert.deepEqual(compare(SOURCE, mobile), FILES);
    assert.equal(fs.existsSync(target(mobile, 'soh-gate.ts')), false);
    assert.deepEqual(compare(SOURCE, mobile, true), FILES);
    assert.deepEqual(compare(SOURCE, mobile), []);
    const file = target(mobile, 'session-log-records.ts');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    assert.deepEqual(compare(SOURCE, mobile), []);
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}// edited on the phone\n`);
    assert.deepEqual(compare(SOURCE, mobile), ['session-log-records.ts']);
    const cases = target(mobile, 'soh-gate.cases.json');
    fs.writeFileSync(cases, fs.readFileSync(cases, 'utf8').replace('"scenarios"', '"scenarios_x"'));
    assert.deepEqual(compare(SOURCE, mobile), ['session-log-records.ts', 'soh-gate.cases.json']);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
});

describe('the command line', () => {
  it('says there is nothing to check, and succeeds, when there is no phone app', () => {
    const result = run('--mobile', path.join(os.tmpdir(), 'no-such-phone-app-folder'));
    assert.equal(result.status, 0);
    assert.match(result.stdout, /nothing to check/);
  });

  it('fails with the differing names when a copy is missing, and --write makes it pass', () => {
    const mobile = folder();
    const missing = run('--mobile', mobile);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /soh-gate\.ts/);
    const written = run('--mobile', mobile, '--write');
    assert.equal(written.status, 0);
    assert.match(written.stdout, /wrote/);
    const clean = run('--mobile', mobile);
    assert.equal(clean.status, 0);
    assert.match(clean.stdout, /OK/);
    fs.rmSync(mobile, { recursive: true, force: true });
  });

  it('refuses an argument it does not know', () => {
    const result = run('--nope');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /unknown argument: --nope/);
  });
});
