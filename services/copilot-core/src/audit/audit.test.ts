import type { FeedEvent } from '../log/reducer.js';
import { compareOutcomes, normalizeLines } from './compare.js';
import { recordSteps } from './record.js';
import { renderAuditReport, summarizeAudit } from './report.js';
import { auditReplay, AuditWorldError, NEVER_REPLAYED } from './replay.js';
import type { AuditStep, SimulacrumPort, SimulacrumReply } from './types.js';

const RED = '\u001b[31m';
const RESET = '\u001b[0m';

const login = (at: number): FeedEvent => ({ type: 'login', at, name: 'Quartz-X' });
const command = (at: number, text: string): FeedEvent => ({ type: 'command', at, command: text });
const lines = (at: number, ...text: string[]): FeedEvent => ({ type: 'lines', at, lines: text });
const room = (at: number, title: string): FeedEvent => ({ type: 'room', at, room: title, sector: 'city', exits: [] });
const closed = (at: number): FeedEvent => ({ type: 'session', at, state: 'closed' });
const connected = (at: number): FeedEvent => ({ type: 'session', at, state: 'connected', target: 'dsl-mud.org:4000' });

const step = (over: Partial<AuditStep> & { command: string }): AuditStep => ({
  index: 0,
  at: 1,
  world: 'dsl',
  expected: { lines: [] },
  ...over,
});

/** A port that answers from a table by command and remembers what it was sent. */
function port(table: Record<string, SimulacrumReply | Error>): SimulacrumPort & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    async perform(cmd) {
      sent.push(cmd);
      const reply = table[cmd];
      if (reply === undefined) throw new Error(`no scripted reply for ${cmd}`);
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
}

describe('recordSteps', () => {
  it('records each command with the room before it, the room after it and the lines up to the next command', () => {
    const steps = recordSteps([
      connected(0),
      login(1),
      room(2, 'The Temple Square'),
      command(3, 'north\r\n'),
      lines(4, `${RED}The Temple Steps${RESET}`, 'A wide stair.'),
      room(5, 'The Temple Steps'),
      command(6, 'look'),
      lines(7, 'You see stairs.'),
    ]);
    expect(steps).toEqual([
      { index: 0, at: 3, world: 'dsl', command: 'north', roomBefore: 'The Temple Square', expected: { room: 'The Temple Steps', lines: ['The Temple Steps', 'A wide stair.'] } },
      { index: 1, at: 6, world: 'dsl', command: 'look', roomBefore: 'The Temple Steps', expected: { lines: ['You see stairs.'] } },
    ]);
  });

  it('records nothing typed before the login (a name and a password) and never keeps the character name', () => {
    const steps = recordSteps([connected(0), command(1, 'Quartz-X'), command(2, 'hunter2-example'), login(3), command(4, 'look'), lines(5, 'A room.')]);
    expect(steps.map((s) => s.command)).toEqual(['look']);
    expect(JSON.stringify(steps)).not.toContain('Quartz-X');
  });

  it('stops at a close and records nothing of the next connection until its own login', () => {
    const steps = recordSteps([login(1), command(2, 'look'), closed(3), connected(4), command(5, 'secret-after-reconnect'), login(6), command(7, 'inventory')]);
    expect(steps.map((s) => s.command)).toEqual(['look', 'inventory']);
    expect(steps[1]!.roomBefore).toBeUndefined();
  });

  it('ignores a bare Enter, and lines or rooms that belong to no command', () => {
    const steps = recordSteps([login(1), lines(2, 'orphan'), command(3, '\r\n'), room(4, 'Nowhere'), command(5, 'score'), lines(6, 'Level 5')]);
    expect(steps).toEqual([{ index: 0, at: 5, world: 'dsl', command: 'score', roomBefore: 'Nowhere', expected: { lines: ['Level 5'] } }]);
  });

  it('applies the scrub to every line and keeps only the first maxLines', () => {
    const steps = recordSteps([login(1), command(2, 'who'), lines(3, 'Quartz-X is here', 'two', 'three')], {
      scrub: (line) => line.replaceAll('Quartz-X', '<name>'),
      maxLines: 2,
    });
    expect(steps[0]!.expected.lines).toEqual(['<name> is here', 'two']);
  });

  it('ignores events it has no use for (vitals) and an empty feed gives no steps', () => {
    expect(recordSteps([])).toEqual([]);
    const vitals: FeedEvent = { type: 'vitals', at: 2, vitals: { hp: 1, mana: 1, move: 1 } as never, inFight: false };
    expect(recordSteps([login(1), command(2, 'look'), vitals]).map((s) => s.command)).toEqual(['look']);
  });
});

