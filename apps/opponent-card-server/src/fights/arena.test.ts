import { ArenaExtractor } from './arena.js';
import { combineFights } from './combine.js';
import { CardStore } from '../store.js';
import { listLogFiles } from '../sources/list-files.js';
import { readLogLines } from '../sources/read-lines.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CODE = { white: 37, yellow: 33, red: 31 };
const named = (name: string, colour: keyof typeof CODE): string => `\x1b[1;${CODE[colour]}m${name}\x1b[0m`;
const GO = '\x1b[1;33m\x1b[5mGO!!!\x1b[0m';
/** Brann hits the other for 10.5. */
const hit = (target: string, colour: keyof typeof CODE): string =>
  `[ The Center ] ${named('Brann', 'white')}'s slash hits ${named(target, colour)}.`;
const times = (count: number, line: string): string[] => Array.from({ length: count }, () => line);

function run(lines: string[]) {
  const extractor = new ArenaExtractor();
  return [...lines.flatMap((line) => extractor.push(line)), ...extractor.flush()];
}

/** Kessa: 10 hits while white, 10 while yellow, then red. */
const FIGHT = [GO, ...times(10, hit('Kessa', 'white')), ...times(10, hit('Kessa', 'yellow')), hit('Kessa', 'red')];

it('reads a third of the life from each colour passed through, times three', () => {
  const [fight, ...others] = run(FIGHT);
  expect(others).toEqual([]);
  expect(fight).toMatchObject({ name: 'Kessa', lo: null, hi: null, absorbed: 221 });
  // the hit on the line that shows the new colour belongs to the new colour's stretch
  expect(fight.bands).toEqual([
    [6, 315],
    [7, 315],
  ]);
});

it('makes a card from colours alone, white weighted over yellow', () => {
  const card = combineFights(run(FIGHT));
  expect(card).toMatchObject({ name: 'Kessa', low: null, high: null, fights: 0 });
  expect(card?.base).toEqual({ low: 315, likely: 315, high: 315, readings: 2 });
});

it('takes drains off, and does not measure a colour that was healed back', () => {
  const drain = 'a red blade draws life from Kessa.';
  const [fight] = run([
    GO,
    ...times(10, hit('Kessa', 'white')),
    drain,
    hit('Kessa', 'yellow'),
    hit('Kessa', 'white'),
    ...times(3, hit('Kessa', 'yellow')),
  ]);
  // only the first white stretch: 10 hits and the drain's 4, the wielder being Brann
  expect(fight.bands).toEqual([[6, 327]]);

  const healedSelf = run([GO, ...times(10, hit('Brann', 'white')), 'a red blade draws life from Kessa.', hit('Kessa', 'white')]);
  expect(healedSelf).toEqual([]);
});

it('counts the wielder healing against their own reading', () => {
  const lines = [GO, hit('Kessa', 'white'), ...times(5, "Kessa's slash hits Brann."), hit('Kessa', 'white')];
  const swing = `${named('Kessa', 'white')}'s slash hits ${named('Brann', 'white')}.`;
  const [fight] = run([...lines, swing, 'a red blade draws life from Brann.', swing, `${named('Kessa', 'yellow')} mutters.`]).filter(
    (found) => found.name === 'Kessa',
  );
  expect(fight.bands[0][0]).toBe(6);
  expect(fight.bands[0][1]).toBeLessThan(63);
});

it('ignores lines before the start, fighters first seen hurt, and stretches drains mostly undo', () => {
  expect(run([...times(5, hit('Kessa', 'white')), hit('Kessa', 'yellow')])).toEqual([]);
  expect(run([GO, ...times(5, hit('Kessa', 'yellow'))])).toEqual([]);
  const swing = hit('Kessa', 'white');
  const drained = [GO, swing, ...times(4, 'a red blade draws life from Brann.')];
  expect(run([...drained, hit('Kessa', 'yellow')]).map((fight) => fight.name)).toEqual(['Kessa']);
});

it('counts weapon flags and procs, and ends a fight at the next start', () => {
  const lines = [
    GO,
    `${named('Kessa', 'white')} mutters.`,
    'Kessa is burned by a red blade.',
    'A flash of holy power erupts from a red blade and hits Kessa!',
    'Kessa parries your attack.',
    `${named('Kessa', 'yellow')} mutters.`,
  ];
  const fights = run([...lines, ...lines]);
  expect(fights.map((fight) => fight.bands)).toEqual([[[6, 27]], [[6, 27]]]);
  expect(combineFights(fights)?.base?.readings).toBe(1);
});

it('is read from arena logs with the colour codes kept', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'arena-'));
  try {
    const record = (data: string) => JSON.stringify({ type: 'game:remote-server:raw', payload: { data } });
    await writeFile(path.join(root, 'a.jsonl'), FIGHT.map((line) => record(`${line}\r\n`)).join('\n'));
    const [file] = await listLogFiles({ text: path.join(root, 'none'), jsonl: path.join(root, 'none'), arena: root });
    expect(file.kind).toBe('arena');
    const extractor = new ArenaExtractor();
    await readLogLines(file.path, file.kind, (line) => extractor.push(line), { badRecords: 0 });
    expect(extractor.flush().map((fight) => fight.name)).toEqual(['Kessa']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('a scan builds cards from arena logs', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'arena-store-'));
  try {
    const record = (data: string) => JSON.stringify({ type: 'game:remote-server:raw', payload: { data } });
    await writeFile(path.join(root, 'a.jsonl'), FIGHT.map((line) => record(`${line}\r\n`)).join('\n'));
    const store = await CardStore.open(path.join(root, 'data'));
    await store.scan({ text: path.join(root, 'none'), jsonl: path.join(root, 'none'), arena: root }, () => undefined);
    expect(store.lookup('kessa')?.base?.likely).toBe(315);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
