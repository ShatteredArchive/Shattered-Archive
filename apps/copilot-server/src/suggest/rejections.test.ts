import { validateSuggestion, type Decision } from '@shatteredarchive/copilot-core';
import { createFakeModel, type FakeAnswer } from '../models/fake';
import { makeSituation } from '../testing/situations';
import { dropOpenExits, normalizeCommand } from './commandText';
import { createHintFacts } from './hintFacts';
import { createProducer } from './producer';
import { buildWatcherPrompt } from './prompt';
import { DEFAULT_COOLDOWN_MS, Rejections } from './rejections';
import type { Route } from './router';
import { SuggestionService } from './service';

const route: Route = { sphere: 'world', facts: [], lessons: [], tried: ['world'] };
const reply = (command: string, over: Record<string, unknown> = {}): string =>
  JSON.stringify({ command, kind: 'info', sphere: 'world', rationale: 'r', confidence: 0.9, ...over });

function producer(script: FakeAnswer[], rejected: string[], fightGate?: Parameters<typeof createProducer>[0]['fightGate']) {
  const model = createFakeModel(script);
  let n = 0;
  return {
    model,
    producer: createProducer({
      model,
      route: async () => route,
      mapEvidence: () => null,
      rejected: () => rejected,
      ...(fightGate === undefined ? {} : { fightGate }),
      now: () => 5_000,
      newId: (p) => `${p}-${++n}`,
    }),
  };
}

describe('commandText', () => {
  it('gives one spelling to case, spacing and direction words', () => {
    expect(normalizeCommand('  Open   EAST ')).toBe('open e');
    expect(normalizeCommand('open e')).toBe('open e');
    expect(normalizeCommand('look Statue')).toBe('look statue');
    expect(normalizeCommand('southeast')).toBe('se');
  });

  it('drops opening a listed exit, whatever the spelling, and nothing else', () => {
    const commands = ['look statue', 'open e', 'open South', 'open se', 'open n', 'open gate', 'open e door', 'open', 'enter e'];
    expect(dropOpenExits(commands, ['E', 'south', 'se'])).toEqual(['look statue', 'open n', 'open gate', 'open e door', 'open', 'enter e']);
    expect(dropOpenExits(['open e'], [])).toEqual(['open e']);
  });
});

describe('Rejections', () => {
  it('remembers per situation until the cooldown passes, keeping the first spelling and one entry per command', () => {
    let now = 1_000;
    const memory = new Rejections(() => now);
    memory.note('a', 'open e');
    memory.note('a', 'Open East');
    memory.note('a', ' look statue ');
    memory.note('b', 'north');
    expect(memory.recent('a')).toEqual(['Open East', 'look statue']);
    expect(memory.recent('b')).toEqual(['north']);
    expect(memory.recent('c')).toEqual([]);
    now += DEFAULT_COOLDOWN_MS - 1;
    expect(memory.recent('a')).toHaveLength(2);
    now += 1;
    expect(memory.recent('a')).toEqual([]);
  });

  it('forgets the oldest situation when there are too many', () => {
    const memory = new Rejections(() => 1);
    for (let i = 0; i <= 200; i += 1) memory.note(`s${i}`, 'look');
    expect(memory.recent('s0')).toEqual([]);
    expect(memory.recent('s200')).toEqual(['look']);
  });
});

