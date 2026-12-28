import type { Direction } from '../schema.js';
import type { ReplayView } from './replay.js';
import {
  createTitleReport,
  MAX_ENDERS,
  MAX_EXIT_LISTS,
  MAX_STRETCH_LENGTH,
  titleTable,
  type TitleReporter,
} from './titleReport.js';

interface Spec {
  day?: string;
  exits?: Direction[];
  /** On the map: how many rooms carry the title. Default 0 (off the map). */
  rooms?: number;
  sure?: boolean;
  arrival?: boolean;
}

function view(title: string, spec: Spec = {}): ReplayView {
  const rooms = spec.rooms ?? 0;
  return {
    day: spec.day ?? '2026-01-01',
    title,
    exits: spec.exits ?? ['N'],
    sureRoomId: spec.sure === true ? 'r1' : null,
    titled: Array.from({ length: rooms }, (_, i) => `r${i + 1}`),
    arrival: spec.arrival ?? true,
  };
}

/** `count` different exit lists: the ten single exits, then pairs. */
function distinctLists(count: number): Direction[][] {
  const dirs: Direction[] = ['N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW', 'U', 'D'];
  const lists: Direction[][] = dirs.map((d) => [d]);
  for (let a = 0; a < dirs.length; a += 1) for (let b = a + 1; b < dirs.length; b += 1) lists.push([dirs[a], dirs[b]]);
  return lists.slice(0, count);
}

function feed(report: TitleReporter, views: ReplayView[]): void {
  for (const v of views) report.see(v);
}

describe('titleReport: which views count', () => {
  it('matches a word inside a title whatever its case, spacing or article, and leaves other titles out', () => {
    const report = createTitleReport({ titles: ['  UMBRAL ', 'tower   gateway'] });
    feed(report, [
      view('The Umbral Gateway'),
      view('Eclipse  Tower Gateway'),
      view('A Quiet Road'),
      view('the UMBRAL gateway'),
    ]);
    const { titles, needles } = report.report();
    expect(needles).toEqual(['umbral', 'tower gateway']);
    expect(titles.map((t) => [t.title, t.arrivals])).toEqual([
      ['The Umbral Gateway', 2],
      ['Eclipse  Tower Gateway', 1],
    ]);
  });

  it('ignores the repeat the game prints before a prompt: it neither counts nor ends or lengthens a stretch', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [
      view('Eclipse Tower'),
      view('Eclipse Tower', { arrival: false }),
      view('A Road', { rooms: 1, arrival: false }), // a repeat of a mapped room must not end the stretch
      view('Eclipse Tower'),
      view('Chamber', { rooms: 1, sure: true }),
    ]);
    const r = report.report();
    expect(r.titles[0]).toMatchObject({ arrivals: 2, offMap: 2 });
    expect(r.stretches.byLength).toEqual({ 2: 1 });
  });
});

describe('titleReport: the counts of a title', () => {
  it('counts arrivals off the map, sure and on the map but not sure, apart', () => {
    const report = createTitleReport({ titles: ['hall'] });
    feed(report, [
      view('Great Hall'),
      view('Great Hall'),
      view('Great Hall', { rooms: 1, sure: true }),
      view('Great Hall', { rooms: 3 }),
      view('Great Hall', { rooms: 3 }),
      view('Great Hall', { rooms: 3 }),
    ]);
    expect(report.report().titles).toEqual([
      expect.objectContaining({ title: 'Great Hall', arrivals: 6, offMap: 2, sure: 1, notSure: 3 }),
    ]);
  });

  it('keeps the exit lists a title showed, sorted, so a hidden exit shows as a second list', () => {
    const report = createTitleReport({ titles: ['common room'] });
    feed(report, [
      view('Common Room', { exits: ['U', 'D'], rooms: 1, sure: true }),
      view('Common Room', { exits: ['D', 'U'], rooms: 1, sure: true }),
      view('Common Room', { exits: ['D'], rooms: 1 }),
      view('Common Room', { exits: [], rooms: 1 }),
    ]);
    expect(report.report().titles[0].exitLists).toEqual({ 'D,U': 2, D: 1, '(none)': 1 });
  });

  it('keeps at most MAX_EXIT_LISTS lists for a title and counts the rest', () => {
    const report = createTitleReport({ titles: ['maze'] });
    feed(
      report,
      distinctLists(25).map((exits) => view('A Maze', { exits })),
    );
    const entry = report.report().titles[0];
    expect(Object.keys(entry.exitLists)).toHaveLength(MAX_EXIT_LISTS);
    expect(entry.otherLists).toBe(5);
    expect(entry.arrivals).toBe(25);
  });
});

