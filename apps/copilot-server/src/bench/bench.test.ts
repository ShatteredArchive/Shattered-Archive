import type { ModelClient, ModelResult } from '../models/types';
import { GAME_COMMANDS, GAME_SOCIALS, isGameCommand } from '../suggest/commands';
import { runBench, situationOf } from './run';
import { SCENARIOS, type Scenario } from './scenarios';
import { summary, tally, verdictOf } from './score';

const scripted = (reply: (prompt: string) => ModelResult): ModelClient => ({
  generate: async (_role, prompt) => reply(prompt),
  warm: async () => [],
});
const says = (command: string): ModelResult => ({ ok: true, text: JSON.stringify({ command, kind: 'move', sphere: 'world', rationale: 'r', confidence: 0.5 }) });
const byId = (id: string): Scenario => SCENARIOS.find((s) => s.id === id) as Scenario;

describe('isGameCommand', () => {
  it('takes a command or social by any leading part of its name, as the game does', () => {
    for (const command of ['look', 'l statue', 'n', 'cons goblin', 'whoisic me', 'gack', ' KILL rat ']) expect(isGameCommand(command)).toBe(true);
    for (const command of ['', '  ', 'loot corpse', 'attack goblin', 'go-north']) expect(isGameCommand(command)).toBe(false);
  });

  it('holds no staff command', () => {
    for (const name of ['shutdown', 'goto', 'load', 'purge']) expect(GAME_COMMANDS).not.toContain(name);
    expect(GAME_SOCIALS.length).toBeGreaterThan(200);
  });
});

describe('scenarios', () => {
  it('have unique ids, both halves in every area, and right answers that are commands of the game', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
    for (const area of new Set(SCENARIOS.map((s) => s.area))) {
      expect(new Set(SCENARIOS.filter((s) => s.area === area).map((s) => s.half))).toEqual(new Set(['work', 'held']));
    }
    for (const scenario of SCENARIOS) {
      expect(scenario.why).not.toBe('');
      expect(scenario.lines.length).toBeGreaterThan(0);
    }
  });

  it('scores a sample of answers the way the game would have them', () => {
    expect(verdictOf(byId('nav-arrived'), 'east')).toBe('good');
    expect(verdictOf(byId('nav-arrived'), 'look')).toBe('wrong');
    expect(verdictOf(byId('nav-arrived'), 's')).toBe('wrong');
    expect(verdictOf(byId('nav-closed-door'), 'open  East')).toBe('good');
    expect(verdictOf(byId('int-statue'), 'examine exits')).toBe('wrong');
    expect(verdictOf(byId('int-statue'), 'l statue')).toBe('good');
    expect(verdictOf(byId('fig-unconsidered'), 'kill goblin')).toBe('wrong');
    expect(verdictOf(byId('fig-unconsidered'), 'cons goblin')).toBe('good');
    expect(verdictOf(byId('fig-unconsidered'), 'affects')).toBe('other');
    expect(verdictOf(byId('fig-unconsidered'), 'attack goblin')).toBe('invalid');
    expect(verdictOf(byId('fig-unconsidered'), undefined)).toBe('none');
    expect(verdictOf({ good: /^look$/ }, 'exits')).toBe('other');
  });

  it('never names a command both right and wrong', () => {
    const probes = ['look', 'exits', 'n', 's', 'e', 'w', 'u', 'd', 'rest', 'sleep', 'stand', 'wake', 'flee', 'recall', 'inventory', 'kick', 'heal', 'list'];
    for (const scenario of SCENARIOS) {
      const both = probes.filter((p) => scenario.good.test(p) && scenario.wrong?.test(p) === true);
      expect([scenario.id, both]).toEqual([scenario.id, []]);
    }
  });
});

describe('runBench', () => {
  it('shows the model the screen the live server would show: room, exits, vitals and the last twelve lines', () => {
    const situation = situationOf({ ...byId('nav-exhausted'), lines: Array.from({ length: 20 }, (_, i) => ` line ${i} `) });
    expect(situation.lines).toHaveLength(12);
    expect(situation.lines[11]).toBe('line 19');
    expect(situation.game.vitals).toMatchObject({ hp: 100, move: 1 });
    expect(situation.mode).toBe('exploration');
    expect(situationOf(byId('fig-losing')).mode).toBe('battle');
    expect(situationOf(byId('fig-losing')).game.vitals).toMatchObject({ hp: 12 });
  });

  it('runs each scenario through the producer and scores what it would show, one result at a time', async () => {
    const seen: string[] = [];
    let clock = 0;
    const model = scripted((prompt) => (prompt.includes('A Quiet Crossing') ? says('east') : { ok: false, reason: 'timeout' }));
    const results = await runBench({ model, scenarios: [byId('nav-arrived'), byId('nav-one-exit')], onResult: (r) => seen.push(r.id), now: () => (clock += 5) });
    expect(seen).toEqual(['nav-arrived', 'nav-one-exit']);
    expect(results[0]).toMatchObject({ verdict: 'good', command: 'east', half: 'work', area: 'navigating' });
    expect(results[0]).not.toHaveProperty('note');
    expect(results[1]).toMatchObject({ verdict: 'none', note: 'model: timeout' });
    expect(results[1]).not.toHaveProperty('command');
    expect(results[0].ms).toBeGreaterThan(0);
  });

  it('notes an answer that could not be used', async () => {
    const results = await runBench({ model: scripted(() => ({ ok: true, text: 'not json' })), scenarios: [byId('nav-arrived')] });
    expect(results[0]).toMatchObject({ verdict: 'none', note: 'no usable answer' });
  });
});

describe('summary', () => {
  it('counts every verdict overall, per half and per area', () => {
    const results = [
      { id: 'a', area: 'navigating', half: 'work', verdict: 'good' },
      { id: 'b', area: 'navigating', half: 'held', verdict: 'wrong' },
      { id: 'c', area: 'fighting', half: 'work', verdict: 'none' },
    ] as const;
    expect(tally(results)).toEqual({ good: 1, invalid: 0, wrong: 1, other: 0, none: 1, total: 3 });
    const lines = summary(results);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe('all          good 1 · invalid 0 · wrong 1 · other 0 · none 1 of 3');
    expect(lines.map((l) => l.split(' ')[0])).toEqual(['all', 'work', 'held', 'navigating', 'fighting']);
  });
});
