import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CardStore } from './store.js';
import { listLogFiles } from './sources/list-files.js';
import { LineJoiner, readLogLines, cleanLine } from './sources/read-lines.js';

// Every name here is invented.
const FIGHT = "Kessa's slash hits Vorn!\r\nYour slash wounds Vorn!\r\nVorn is DEAD!!\r\n";
const NOW = () => new Date('2026-01-02T03:04:05.000Z');

let root: string;
let roots: { text: string; jsonl: string };
let data: string;
const noProgress = () => {};
const put = async (file: string, content: string) => {
  const full = path.join(root, file);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, content);
  return full;
};
const record = (data: string) =>
  JSON.stringify({ type: 'game:remote-server:raw', subtype: 'raw', payload: { type: 'data', data } });

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'opponent-card-'));
  roots = { text: path.join(root, 'text'), jsonl: path.join(root, 'jsonl') };
  data = path.join(root, 'data');
});
afterEach(async () => rm(root, { recursive: true, force: true }));

describe('reading logs', () => {
  it('lists only the named places', async () => {
    await put('text/a.txt', 'x\n');
    await put('text/Archived/2025/b.txt', 'x\n');
    await put('text/Funny PK/c.TXT', 'x\n');
    await put('text/Rooms/room.txt', 'x\n');
    await put('text/notes.md', 'x\n');
    await put('jsonl/2026/01/d.jsonl', 'x\n');
    const found = await listLogFiles(roots);
    expect(found.map((file) => path.basename(file.path)).sort()).toEqual(['a.txt', 'b.txt', 'c.TXT', 'd.jsonl']);
    expect(found.find((file) => file.path.endsWith('d.jsonl'))).toMatchObject({ kind: 'jsonl', size: 2 });
  });

  it('fails when a log folder cannot be listed for another reason than being absent', async () => {
    const file = await put('plain', 'x\n');
    await expect(listLogFiles({ text: file, jsonl: roots.jsonl })).rejects.toThrow();
    await expect(listLogFiles(roots)).resolves.toEqual([]);
  });

  it('strips colour, bell, arena prefix and blanks, and keeps an unfinished last line back', () => {
    const joiner = new LineJoiner();
    expect(joiner.push('[ The Test Arena ] \x1b[1;31mVorn\x1b[0m is DE')).toEqual([]);
    expect(joiner.push('AD!!\x07\r\n\r\nunfinished')).toEqual(['Vorn is DEAD!!']);
  });

  it('joins server-log chunks that break inside a line, skipping other and unreadable records', async () => {
    const file = await put(
      'jsonl/a.jsonl',
      [
        record('Vorn is '),
        JSON.stringify({ type: 'game:client:input', payload: 'look' }),
        '{"type":"game:remote-server:raw", broken',
        JSON.stringify({ type: 'game:remote-server:raw', payload: {} }),
        record('DEAD!!\n'),
      ].join('\n') + '\n',
    );
    const lines: string[] = [];
    const stats = { badRecords: 0 };
    await readLogLines(file, 'jsonl', (line) => lines.push(line), stats);
    expect(lines).toEqual(['Vorn is DEAD!!']);
    expect(stats.badRecords).toBe(1);
  });

  it('rejects for a file that cannot be read', async () => {
    const stats = { badRecords: 0 };
    await expect(readLogLines(path.join(root, 'gone.txt'), 'text', noProgress, stats)).rejects.toThrow();
    await expect(readLogLines(path.join(root, 'gone.jsonl'), 'jsonl', noProgress, stats)).rejects.toThrow();
  });
});

