import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { runGrantRole } from './grant-role.js';

let dir: string;
let out: string[];
let err: string[];
const io = () => ({ out: (l: string) => out.push(l), err: (l: string) => err.push(l) });
const run = (...argv: string[]) => runGrantRole(argv, { DATA_DIR: dir }, io(), new Date('2026-12-25T10:00:00Z'));
const rolesFile = () => path.join(dir, 'roles.json');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-grant-'));
  out = [];
  err = [];
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('grant-role', () => {
  it('grants a tier, lists it, replaces it, and revokes it', () => {
    expect(run('grant', 'acct-1', 'someone', 'trusted')).toBe(0);
    expect(out).toEqual(['granted trusted to acct-1']);
    out.length = 0;
    expect(run('grant', 'acct-1', 'someone', 'builder')).toBe(0);
    out.length = 0;
    expect(run('list')).toBe(0);
    expect(out).toEqual(['builder\tacct-1\tsomeone\t2026-12-25T10:00:00.000Z']);
    out.length = 0;
    expect(run('revoke', 'acct-1')).toBe(0);
    expect(out).toEqual(['revoked acct-1']);
    out.length = 0;
    expect(run('revoke', 'acct-1')).toBe(0);
    expect(out).toEqual(['acct-1 had no role here']);
    expect(JSON.parse(fs.readFileSync(rolesFile(), 'utf8'))).toEqual([]);
  });

  it('records the host as the granter', () => {
    run('grant', 'acct-1', 'someone', 'trusted');
    expect(JSON.parse(fs.readFileSync(rolesFile(), 'utf8'))[0]).toMatchObject({ accountId: 'acct-1', tier: 'trusted', grantedBy: 'host-cli' });
  });

  it('refuses an unknown tier and writes nothing', () => {
    expect(run('grant', 'acct-1', 'someone', 'wizard')).toBe(2);
    expect(err[0]).toContain('unknown tier "wizard"');
    expect(fs.existsSync(rolesFile())).toBe(false);
  });

  it.each([[[]], [['grant', 'acct-1']], [['revoke']], [['list', 'extra']], [['frobnicate']]])('prints the usage for %j', (argv) => {
    expect(runGrantRole(argv as string[], { DATA_DIR: dir }, io())).toBe(2);
    expect(err.join('\n')).toContain('usage: grant-role');
  });

  it('stops on an unreadable roles file and leaves it alone', () => {
    fs.writeFileSync(rolesFile(), 'garbage');
    expect(run('grant', 'acct-1', 'someone', 'trusted')).toBe(1);
    expect(err.join('\n')).toContain('cannot be read');
    expect(fs.readFileSync(rolesFile(), 'utf8')).toBe('garbage');
  });

  it('refuses a bad environment value', () => {
    expect(runGrantRole(['list'], { DATA_DIR: dir, MAX_MAP_BYTES: '1' }, io())).toBe(2);
    expect(err[0]).toContain('MAX_MAP_BYTES');
  });
});
