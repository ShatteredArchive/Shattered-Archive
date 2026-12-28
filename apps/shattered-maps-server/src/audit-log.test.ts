import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AUDIT_FILE, AUDIT_ROTATED_FILE, AuditLog, type AuditEntry } from './audit-log.js';

let dir: string;
const entry = (n: number): AuditEntry => ({ at: '2026-12-25T12:00:00Z', action: 'save', world: 'dsl', accountId: `acct-${n}`, username: `name-${n}`, revision: n });
const lines = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-audit-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('AuditLog', () => {
  it('appends one JSON line per entry', () => {
    const audit = new AuditLog(dir);
    audit.append(entry(1));
    audit.append(entry(2));
    expect(lines(AUDIT_FILE)).toEqual([entry(1), entry(2)]);
  });

  it('creates the folder when it is missing', () => {
    const nested = path.join(dir, 'x', 'y');
    new AuditLog(nested).append(entry(1));
    expect(fs.existsSync(path.join(nested, AUDIT_FILE))).toBe(true);
  });

  it('moves the file aside at the size cap, replacing the one before it, and starts a new one', () => {
    const oneLine = JSON.stringify(entry(1)).length + 1;
    const audit = new AuditLog(dir, oneLine * 2);
    audit.append(entry(1));
    audit.append(entry(2));
    expect(fs.existsSync(path.join(dir, AUDIT_ROTATED_FILE))).toBe(false);
    audit.append(entry(3)); // the file is at the cap: it moves aside before this line is written
    expect(lines(AUDIT_ROTATED_FILE).map((l) => l.revision)).toEqual([1, 2]);
    expect(lines(AUDIT_FILE).map((l) => l.revision)).toEqual([3]);
    audit.append(entry(4));
    audit.append(entry(5)); // a second rotation replaces the first one
    expect(lines(AUDIT_ROTATED_FILE).map((l) => l.revision)).toEqual([3, 4]);
    expect(lines(AUDIT_FILE).map((l) => l.revision)).toEqual([5]);
  });

  it('reports a line it cannot write without the names in it, and does not throw', () => {
    fs.mkdirSync(path.join(dir, AUDIT_FILE)); // a directory where the file goes
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => new AuditLog(dir).append(entry(9))).not.toThrow();
    expect(errors).toHaveBeenCalledTimes(1);
    expect(String(errors.mock.calls[0][0])).toContain('audit line not written');
    expect(JSON.stringify(errors.mock.calls)).not.toContain('name-9');
    expect(JSON.stringify(errors.mock.calls)).not.toContain('acct-9');
    errors.mockRestore();
  });
});