describe('the card store', () => {
  it('builds a card from both formats, counting the same fight once', async () => {
    await put('text/a.txt', FIGHT);
    await put('jsonl/a.jsonl', record(FIGHT) + '\n');
    const store = await CardStore.open(data, NOW);
    const progress: [number, number][] = [];
    const result = await store.scan(roots, (done, total) => progress.push([done, total]));
    expect(result).toEqual({ files: 2, read: 2, unreadable: 0, badRecords: 0, cards: 1 });
    expect(progress).toEqual([[0, 2], [1, 2], [2, 2]]);
    expect(store.lookup('VORN')).toEqual({
      name: 'Vorn', low: 10, high: 32, fights: 1, used: 1, flagged: [], fewFights: true, base: null, absorbed: { typical: 29, most: 29 }, updatedAt: '2026-01-02T03:04:05.000Z',
    });
    expect(store.lookup('Ilvane')).toBeNull();
  });

  it('keeps cards between runs and reads only new or changed files again', async () => {
    const file = await put('text/a.txt', FIGHT);
    await (await CardStore.open(data, NOW)).scan(roots, noProgress);
    const reopened = await CardStore.open(data, NOW);
    expect(reopened.lookup('Vorn')).toMatchObject({ low: 10 });
    expect(await reopened.scan(roots, noProgress)).toMatchObject({ files: 1, read: 0, cards: 1 });
    await appendFile(file, "Kessa's slash MUTILATES Vorn!\r\nVorn is DEAD!!\r\n");
    expect(await reopened.scan(roots, noProgress)).toMatchObject({ read: 1 });
    expect(reopened.lookup('Vorn')).toMatchObject({ high: 40, fights: 2 });
  });

  it('drops the fights of a deleted file', async () => {
    const file = await put('text/a.txt', FIGHT);
    const store = await CardStore.open(data, NOW);
    await store.scan(roots, noProgress);
    await rm(file);
    expect(await store.scan(roots, noProgress)).toMatchObject({ files: 0, cards: 0 });
    expect(store.lookup('Vorn')).toBeNull();
  });

  it('reads everything again when the index was made by other rules or is damaged', async () => {
    await put('text/a.txt', FIGHT);
    const store = await CardStore.open(data, NOW);
    await store.scan(roots, noProgress);
    const index = path.join(data, 'index.json');
    await writeFile(index, (await readFile(index, 'utf8')).replace(/"rulesVersion":\d+/, '"rulesVersion":0'));
    expect(await store.scan(roots, noProgress)).toMatchObject({ read: 1 });
    await writeFile(index, '{half');
    expect(await store.scan(roots, noProgress)).toMatchObject({ read: 1 });
    await writeFile(path.join(data, 'cards.json'), '{half');
    const fresh = await CardStore.open(data);
    expect(fresh.lookup('Vorn')).toBeNull();
    await fresh.scan(roots, noProgress);
    expect(Date.parse(fresh.lookup('Vorn')!.updatedAt)).toBeGreaterThan(Date.parse(NOW().toISOString()));
  });

  it('leaves a file it cannot read for the next scan', async () => {
    await put('text/a.txt', FIGHT);
    await put('text/b.txt', FIGHT);
    let fail = true;
    const store = await CardStore.open(data, NOW, async (file, kind, onLine, stats) => {
      if (fail && file.endsWith('a.txt')) throw new Error('locked');
      return readLogLines(file, kind, onLine, stats);
    });
    expect(await store.scan(roots, noProgress)).toMatchObject({ read: 1, unreadable: 1 });
    fail = false;
    expect(await store.scan(roots, noProgress)).toMatchObject({ read: 1, unreadable: 0 });
  });

  it('saves the index part way through a long scan', async () => {
    for (let i = 0; i < 26; i++) await put(`text/${String(i).padStart(2, '0')}.txt`, FIGHT);
    let savedAtLast = 0;
    const store = await CardStore.open(data, NOW, async (file, kind, onLine, stats) => {
      if (file.endsWith('25.txt'))
        savedAtLast = Object.keys(JSON.parse(await readFile(path.join(data, 'index.json'), 'utf8')).files).length;
      return readLogLines(file, kind, onLine, stats);
    });
    await store.scan(roots, noProgress);
    expect(savedAtLast).toBe(25);
  });
});

it('does not serve a card saved by older rules', async () => {
  const data = await mkdtemp(path.join(tmpdir(), 'cards-old-'));
  await writeFile(path.join(data, 'cards.json'), JSON.stringify([{ name: 'Vorn', low: 1, high: 2 }]));
  expect((await CardStore.open(data)).lookup('Vorn')).toBeNull();
});

it('drops the damage note some logs put after a hit', () => {
  expect(cleanLine("Kessa's slash MASSACRES Vorn! (50.5 damage)\r")).toBe("Kessa's slash MASSACRES Vorn!");
  expect(cleanLine('Kessa says (no damage)')).toBe('Kessa says (no damage)');
});
