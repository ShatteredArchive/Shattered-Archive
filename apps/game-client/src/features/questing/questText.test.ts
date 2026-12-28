import {
  buildStatsLines,
  fmtDate,
  fmtTime,
  ITEM_KEYWORDS,
  lastWord,
  PICKUP_PATTERNS,
  quoteArg,
  projectedQph,
  stripAnsi,
} from './questText';
import type { AllTimeRecord, AreaRecord, SessionRecord } from '../plugins/core-plugins/questbot-stats-idb';

const NO_HISTORY: AllTimeRecord = {
  questCount: 0,
  totalQp: 0,
  totalGold: 0,
  totalQuestMs: 0,
  sessionCount: 0,
  firstQuestAt: 0,
  totalCycleMs: 0,
  cycleQp: 0,
};

describe('lastWord and quoteArg', () => {
  it('lastWord is the keyword get all.<keyword> takes', () => {
    expect(lastWord("the king's sceptre")).toBe('sceptre');
    expect(lastWord('painting')).toBe('painting');
  });

  it('quoteArg quotes a name with a space and leaves a single word alone', () => {
    expect(quoteArg('gem pouch')).toBe("'gem pouch'");
    expect(quoteArg('pouch')).toBe('pouch');
  });
});

describe('stripAnsi', () => {
  it('returns a line with no escape character as it is', () => {
    expect(stripAnsi('plain [31m text')).toBe('plain [31m text');
    expect(stripAnsi('')).toBe('');
  });

  it('removes the colour codes when the line carries an escape character', () => {
    const out = stripAnsi('a\x1b[1;31mb\x1b[0mc');
    expect(out).not.toContain('[1;31m');
    expect(out).not.toContain('[0m');
    expect(out.replace(/\x1b/g, '')).toBe('abc');
  });
});

describe('the item tables', () => {
  it('map the item name the quest master speaks to the keyword, and list its pickup line', () => {
    expect(ITEM_KEYWORDS["the king's sceptre"]).toBe('sceptre');
    expect(ITEM_KEYWORDS['a blue diamond shard']).toBe('shard');
    expect(PICKUP_PATTERNS).toContain("You get the King's sceptre.");
    expect(PICKUP_PATTERNS).toHaveLength(Object.keys(ITEM_KEYWORDS).length);
  });
});

describe('buildStatsLines', () => {
  const session: SessionRecord = {
    startedAt: new Date(2026, 11, 1, 10, 0).getTime(),
    endedAt: new Date(2026, 11, 1, 12, 30).getTime(),
    questCount: 5,
    totalQp: 1250,
    totalGold: 12600,
    totalQuestMs: 600_000,
  };

  it('says there is no session when there is none, and prints nothing else for an empty history', () => {
    expect(buildStatsLines(null, NO_HISTORY, [])).toEqual(['{C[QuestBot] No active session{x']);
  });

  it('prints a session with its totals, its per-quest averages and the QP rate', () => {
    const text = buildStatsLines(session, NO_HISTORY, []).join('\n');
    expect(text).toContain('Session');
    expect(text).toContain('{W5{x'); // quests
    expect(text).toContain('{W1,250{x QP');
    expect(text).toContain('{W12,600{x gold');
    expect(text).toContain('{W250{x QP   {W2,520{x gold   {W2m 0s{x avg');
    expect(text).toContain('{W500{x QP/hr'); // 1250 QP over 2.5 hours
    expect(text).toContain('{W2h 30m{x');
  });

  it('shows a dash instead of a QP rate for a session shorter than one second', () => {
    const text = buildStatsLines({ ...session, endedAt: session.startedAt + 500 }, NO_HISTORY, []).join('\n');
    expect(text).toContain('{W—{x QP/hr');
  });

  it('says no quest has been completed in a session that has none yet', () => {
    const text = buildStatsLines(
      { ...session, questCount: 0, totalQp: 0, totalGold: 0, totalQuestMs: 0 },
      NO_HISTORY,
      [],
    ).join('\n');
    expect(text).toContain('(no quests completed yet)');
    expect(text).not.toContain('QP/hr');
  });

  it('prints the all-time block only when quests were completed', () => {
    const at: AllTimeRecord = {
      questCount: 4,
      totalQp: 800,
      totalGold: 4000,
      totalQuestMs: 240_000,
      sessionCount: 2,
      firstQuestAt: new Date(2026, 10, 3).getTime(),
      totalCycleMs: 0,
      cycleQp: 0,
    };
    const text = buildStatsLines(null, at, []).join('\n');
    expect(text).toContain('All Time');
    expect(text).toContain('{W2{x sessions   {W4{x quests   since {w2026-11-03{x');
    expect(text).toContain('{W200{x QP   {W1,000{x gold   {W1m 0s{x avg');
  });

  it('works the all-time rate from the run time of each quest, waits included, not from the time spent on quests', () => {
    const at: AllTimeRecord = {
      questCount: 4,
      totalQp: 800,
      totalGold: 4000,
      totalQuestMs: 240_000,
      sessionCount: 2,
      firstQuestAt: new Date(2026, 10, 3).getTime(),
      totalCycleMs: 7_200_000,
      cycleQp: 800,
    };
    expect(buildStatsLines(null, at, []).join('\n')).toContain('Rate    {W400{x QP/hr (run time, waits included)');
    expect(buildStatsLines(null, { ...at, totalCycleMs: 0, cycleQp: 0 }, []).join('\n')).toContain('Rate    {W—{x QP/hr');
  });

  it.each([
    [1500, 3_700_000, 1459],
    [100, 0, null],
    [100, 500, null],
  ])('projectedQph of %p QP over %p ms is %p', (qp, ms, want) => {
    expect(projectedQph(qp, 1_000, 1_000 + ms)).toBe(want);
  });

  it('lists at most 15 areas, cutting a long name with an ellipsis and padding a short one', () => {
    const areas: AreaRecord[] = Array.from({ length: 17 }, (_, i) => ({
      name: i === 0 ? 'an extremely long area name here' : `area ${i}`,
      questCount: 3,
      totalQp: 300,
      totalGold: 0,
      totalQuestMs: 180_000,
      lastSeenAt: 0,
    }));
    const lines = buildStatsLines(null, NO_HISTORY, areas);
    const rows = lines.filter((line) => line.startsWith('  {W'));
    expect(rows).toHaveLength(15);
    expect(rows[0]).toContain('an extremely long a…');
    expect(rows[1]).toContain('area 1             ');
    expect(rows[0]).toContain('100/q');
    expect(rows[0]).toContain('1m 0s avg');
  });

  it('shows a dash for an area with no completed quest instead of dividing by zero', () => {
    const lines = buildStatsLines(null, NO_HISTORY, [
      { name: 'new', questCount: 0, totalQp: 0, totalGold: 0, totalQuestMs: 0, lastSeenAt: 0 },
    ]);
    expect(lines.join('\n')).toContain('0/q');
    expect(lines.join('\n')).not.toContain('NaN');
  });
});

describe('fmtTime and fmtDate', () => {
  it('show a dash for a missing timestamp (0)', () => {
    expect(fmtTime(0)).toBe('—');
    expect(fmtDate(0)).toBe('—');
  });

  it('fmtTime is a 24-hour hh:mm and fmtDate a yyyy-mm-dd date', () => {
    const ts = new Date(2026, 11, 23, 9, 5, 0).getTime();
    expect(fmtTime(ts)).toBe('09:05');
    expect(fmtDate(ts)).toBe('2026-12-23');
  });
});
