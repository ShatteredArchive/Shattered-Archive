// node --test scripts/check-theme-palette-parity.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { PAIRS, ROLES_SOURCE, ROLES_TARGET, SOURCE, TARGET, compare, copyOf } from './check-theme-palette-parity.mjs';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'palette-parity-'));

describe('copyOf', () => {
  it('holds the source with LF line endings', () => {
    assert.equal(copyOf('{\r\n  "a": 1\r\n}\r\n'), '{\n  "a": 1\n}\n');
  });
});

describe('compare', () => {
  it('reports a missing copy, writes it only when asked, and then reports no difference', () => {
    const mobile = folder();
    const file = path.join(mobile, TARGET);
    assert.equal(compare(SOURCE, mobile), true);
    assert.equal(fs.existsSync(file), false);
    assert.equal(compare(SOURCE, mobile, true), true);
    assert.equal(fs.readFileSync(file, 'utf8'), copyOf(fs.readFileSync(SOURCE, 'utf8')));
    assert.equal(compare(SOURCE, mobile), false);
    fs.rmSync(mobile, { recursive: true, force: true });
  });

  it('ignores line endings and detects a changed colour', () => {
    const mobile = folder();
    compare(SOURCE, mobile, true);
    const file = path.join(mobile, TARGET);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
    assert.equal(compare(SOURCE, mobile), false);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('#', '#0'));
    assert.equal(compare(SOURCE, mobile), true);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
});

describe('the colour roles copy (themeMobileRoles.json)', () => {
  it('is kept beside the palettes, reported when missing and written when asked', () => {
    const mobile = folder();
    assert.equal(PAIRS.length, 2);
    assert.equal(compare(ROLES_SOURCE, mobile, false, ROLES_TARGET), true);
    assert.equal(compare(ROLES_SOURCE, mobile, true, ROLES_TARGET), true);
    assert.equal(fs.readFileSync(path.join(mobile, ROLES_TARGET), 'utf8'), copyOf(fs.readFileSync(ROLES_SOURCE, 'utf8')));
    assert.equal(compare(ROLES_SOURCE, mobile, false, ROLES_TARGET), false);
    fs.rmSync(mobile, { recursive: true, force: true });
  });

  it('detects a changed role in the phone copy', () => {
    const mobile = folder();
    compare(ROLES_SOURCE, mobile, true, ROLES_TARGET);
    const file = path.join(mobile, ROLES_TARGET);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('ui.accent', 'ui.danger'));
    assert.equal(compare(ROLES_SOURCE, mobile, false, ROLES_TARGET), true);
    fs.rmSync(mobile, { recursive: true, force: true });
  });
});
