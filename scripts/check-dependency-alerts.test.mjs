// node --test scripts/check-dependency-alerts.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  compareVersions,
  evaluate,
  inRange,
  lockVersions,
  main,
  openAlerts,
  readAlerts,
  readOverrides,
  staleOverrides,
} from './check-dependency-alerts.mjs';

const alert = (number, pkg, range, fixed = '9.9.9') => ({
  number,
  severity: 'high',
  package: pkg,
  range,
  fixed,
  ghsa: `GHSA-test-${number}`,
});

const LOCK = [
  "lockfileVersion: '9.0'",
  '',
  'importers:',
  '  .:',
  '    devDependencies:',
  '      left:',
  '        version: 1.0.0',
  '',
  'packages:',
  '',
  '  left@1.0.0:',
  '    resolution: {integrity: sha512-x}',
  '',
  '  left@2.5.0:',
  '    resolution: {integrity: sha512-y}',
  '',
  "  '@scope/right@3.0.0-beta.1':",
  '    resolution: {integrity: sha512-z}',
  '',
  'snapshots:',
  '',
  '  ghost@1.0.0: {}',
  '',
].join('\n');

const WORKSPACE = [
  'packages:',
  '  - apps/*',
  'overrides:',
  '  # a comment',
  "  left@^1.0.0: '1.0.0'",
  "  '@scope/right': 3.0.0 # trailing comment",
  "  parent>child: '^4.0.0'",
  'minimumReleaseAge: 1440',
  '  left: 0.0.1',
].join('\n');

describe('inRange', () => {
  it('applies every comparison operator, and all clauses of a range', () => {
    assert.equal(inRange('1.2.3', '<= 1.2.3'), true);
    assert.equal(inRange('1.2.3', '< 1.2.3'), false);
    assert.equal(inRange('1.2.3', '>= 1.2.3'), true);
    assert.equal(inRange('1.2.3', '> 1.2.3'), false);
    assert.equal(inRange('1.2.3', '= 1.2.3'), true);
    assert.equal(inRange('1.5.0', '>= 1.0.0, < 2.0.0'), true);
    assert.equal(inRange('2.0.0', '>= 1.0.0, < 2.0.0'), false);
  });
  it('orders a prerelease before its release', () => {
    assert.equal(inRange('5.0.0', '>= 5.0.0-beta.0, < 7.1.0'), true);
    assert.equal(inRange('7.1.0-rc.1', '< 7.1.0'), true);
    assert.equal(compareVersions('1.0.0-alpha', '1.0.0-beta'), -1);
    assert.equal(compareVersions('1.0.0-beta', '1.0.0-alpha'), 1);
    assert.equal(compareVersions('1.0.0', '1.0.0-beta'), 1);
    assert.equal(compareVersions('1.0.0+build', '1.0.0'), 0);
  });
  it('refuses a range it cannot read instead of calling it clean', () => {
    assert.throws(() => inRange('1.0.0', '~1.0.0'), /does not understand/);
  });
});

describe('lockVersions and readOverrides', () => {
  it('takes versions from the packages section only', () => {
    const v = lockVersions(LOCK);
    assert.deepEqual([...v.get('left')], ['1.0.0', '2.5.0']);
    assert.deepEqual([...v.get('@scope/right')], ['3.0.0-beta.1']);
    assert.equal(v.has('ghost'), false);
  });
  it('reads selectors with a range, a quoted scope and a parent, and stops at the next key', () => {
    assert.deepEqual(readOverrides(WORKSPACE), [
      { selector: 'left@^1.0.0', name: 'left', version: '1.0.0' },
      { selector: '@scope/right', name: '@scope/right', version: '3.0.0' },
      { selector: 'parent>child', name: 'child', version: '^4.0.0' },
    ]);
  });
});

describe('openAlerts and staleOverrides', () => {
  it('keeps an alert open while one of two resolved copies is inside the range', () => {
    const open = openAlerts([alert(1, 'left', '< 2.0.0'), alert(2, 'left', '< 1.0.0'), alert(3, 'gone', '< 9.0.0')], lockVersions(LOCK));
    assert.deepEqual(open.map((a) => [a.number, a.versions]), [[1, ['1.0.0']]]);
  });
  it('names an override that pins a flagged version, and skips a range value', () => {
    const stale = staleOverrides(readOverrides(WORKSPACE), [alert(1, 'left', '< 1.0.1'), alert(2, 'child', '< 9.0.0')]);
    assert.deepEqual(stale.map((o) => o.selector), ['left@^1.0.0']);
  });
});