describe('titleReport: stretches off the map', () => {
  it('ends a stretch at the first room the map has and says whether that room was sure', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [
      view('A Trail', { rooms: 1, sure: true }),
      view('Tower Gateway'),
      view('Eclipse Tower'),
      view('Chamber of Repose', { rooms: 1, sure: true }),
      view('Tower Gateway'),
      view('Chamber of Repose', { rooms: 2 }),
    ]);
    const s = report.report().stretches;
    expect(s.kept).toBe(2);
    expect(s.byLength).toEqual({ 1: 1, 2: 1 });
    expect(s.enders).toEqual([{ title: 'Chamber of Repose', stretches: 2, sure: 1 }]);
    expect(s.unended).toBe(0);
  });

  it('does not keep a stretch that holds no matching title, and keeps two separate ones apart', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [
      view('Dark Cave'),
      view('Dark Cave'),
      view('A Trail', { rooms: 1, sure: true }),
      view('Tower'),
      view('A Trail', { rooms: 1 }),
      view('Dark Cave'),
      view('Tower'),
      view('The Keep', { rooms: 1, sure: true }),
    ]);
    const s = report.report().stretches;
    expect(s.kept).toBe(2);
    expect(s.byLength).toEqual({ 1: 1, 2: 1 });
    expect(s.enders.map((e) => [e.title, e.stretches, e.sure])).toEqual([
      ['A Trail', 1, 0],
      ['The Keep', 1, 1],
    ]);
  });

  it('closes a stretch at a new day with no ender, and never joins it to the next day', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [
      view('Tower', { day: '2026-01-01' }),
      view('Dark Cave', { day: '2026-01-02' }),
      view('A Trail', { day: '2026-01-02', rooms: 1, sure: true }),
    ]);
    const s = report.report().stretches;
    expect(s.kept).toBe(1);
    expect(s.unended).toBe(1);
    expect(s.byLength).toEqual({ 1: 1 });
    expect(s.enders).toEqual([]);
  });

  it('reports a stretch still open at the end of the input as one with no ender, and reporting does not change it', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [view('Tower'), view('Tower')]);
    const first = report.report().stretches;
    expect(first).toMatchObject({ kept: 1, unended: 1, byLength: { 2: 1 } });
    expect(report.report().stretches).toEqual(first);
    report.see(view('A Trail', { rooms: 1, sure: true }));
    expect(report.report().stretches).toMatchObject({ kept: 1, unended: 0, enders: [{ title: 'A Trail' }] });
  });

  it('counts a long stretch under the cap length and keeps at most MAX_ENDERS enders', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(
      report,
      Array.from({ length: MAX_STRETCH_LENGTH + 7 }, () => view('Tower')),
    );
    report.see(view('End 0', { rooms: 1 }));
    for (let i = 1; i <= MAX_ENDERS + 2; i += 1) {
      report.see(view('Tower'));
      report.see(view(`End ${i}`, { rooms: 1 }));
    }
    const s = report.report().stretches;
    expect(s.byLength[MAX_STRETCH_LENGTH]).toBe(1);
    expect(s.enders).toHaveLength(MAX_ENDERS);
    expect(s.otherEnders).toBe(3);
    expect(s.kept).toBe(MAX_ENDERS + 3);
  });
});

describe('titleTable', () => {
  it('says so when nothing matched', () => {
    const report = createTitleReport({ titles: ['tower', 'repose'] });
    report.see(view('A Trail'));
    expect(titleTable(report.report())).toBe('no arrivals matched (tower, repose)');
  });

  it('prints one row per title, the exit lists, the stretch lengths and the enders, with a bar in a title escaped', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(report, [
      view('Tower | North', { exits: ['E', 'U'] }),
      view('Chamber', { rooms: 1, sure: true }),
      ...Array.from({ length: MAX_STRETCH_LENGTH }, () => view('Tower | North', { exits: ['E'] })),
      view('Chamber', { rooms: 1 }),
    ]);
    const text = titleTable(report.report());
    expect(text).toContain('| Tower \\| North | 21 | 21 | 0 | 0 | E: 20 · E,U: 1 |');
    expect(text).toContain('Stretches off the map that held a matching title: 2 (closed with no ender: 0)');
    expect(text).toContain(`| ${MAX_STRETCH_LENGTH}+ | 1 |`);
    expect(text).toContain('| 1 | 1 |');
    expect(text).toContain('| Chamber | 2 | 1 |');
  });

  it('lists titles with the same number of arrivals in alphabetical order, and omits the stretch tables when there was none', () => {
    const report = createTitleReport({ titles: ['room'] });
    feed(report, [view('Side Room', { rooms: 1, sure: true }), view('Back Room', { rooms: 1, sure: true })]);
    const text = titleTable(report.report());
    expect(text.indexOf('| Back Room |')).toBeGreaterThan(0);
    expect(text.indexOf('| Back Room |')).toBeLessThan(text.indexOf('| Side Room |'));
    expect(text).toContain('Stretches off the map that held a matching title: 0 (closed with no ender: 0)');
    expect(text).not.toContain('| Length |');
    expect(text).not.toContain('| Ended by |');
  });

  it('escapes a backslash before the bar, so the bar stays escaped', () => {
    const report = createTitleReport({ titles: ['tower'] });
    report.see(view('Tower \\| Gate'));
    expect(titleTable(report.report())).toContain('| Tower \\\\\\| Gate |');
  });

  it('adds the rows that were cut by the caps', () => {
    const report = createTitleReport({ titles: ['tower'] });
    feed(
      report,
      distinctLists(MAX_EXIT_LISTS + 2).map((exits) => view('Tower', { exits })),
    );
    for (let i = 0; i <= MAX_ENDERS; i += 1) {
      report.see(view('Tower'));
      report.see(view(`End ${i}`, { rooms: 1 }));
    }
    const text = titleTable(report.report());
    expect(text).toContain('other: 2');
    expect(text).toContain('| other | 1 | |');
  });
});