describe('normalizeLines', () => {
  it('drops ANSI, blanks, prompts and the command echo, collapses spaces and writes digits as #', () => {
    const out = normalizeLines([`${RED}look${RESET}`, '', '<100hp 50m 80mv>', 'You   hit  for 14 damage.', '[1/2]', 'look'], {}, 'look');
    expect(out).toEqual(['You hit for # damage.', 'look']);
  });

  it('keeps digits when numbers is false and uses the caller\'s ignore list', () => {
    expect(normalizeLines(['HP 14', 'noise 3'], { numbers: false, ignore: [/^noise/] })).toEqual(['HP 14']);
  });
});

describe('compareOutcomes', () => {
  it('is identical for the same room and lines, whatever the numbers and the prompt', () => {
    const c = compareOutcomes({ room: 'A', lines: ['You hit for 5 damage.', '<10hp>'] }, { room: 'A', lines: ['You hit for 9 damage.'] });
    expect(c).toEqual({ identical: true, differences: [] });
  });

  it('names a different room, a missing line and an extra line', () => {
    const c = compareOutcomes({ room: 'A', lines: ['one', 'two'] }, { room: 'B', lines: ['one', 'three'] });
    expect(c.identical).toBe(false);
    expect(c.differences).toEqual(['room: "A" -> "B"', 'missing: two', 'extra: three']);
  });

  it('says so when the Simulacrum showed no room at all, and ignores the room when the DSL one is unknown', () => {
    expect(compareOutcomes({ room: 'A', lines: [] }, { lines: [] }).differences).toEqual(['room: "A" -> (none shown)']);
    expect(compareOutcomes({ lines: [] }, { room: 'B', lines: [] }).identical).toBe(true);
  });

  it('counts a repeated line twice and reports an order difference only when the sets match', () => {
    expect(compareOutcomes({ lines: ['a', 'a'] }, { lines: ['a'] }).differences).toEqual(['missing: a']);
    expect(compareOutcomes({ lines: ['a'] }, { lines: ['a', 'a'] }).differences).toEqual(['extra: a']);
    expect(compareOutcomes({ lines: ['a', 'b'] }, { lines: ['b', 'a'] }).differences).toEqual(['order of the lines differs']);
  });
});

