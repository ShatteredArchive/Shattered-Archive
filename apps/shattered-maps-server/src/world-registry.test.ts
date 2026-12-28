import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { requireWorld, WorldRegistry } from './world-registry.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'registry-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('WorldRegistry', () => {
  it('builds both worlds, each in its own folder, and lists them in order', () => {
    const registry = new WorldRegistry(dir, () => undefined);
    expect(registry.list().map((w) => w.def.id)).toEqual(['dsl', 'sandbox']);
    expect(fs.readdirSync(path.join(dir, 'worlds')).sort()).toEqual(['dsl', 'sandbox']);
  });

  it('reads an empty world as revision 0 with no flags (E2: not an error)', () => {
    const registry = new WorldRegistry(dir, () => undefined);
    for (const world of registry.list()) {
      const copy = world.store.read();
      expect(copy.revision).toBe(0);
      expect(copy.savedAt).toBeNull();
      expect(world.flags.read()).toEqual([]);
    }
  });

  it('answers undefined for an id that is not a world', () => {
    const registry = new WorldRegistry(dir, () => undefined);
    expect(registry.get('dsl')?.def.id).toBe('dsl');
    for (const id of ['', 'DSL', '..', '__proto__', 'constructor']) expect(registry.get(id)).toBeUndefined();
    expect(fs.readdirSync(path.join(dir, 'worlds')).sort()).toEqual(['dsl', 'sandbox']);
  });

  it('requireWorld hands back the world, and refuses a missing, unknown or non-text id with a 404 no-such-world', () => {
    const registry = new WorldRegistry(dir, () => undefined);
    expect(requireWorld(registry, 'sandbox').def.id).toBe('sandbox');
    for (const id of [undefined, null, 5, ['dsl'], {}, '', 'nope']) {
      expect(() => requireWorld(registry, id)).toThrow(expect.objectContaining({ status: 404, code: 'no-such-world' }));
    }
  });

  it('keeps the two worlds apart: a save and a flag in one leave the other untouched (E10)', async () => {
    const registry = new WorldRegistry(dir, () => undefined);
    const dsl = registry.get('dsl')!;
    const sandbox = registry.get('sandbox')!;
    const now = new Date('2026-12-25T12:00:00Z');
    const copy = dsl.store.read();
    await dsl.store.withLock(() => dsl.store.commit({ map: copy.map, log: copy.log, arranged: copy.arranged }, 'acct-1', now));
    await dsl.flags.withLock(() => dsl.flags.add({ target: { kind: 'room', id: 'r1' }, note: 'odd', by: { accountId: 'acct-1', username: 'test-trusted' }, at: now.toISOString() }));
    expect(dsl.store.read().revision).toBe(1);
    expect(dsl.flags.read()).toHaveLength(1);
    expect(sandbox.store.read().revision).toBe(0);
    expect(sandbox.flags.read()).toEqual([]);
    expect(fs.existsSync(path.join(dir, 'worlds', 'sandbox', 'working-copy.json'))).toBe(false);
  });

  it('leaves a single-world working copy and flag file exactly as they were, and warns once without naming anyone (E11)', () => {
    const copy = '{"revision":7,"note":"from the single-world server"}';
    const flags = '{"version":1,"flags":[]}';
    fs.writeFileSync(path.join(dir, 'working-copy.json'), copy);
    fs.writeFileSync(path.join(dir, 'flags.json'), flags);
    const warnings: string[] = [];
    const registry = new WorldRegistry(dir, (m) => warnings.push(m));
    registry.list().forEach((w) => w.store.read());
    expect(fs.readFileSync(path.join(dir, 'working-copy.json'), 'utf8')).toBe(copy);
    expect(fs.readFileSync(path.join(dir, 'flags.json'), 'utf8')).toBe(flags);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('working-copy.json and flags.json');
    expect(warnings[0]).toContain('import-map --world');
  });

  it('names only the file that exists, and says nothing when there is none', () => {
    const quiet: string[] = [];
    new WorldRegistry(dir, (m) => quiet.push(m));
    expect(quiet).toEqual([]);
    fs.writeFileSync(path.join(dir, 'flags.json'), '{}');
    const one: string[] = [];
    new WorldRegistry(dir, (m) => one.push(m));
    expect(one).toHaveLength(1);
    expect(one[0]).toContain('flags.json');
    expect(one[0]).not.toContain('working-copy.json');
  });

  it('warns through the console by default', () => {
    fs.writeFileSync(path.join(dir, 'flags.json'), '{}');
    const spy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      new WorldRegistry(dir);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
