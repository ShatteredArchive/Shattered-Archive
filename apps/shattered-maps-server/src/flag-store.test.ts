import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { ApiError } from './errors.js';
import { FLAGS_FILE, FlagStore, type Person } from './flag-store.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maps-flags-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const ana: Person = { accountId: 'acct-ana', username: 'ana-person' };
const bo: Person = { accountId: 'acct-bo', username: 'bo-person' };
const target = { kind: 'room' as const, id: 'r-gate' };
const file = () => path.join(dir, FLAGS_FILE);

describe('FlagStore', () => {
  it('reads as empty before anything was flagged, and adds a flag that survives a new store', () => {
    const store = new FlagStore(dir);
    expect(store.read()).toEqual([]);
    const flag = store.add({ target, note: 'wrong exit', by: ana, at: '2026-12-25T10:00:00.000Z' });
    expect(flag).toMatchObject({ target, note: 'wrong exit', by: ana, status: 'open' });
    expect(flag.id).toMatch(/^f-[0-9a-f]{12}$/);
    expect(new FlagStore(dir).read()).toEqual([flag]);
  });

  it('counts open flags, all of them or one account’s', () => {
    const store = new FlagStore(dir);
    store.add({ target, note: 'a', by: ana, at: 't1' });
    store.add({ target, note: 'b', by: ana, at: 't2' });
    const third = store.add({ target, note: 'c', by: bo, at: 't3' });
    store.close(third.id, 'dismissed', ana, 't4', 'fine');
    expect(store.openCount()).toBe(2);
    expect(store.openCount(ana.accountId)).toBe(2);
    expect(store.openCount(bo.accountId)).toBe(0);
  });

  it('closes a flag with who and when, and answers null for an unknown id', () => {
    const store = new FlagStore(dir);
    const flag = store.add({ target, note: 'a', by: ana, at: 't1' });
    const closed = store.close(flag.id, 'resolved', bo, 't2', 'fixed in the map');
    expect(closed).toMatchObject({ id: flag.id, status: 'resolved', resolution: { by: bo, at: 't2', note: 'fixed in the map' } });
    expect(store.read()[0].status).toBe('resolved');
    expect(store.close('f-missing', 'resolved', bo, 't3', '')).toBeNull();
  });

  it('keeps only the newest closed flags, and never drops an open one', () => {
    const store = new FlagStore(dir, 2);
    const ids = [1, 2, 3, 4].map((n) => store.add({ target, note: `n${n}`, by: ana, at: `t${n}` }).id);
    const stayOpen = store.add({ target, note: 'open', by: ana, at: 't9' });
    for (const id of ids) store.close(id, 'resolved', bo, 't10', '');
    const left = store.read();
    expect(left.map((f) => f.note)).toEqual(['n3', 'n4', 'open']);
    expect(left.find((f) => f.id === stayOpen.id)?.status).toBe('open');
  });

  it('removes a temporary file a dead write left behind', () => {
    fs.writeFileSync(`${file()}.tmp`, 'half');
    new FlagStore(dir);
    expect(fs.existsSync(`${file()}.tmp`)).toBe(false);
  });

  it('re-reads the file when it is changed on disk, so a host edit shows without a restart', () => {
    const store = new FlagStore(dir);
    store.add({ target, note: 'a', by: ana, at: 't1' });
    expect(store.read()).toHaveLength(1);
    fs.writeFileSync(file(), JSON.stringify({ version: 1, flags: [] }));
    expect(store.read()).toEqual([]);
  });

  it.each([
    ['not JSON', 'nope'],
    ['a different version', JSON.stringify({ version: 2, flags: [] })],
    ['flags that are not a list', JSON.stringify({ version: 1, flags: {} })],
    ['a flag with the wrong shape', JSON.stringify({ version: 1, flags: [{ id: 'f-1' }] })],
    ['a flag with an unknown status', JSON.stringify({ version: 1, flags: [{ id: 'f-1', note: '', at: 't', status: 'maybe', by: ana, target }] })],
    ['a flag aimed at something that is not a room or link', JSON.stringify({ version: 1, flags: [{ id: 'f-1', note: '', at: 't', status: 'open', by: ana, target: { kind: 'area', id: 'a' } }] })],
  ])('answers 503 and leaves the file alone when it holds %s', (_name, text) => {
    fs.writeFileSync(file(), text);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const store = new FlagStore(dir);
    let caught: unknown;
    try {
      store.read();
    } catch (e) {
      caught = e;
    }
    const logged = JSON.stringify(error.mock.calls);
    error.mockRestore();
    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({ status: 503, code: 'flags-unreadable' });
    expect(fs.readFileSync(file(), 'utf8')).toBe(text);
    expect(logged).not.toContain('ana-person');
  });

  it('runs locked work one after another, and a failure in one does not stop the next', async () => {
    const store = new FlagStore(dir);
    const order: number[] = [];
    const first = store.withLock(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push(1);
    });
    const failing = store.withLock(() => {
      throw new Error('boom');
    });
    const last = store.withLock(() => order.push(3));
    await first;
    await expect(failing).rejects.toThrow('boom');
    await last;
    expect(order).toEqual([1, 3]);
  });
});

describe('FlagStore.closeWhere', () => {
  const person = { accountId: 'acct-m', username: 'test-manager' };
  const input = (id: string) => ({ target: { kind: 'room' as const, id }, note: `about ${id}`, by: { accountId: 'acct-1', username: 'test-trusted' }, at: '2026-12-24T10:00:00.000Z' });

  it('closes every open flag the test accepts as dismissed with the note, in one write, and returns them', async () => {
    const store = new FlagStore(dir);
    await store.withLock(() => {
      store.add(input('r1'));
      store.add(input('r2'));
      store.add(input('r3'));
    });
    const closed = await store.withLock(() => store.closeWhere((f) => f.target.id !== 'r2', person, '2026-12-25T12:00:00.000Z', 'replaced from source'));
    expect(closed.map((f) => f.target.id)).toEqual(['r1', 'r3']);
    expect(closed.every((f) => f.status === 'dismissed' && f.resolution?.note === 'replaced from source' && f.resolution.by.username === 'test-manager')).toBe(true);
    const stored = new FlagStore(dir).read();
    expect(stored.map((f) => [f.target.id, f.status])).toEqual([
      ['r1', 'dismissed'],
      ['r2', 'open'],
      ['r3', 'dismissed'],
    ]);
  });

  it('leaves a flag that is already closed alone, even when the test accepts it, and does not write when nothing matches', async () => {
    const store = new FlagStore(dir);
    const first = await store.withLock(() => store.add(input('r1')));
    await store.withLock(() => store.close(first.id, 'resolved', person, '2026-12-24T11:00:00.000Z', 'fixed'));
    const before = fs.readFileSync(path.join(dir, FLAGS_FILE), 'utf8');
    const none = await store.withLock(() => store.closeWhere(() => true, person, '2026-12-25T12:00:00.000Z', 'replaced from source'));
    expect(none).toEqual([]);
    expect(fs.readFileSync(path.join(dir, FLAGS_FILE), 'utf8')).toBe(before);
    expect(store.read()[0]).toMatchObject({ status: 'resolved', resolution: { note: 'fixed' } });
  });
});