describe('auditReplay', () => {
  it('reports identical, different, refused and DSL-only in order, one verdict per step', async () => {
    const steps = [
      step({ index: 0, command: 'north', expected: { room: 'Steps', lines: ['Steps'] } }),
      step({ index: 1, command: 'look', expected: { room: 'Steps', lines: ['A wide stair.'] } }),
      step({ index: 2, command: 'cast fly', expected: { lines: ['You fly.'] } }),
      step({ index: 3, command: 'autolevel on', expected: { lines: ['Autolevel is on.'] } }),
    ];
    const p = port({
      north: { room: 'Steps', lines: ['Steps'] },
      look: { room: 'Steps', lines: ['A broken stair.'] },
      'cast fly': { refused: 'the Simulacrum gate: no mana', lines: [] },
      'autolevel on': { lines: ['Huh?'] },
    });
    const seen: number[] = [];
    const results = await auditReplay(steps, p, { onResult: (_r, total) => seen.push(total) });
    expect(results.map((r) => r.verdict)).toEqual(['identical', 'different', 'refused', 'dsl-only']);
    expect(results[1]!.differences).toEqual(['missing: A wide stair.', 'extra: A broken stair.']);
    expect(results[2]!.reason).toBe('the Simulacrum gate: no mana');
    expect(results[3]!.actual).toEqual({ lines: ['Huh?'] });
    expect(p.sent).toEqual(['north', 'look', 'cast fly', 'autolevel on']);
    expect(seen).toEqual([4, 4, 4, 4]);
  });

  it('treats the port\'s own unknown flag as DSL-only, but not a "Huh?" the DSL gave too', async () => {
    const steps = [
      step({ index: 0, command: 'frobnicate', expected: { lines: ['It works.'] } }),
      step({ index: 1, command: 'xyzzy', expected: { lines: ['Huh?'] } }),
    ];
    const results = await auditReplay(steps, port({ frobnicate: { unknown: true, lines: [] }, xyzzy: { lines: ['Huh?'] } }));
    expect(results.map((r) => r.verdict)).toEqual(['dsl-only', 'identical']);
  });

  it('never sends a command that ends the session or changes the account, and says why', async () => {
    const p = port({});
    const results = await auditReplay([step({ command: 'quit' }), step({ index: 1, command: 'Password new old' })], p);
    expect(p.sent).toEqual([]);
    expect(results.map((r) => r.verdict)).toEqual(['refused', 'refused']);
    expect(results[0]!.reason).toBe('not replayed: quit ends the session or changes the account');
    expect(NEVER_REPLAYED.test('quiet')).toBe(false);
  });

  it('refuses a step that is not a DSL recording before anything is sent', async () => {
    const p = port({ look: { lines: [] } });
    const bad = { ...step({ index: 1, command: 'look' }), world: 'sandbox' } as unknown as AuditStep;
    await expect(auditReplay([step({ command: 'look' }), bad], p)).rejects.toThrow(AuditWorldError);
    expect(p.sent).toEqual([]);
  });

  it('stops the run when the port fails, so a half-replayed audit is not mistaken for a whole one', async () => {
    const p = port({ look: { lines: [] }, north: new Error('the Simulacrum went away') });
    await expect(auditReplay([step({ command: 'look' }), step({ index: 1, command: 'north' }), step({ index: 2, command: 'look' })], p)).rejects.toThrow('went away');
    expect(p.sent).toEqual(['look', 'north']);
  });
});

describe('the report', () => {
  const results = [
    { step: step({ index: 0, command: 'look' }), verdict: 'identical' as const, differences: [] },
    { step: step({ index: 1, command: 'north', roomBefore: 'Square' }), verdict: 'different' as const, differences: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] },
    { step: step({ index: 2, command: 'quit' }), verdict: 'refused' as const, differences: [], reason: 'not replayed' },
    { step: step({ index: 3, command: 'autolevel' }), verdict: 'dsl-only' as const, differences: [] },
  ];

  it('counts every verdict and the match rate, and an empty run has rate 0', () => {
    expect(summarizeAudit(results)).toEqual({ total: 4, counts: { identical: 1, different: 1, refused: 1, 'dsl-only': 1 }, matchRate: 0.25 });
    expect(summarizeAudit([]).matchRate).toBe(0);
  });

  it('lists each step that was not identical with its reason and at most five differences', () => {
    const text = renderAuditReport(results);
    expect(text.split('\n')[0]).toBe('Audit of 4 DSL step(s) replayed on the Simulacrum: 1 identical, 1 different, 1 refused, 1 DSL-only (25% match).');
    expect(text).toContain('#1 different: north in "Square"');
    expect(text).toContain('    ... and 2 more');
    expect(text).toContain('#2 refused: quit\n    not replayed');
    expect(text).toContain('#3 dsl-only: autolevel');
    expect(text).not.toContain('#0');
  });

  it('cuts a long list and says how many were left out', () => {
    const text = renderAuditReport(results, 1);
    expect(text).toContain('#1 different');
    expect(text).not.toContain('#2 refused');
    expect(text).toContain('... and 2 more step(s) that were not identical');
  });
});
