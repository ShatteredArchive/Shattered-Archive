import { createFakeModel } from '../models/fake';
import type { ModelClient } from '../models/types';
import { makeSituation } from '../testing/situations';
import { whyItCannotWork } from './check';
import { createProducer } from './producer';
import type { Route } from './router';
import type { Situation } from './situation';

const ROUTE: Route = { sphere: 'world', facts: [], lessons: [], tried: ['world'] };

interface Screen {
  lines?: string[];
  sent?: string[];
  exits?: string[];
  inFight?: boolean;
  move?: number;
}
const screen = ({ lines = ['A worn statue stands here.'], sent, exits = ['N', 'E'], inFight = false, move = 80 }: Screen = {}): Situation =>
  makeSituation({
    lines,
    ...(sent === undefined ? {} : { sent }),
    game: { inFight, room: { name: 'Market Square', sector: '', exits }, vitals: { hp: 90, maxHp: 100, mana: 50, maxMana: 60, move, maxMove: 90 } },
  });
const why = (command: string, shown: Screen = {}, world: 'dsl' | 'sandbox' | undefined = 'sandbox', route: Route = ROUTE): string | undefined =>
  whyItCannotWork(screen(shown), command, route, world);

describe('whyItCannotWork: the game’s own lists, Simulacrum only', () => {
  it('refuses a word that is no command', () => {
    expect(why('loot corpse')).toBe('"loot" is not a command of this game');
    expect(why('loot corpse', {}, 'dsl')).toBeUndefined();
    expect(whyItCannotWork(screen(), 'loot corpse', ROUTE, undefined)).toBeUndefined();
    expect(why('get all corpse')).toBeUndefined();
  });

  it('refuses opening a listed exit and walking where none is listed', () => {
    expect(why('open east')).toBe('that exit is listed, so it is already open');
    expect(why('open east', {}, 'dsl')).toBeUndefined();
    expect(why('open south')).toBeUndefined();
    expect(why('south')).toBe('there is no open exit "s" from here');
    expect(why('south', {}, 'dsl')).toBeUndefined();
    expect(why('north')).toBeUndefined();
    // with no exit known nothing is said about them
    expect(why('south', { exits: [] })).toBeUndefined();
    expect(whyItCannotWork(makeSituation({ game: { room: undefined } }), 'south', ROUTE, 'sandbox')).toBeUndefined();
  });
});

describe('whyItCannotWork: what the screen rules out', () => {
  it('refuses attacking again, walking and resting in a fight, but not a skill or flee', () => {
    for (const command of ['kill goblin', 'murder goblin', 'n', 'rest', 'sleep', 'sit']) expect(why(command, { inFight: true })).toBeDefined();
    for (const command of ['kick', 'flee', 'consider goblin']) expect(why(command, { inFight: true })).toBeUndefined();
  });

  it('refuses walking while exhausted, out of movement, resting or asleep, when that is the newest news', () => {
    expect(why('n', { move: 0 })).toContain('no movement points');
    expect(why('n', { lines: ['You are too exhausted.'] })).toContain('too exhausted');
    expect(why('n', { lines: ['Nah... You feel too relaxed...', '<364hp>'] })).toContain('stand first');
    expect(why('n', { lines: ['In your dreams, or what?'] })).toContain('wake first');
    expect(why('n', { lines: ['Nah... You feel too relaxed...', 'You stand up.', 'A road.'] })).toBeUndefined();
    expect(why('stand', { lines: ['Nah... You feel too relaxed...'] })).toBeUndefined();
  });

  it('refuses a look at the room that was just shown', () => {
    expect(why('look', { lines: ['Market Square', 'Stalls crowd it.'] })).toBe('the room has just been shown');
    expect(why('exits', { lines: ['Market Square'] })).toBe('the room has just been shown');
    expect(why('look', { lines: ['You wake and stand up.'] })).toBeUndefined();
  });

  it('refuses looking at something the text does not name', () => {
    expect(why('look fountain')).toBe('nothing called "fountain" is named in the text');
    expect(why('examine exits')).toBe('"exits" is not a thing you can examine');
    expect(why('look at statue')).toBeUndefined();
    expect(why('l stat')).toBeUndefined();
    expect(why('look north')).toBeUndefined();
    expect(why('look self')).toBeUndefined();
    expect(why('look in')).toBeUndefined();
    expect(why('look gate', { lines: ['[Exits: north gate]'] })).toContain('"gate"');
    // a word only a hint names (answered here before) is allowed
    expect(why('look fountain', {}, 'sandbox', { ...ROUTE, hints: ['Hint: look fountain'] })).toBeUndefined();
  });

  it('refuses a name that starts with an article: the game reads one word', () => {
    expect(why('consider the statue')).toBe('the game reads only one word there: name it without "the"');
    expect(why('get a sword', {}, 'dsl')).toContain('without "a"');
    expect(why('look at the statue')).toContain('without "the"');
    expect(why('say the word')).toBeUndefined();
  });

  it('refuses aiming at what only scan shows, which is in another room', () => {
    const scanned = { lines: ['Looking around you see:', 'The Royal Taskmaster, nearby to the west.'] };
    expect(why('consider taskmaster', scanned)).toBe('"taskmaster" is in another room: walk there first');
    expect(why('kill orc', { lines: ['An orc, not far north.', 'An orc, off in the distance north.'] })).toBeDefined();
    expect(why('w', { ...scanned, exits: ['W'] })).toBeUndefined();
    // also in this room: it can be reached
    expect(why('consider taskmaster', { lines: ['The Royal Taskmaster is here.', 'The Royal Taskmaster, nearby to the west.'] })).toBeUndefined();
    expect(why('consider goblin', scanned)).toBeUndefined();
  });

  it('refuses the information command that was just typed, and only that one', () => {
    expect(why('score', { sent: ['score'] })).toContain('just typed');
    expect(why('i', { sent: ['north', 'i'] })).toContain('just typed');
    expect(why('score', { sent: ['score', 'north'] })).toBeUndefined();
    expect(why('eat bread', { sent: ['eat bread'] })).toBeUndefined();
    expect(why('score')).toBeUndefined();
  });
});

describe('the producer with a check', () => {
  const answer = (command: string): string => JSON.stringify({ command, kind: 'info', sphere: 'world', rationale: 'r', confidence: 0.5 });
  const scripted = (commands: string[], prompts: string[]): ModelClient => ({
    ...createFakeModel(),
    generate: async (_role, prompt) => {
      prompts.push(prompt);
      return { ok: true, text: answer(commands[Math.min(prompts.length, commands.length) - 1]) };
    },
  });
  const produce = (commands: string[], prompts: string[]) =>
    createProducer({
      model: scripted(commands, prompts),
      route: async () => ROUTE,
      mapEvidence: () => null,
      check: (situation, command, route) => whyItCannotWork(situation, command, route, 'sandbox'),
      now: () => 1,
    }).produce(screen());

  it('tells the model why once and shows the second answer', async () => {
    const prompts: string[] = [];
    const result = await produce(['open east', 'north'], prompts);
    expect(result.suggestion?.command).toBe('north');
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('"open east" cannot work here, that exit is listed, so it is already open');
  });

  it('shows nothing, files no ticket and says why when the model insists', async () => {
    const result = await produce(['open east'], []);
    expect(result.suggestion).toBeUndefined();
    expect(result.tickets).toEqual([]);
    expect(result.held).toBe('"open east" cannot work: that exit is listed, so it is already open');
  });
});