describe('the producer never offers a rejected command again in that situation', () => {
  it('names what was rejected in the prompt', () => {
    const prompt = buildWatcherPrompt(makeSituation(), { ...route, rejected: ['open e', 'open s'] });
    expect(prompt).toContain('REJECTED HERE RECENTLY (the player said no: do not propose these again):\n- open e\n- open s');
    expect(buildWatcherPrompt(makeSituation(), route)).not.toContain('REJECTED HERE');
    expect(buildWatcherPrompt(makeSituation(), { ...route, rejected: [] })).not.toContain('REJECTED HERE');
  });

  it('asks once more when the model repeats one, and takes the different answer', async () => {
    const { producer: p, model } = producer([reply('open east', { kind: 'interact' }), reply('exits')], ['open e']);
    const result = await p.produce(makeSituation());
    expect(result.suggestion?.command).toBe('exits');
    expect(validateSuggestion(result.suggestion).ok).toBe(true);
    expect(model.calls).toHaveLength(2);
    expect(model.calls[1]!.prompt).toContain('the player already rejected "open east" here');
  });

  it('holds back, with no ticket, when the model repeats it a second time', async () => {
    const { producer: p } = producer([reply('open e'), reply('open e')], ['open e']);
    const result = await p.produce(makeSituation());
    expect(result.suggestion).toBeUndefined();
    expect(result.tickets).toEqual([]);
    expect(result.held).toBe('the model only proposes "open e", which was rejected here');
  });

  it('files the usual ticket when the repair answer is unusable instead of repeated', async () => {
    const { producer: p } = producer([reply('open e'), 'not json'], ['open e']);
    const result = await p.produce(makeSituation());
    expect(result.held).toBeUndefined();
    expect(result.tickets).toHaveLength(1);
  });

  it('holds back a command the fight gate put in its place, when that one was rejected', async () => {
    const { producer: p } = producer([reply('kill goblin', { kind: 'fight-start-unknown' })], ['consider goblin'], async () => ({ action: 'replace', command: 'consider goblin', rationale: 'unknown monster' }));
    const result = await p.produce(makeSituation());
    expect(result).toMatchObject({ held: '"consider goblin" was rejected here' });
    expect(result.suggestion).toBeUndefined();
  });
});

describe('the service notes what was rejected or corrected', () => {
  async function answered(decision: Partial<Decision>) {
    const { producer: p } = producer([reply('open e')], []);
    const rejections = new Rejections(() => 1_000);
    const situation = makeSituation();
    const service = new SuggestionService({
      producer: p,
      situation: () => situation,
      tickets: { append: async () => ({ ok: true, written: true }), query: () => [] } as never,
      now: () => 1_000,
      rejections,
    });
    service.poke();
    await service.idle();
    const [suggestion] = service.current();
    service.answered({ id: 'd-1', suggestionId: suggestion!.id, character: 'Agate-F', at: 1_000, outcome: 'rejected', ...decision });
    return rejections.recent(situation.situationKey);
  }

  it('records a rejection and a correction to another command', async () => {
    expect(await answered({ outcome: 'rejected' })).toEqual(['open e']);
    expect(await answered({ outcome: 'corrected', command: 'exits' })).toEqual(['open e']);
    // a correction that names no command is still a no
    expect(await answered({ outcome: 'corrected' })).toEqual(['open e']);
  });

  it('records nothing for an approval, a "correction" to the same command, or a send the gate refused', async () => {
    expect(await answered({ outcome: 'approved', command: 'open e' })).toEqual([]);
    expect(await answered({ outcome: 'corrected', command: 'Open East' })).toEqual([]);
    expect(await answered({ outcome: 'refused' })).toEqual([]);
  });

  it('records nothing for a suggestion it no longer knows', async () => {
    expect(await answered({ outcome: 'rejected', suggestionId: 'gone' })).toEqual([]);
  });
});

describe('hint facts on the Simulacrum', () => {
  const engine = { hint: async () => ({ tier: 'instant' as const, commands: ['look statue', 'open n', 'open e'], guesses: ['look statue', 'open n', 'open e'], notes: [], tried: [], ms: 1 }) };

  it('leaves out opening a listed exit on the Simulacrum, and keeps it elsewhere', async () => {
    const situation = makeSituation();
    expect(await createHintFacts(engine, () => 'sandbox')(situation)).toEqual(['Hint (instant), only guesses: look statue']);
    expect(await createHintFacts(engine, () => 'dsl')(situation)).toEqual(['Hint (instant), only guesses: look statue | open n | open e']);
    expect(await createHintFacts(engine)(situation)).toEqual(['Hint (instant), only guesses: look statue | open n | open e']);
  });
});
