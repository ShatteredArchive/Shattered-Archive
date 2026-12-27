import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { RoleStore, isServiceTier } from './role-store.js';

let dir: string;
let warnings: string[];
const file = () => path.join(dir, 'roles.json');
const store = () => new RoleStore(dir, (m) => warnings.push(m));
const row = (accountId: string, tier: string) => ({ accountId, username: `name-${accountId}`, tier, grantedBy: 'host', grantedAt: '2026-12-25T00:00:00.000Z' });

/** A rewrite inside one timestamp tick would look unchanged to an mtime check; give each write its own. */
let tick = 1_800_000_000;
function write(text: string): void {
  fs.writeFileSync(file(), text);
  tick += 10;
  fs.utimesSync(file(), tick, tick);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-roles-'));
  warnings = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('RoleStore reads', () => {
  it('has no roles when the file is missing, and everybody is a user', () => {
    const roles = store();
    expect(roles.list()).toEqual([]);
    expect(roles.tierFor('a1')).toBe('user');
    expect(roles.isLocked()).toBe(false);
  });

  it('reads valid rows', () => {
    write(JSON.stringify([row('a1', 'trusted'), row('a2', 'builder')]));
    const roles = store();
    expect(roles.tierFor('a1')).toBe('trusted');
    expect(roles.tierFor('a2')).toBe('builder');
    expect(roles.tierFor('nobody')).toBe('user');
    expect(roles.list().map((g) => g.accountId)).toEqual(['a1', 'a2']);
  });

  it('skips a row with a tier this build does not know, keeps the rest, and names the row position not the account', () => {
    write(JSON.stringify([row('a1', 'trusted'), row('a2', 'archmage')]));
    const roles = store();
    expect(roles.tierFor('a2')).toBe('user');
    expect(roles.tierFor('a1')).toBe('trusted');
    expect(roles.isLocked()).toBe(false);
    expect(warnings).toEqual(['[roles] row 1 names a tier this build does not know; it is ignored']);
    expect(warnings.join('')).not.toContain('name-a2');
  });

  it.each([['not json'], ['{"a":1}'], [JSON.stringify([{ accountId: 1 }])], [JSON.stringify([null])]])('locks on a malformed file (%s): everyone reads as user and it is reported', (text) => {
    write(text);
    const roles = store();
    expect(roles.isLocked()).toBe(true);
    expect(roles.tierFor('a1')).toBe('user');
    expect(roles.list()).toEqual([]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('cannot read');
  });

  it('picks up a change while running: a granted role appears, a removed row loses access, a fixed file unlocks', () => {
    write(JSON.stringify([row('a1', 'trusted')]));
    const roles = store();
    expect(roles.tierFor('a1')).toBe('trusted');

    write(JSON.stringify([row('a1', 'builder'), row('a2', 'trusted')]));
    expect(roles.tierFor('a1')).toBe('builder');
    expect(roles.tierFor('a2')).toBe('trusted');

    write(JSON.stringify([row('a2', 'trusted')]));
    expect(roles.tierFor('a1')).toBe('user');

    write('garbage');
    expect(roles.isLocked()).toBe(true);
    write(JSON.stringify([row('a1', 'trusted')]));
    expect(roles.isLocked()).toBe(false);
    expect(roles.tierFor('a1')).toBe('trusted');

    fs.rmSync(file());
    expect(roles.tierFor('a1')).toBe('user');
    expect(roles.isLocked()).toBe(false);
  });
});

describe('RoleStore default warning sink', () => {
  it('writes to the console when no sink is given, naming the row and not the account', () => {
    write(JSON.stringify([row('a2', 'archmage')]));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    new RoleStore(dir).list();
    expect(warn).toHaveBeenCalledWith('[roles] row 0 names a tier this build does not know; it is ignored');
    warn.mockRestore();
  });
});

describe('RoleStore writes', () => {
  it('grants, replaces and removes a row, atomically, and reads it back from a fresh store', () => {
    const roles = store();
    const grant = roles.setTier('a1', 'name-a1', 'trusted', 'host', new Date('2026-12-25T10:00:00Z'));
    expect(grant).toEqual({ accountId: 'a1', username: 'name-a1', tier: 'trusted', grantedBy: 'host', grantedAt: '2026-12-25T10:00:00.000Z' });
    roles.setTier('a1', 'name-a1', 'builder', 'host');
    roles.setTier('a2', 'name-a2', 'trusted', 'host');
    expect(fs.existsSync(`${file()}.tmp`)).toBe(false);

    const fresh = store();
    expect(fresh.tierFor('a1')).toBe('builder');
    expect(fresh.list()).toHaveLength(2);

    expect(roles.remove('a1')).toBe(true);
    expect(roles.remove('a1')).toBe(false);
    expect(store().tierFor('a1')).toBe('user');
  });

  it('creates the data folder when it does not exist yet', () => {
    const nested = path.join(dir, 'a', 'b');
    new RoleStore(nested).setTier('a1', 'n', 'trusted', 'host');
    expect(fs.existsSync(path.join(nested, 'roles.json'))).toBe(true);
  });

  it('refuses to write over an unreadable file, and leaves it as it was', () => {
    write('garbage');
    const roles = store();
    expect(() => roles.setTier('a1', 'n', 'trusted', 'host')).toThrow('cannot be read');
    expect(() => roles.remove('a1')).toThrow('cannot be read');
    expect(fs.readFileSync(file(), 'utf8')).toBe('garbage');
  });
});

describe('isServiceTier', () => {
  it('knows the six tiers and nothing else', () => {
    for (const t of ['owner', 'admin', 'manager', 'builder', 'trusted', 'user']) expect(isServiceTier(t)).toBe(true);
    for (const t of ['', 'Trusted', 'moderator', 3, null, undefined]) expect(isServiceTier(t)).toBe(false);
  });
});