describe('evaluate', () => {
  const alerts = [alert(1, 'left', '< 2.0.0'), alert(2, '@scope/right', '< 1.0.0')];
  const base = { alerts, versions: lockVersions(LOCK), overrides: readOverrides(WORKSPACE) };

  it('fails a package that must be clear and is not, and passes one that is', () => {
    assert.deepEqual(evaluate({ ...base, mustClear: ['@scope/right'] }).failures, []);
    const { failures } = evaluate({ ...base, mustClear: ['left'] });
    assert.deepEqual(failures, ['left: still open (1)', 'override left@^1.0.0 pins a flagged 1.0.0']);
  });
  it('fails a misspelt package instead of passing it', () => {
    assert.match(evaluate({ ...base, mustClear: ['lfet'] }).failures[0], /no alert names it/);
  });
  it('fails an open alert that is not allowed, and a stale override even when the alert is allowed', () => {
    assert.deepEqual(evaluate({ ...base, allowOpen: [] }).failures, [
      'open and not allowed: 1',
      'override left@^1.0.0 pins a flagged 1.0.0',
    ]);
    assert.deepEqual(evaluate({ ...base, overrides: [], allowOpen: [1] }).failures, []);
  });
});

describe('readAlerts', () => {
  const raw = (number, state = 'open') => ({
    number,
    state,
    dependency: { package: { name: 'left' } },
    security_advisory: { severity: 'low', ghsa_id: 'GHSA-test-raw' },
    security_vulnerability: { vulnerable_version_range: '< 1.0.0', first_patched_version: null },
  });
  it('reads concatenated API pages, drops alerts that are not open and keeps a missing fix as null', () => {
    const got = readAlerts(`${JSON.stringify([raw(1)])}\n${JSON.stringify([raw(2), raw(3, 'fixed')])}`);
    assert.deepEqual(got.map((a) => [a.number, a.fixed]), [[1, null], [2, null]]);
  });
  it('reads a file saved with a byte-order mark', () => {
    const got = readAlerts(`\uFEFF${JSON.stringify([raw(4)])}`);
    assert.deepEqual(got.map((a) => a.number), [4]);
  });
  it('refuses something that is not an alert list', () => {
    assert.throws(() => readAlerts('{"message":"Not Found"}'), /not an array/);
    assert.throws(() => readAlerts('[{"number":1}]'), /an alert has no/);
    assert.throws(() => readAlerts('<html>'));
  });
});

describe('main', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dep-alerts-'));
  after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), LOCK);
  fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), WORKSPACE);
  const file = path.join(dir, 'alerts.json');
  fs.writeFileSync(file, JSON.stringify([alert(1, 'left', '< 2.0.0')]));
  const run = (...args) => {
    const out = [];
    const code = main(args, { log: (s) => out.push(s), error: (s) => out.push(s) });
    return { code, out: out.join('\n') };
  };

  it('reports without failing when no gate is asked for', () => {
    const r = run('--alerts', file, '--root', dir);
    assert.equal(r.code, 0);
    assert.match(r.out, /1 of 1 still open, 1 stale override/);
    assert.match(r.out, /OPEN {6}left 1\.0\.0: 1/);
  });
  it('exits 1 when a gate fails and 0 when it passes', () => {
    assert.equal(run('--alerts', file, '--root', dir, '--must-clear', 'left').code, 1);
    fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n');
    assert.equal(run('--alerts', file, '--root', dir, '--allow-open', '1').code, 0);
    assert.equal(run('--alerts', file, '--root', dir, '--allow-open', '2').code, 1);
  });
  it('writes a compact snapshot that reads back to the same alerts', () => {
    const out = path.join(dir, 'snapshot.json');
    assert.equal(run('--alerts', file, '--root', dir, '--snapshot', out).code, 0);
    assert.deepEqual(readAlerts(fs.readFileSync(out, 'utf8')), [alert(1, 'left', '< 2.0.0')]);
  });
  it('still runs the gate when it also writes a snapshot', () => {
    const out = path.join(dir, 'gated-snapshot.json');
    const r = run('--alerts', file, '--root', dir, '--snapshot', out, '--must-clear', 'left');
    assert.equal(r.code, 1);
    assert.match(r.out, /FAIL {6}left: still open \(1\)/);
    assert.equal(fs.existsSync(out), true);
  });
  it('runs from the command line and hands its exit code to the shell', () => {
    const script = fileURLToPath(new URL('./check-dependency-alerts.mjs', import.meta.url));
    const cli = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    const failed = cli('--alerts', file, '--root', dir, '--must-clear', 'left');
    assert.equal(failed.status, 1);
    assert.match(failed.stdout, /FAIL {6}left: still open \(1\)/);
    assert.equal(cli('--nope', 'x').status, 2);
  });
  it('exits 2 on a bad argument, a missing --alerts or an unreadable file', () => {
    assert.equal(run('--nope', 'x').code, 2);
    assert.equal(run('--alerts').code, 2);
    assert.equal(run('--root', dir).code, 2);
    assert.equal(run('--alerts', path.join(dir, 'absent.json'), '--root', dir).code, 2);
  });
});
