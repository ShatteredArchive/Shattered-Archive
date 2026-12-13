import { SCENARIOS } from '../bench/scenarios';
import { makeSituation } from '../testing/situations';
import type { RingEvent } from '../tail/pipeline';
import { isGameCommand } from './commands';
import { COMMANDS, GOALS, PRIMER } from './knowledge';
import { buildWatcherPrompt } from './prompt';
import type { Route } from './router';
import { sentCommands } from './situation';

const typed = (command: string): RingEvent => ({ type: 'command', at: 1, command });
const login: RingEvent = { type: 'login', at: 1 };
const connected: RingEvent = { type: 'session', at: 1, state: 'connected' };
const closed: RingEvent = { type: 'session', at: 1, state: 'closed' };
const asIs = (text: string): string => text;
const ROUTE: Route = { sphere: 'world', facts: [], lessons: [], tried: ['world'] };

describe('sentCommands', () => {
  it('returns the last commands since login, oldest first, coloured text removed and names replaced', () => {
    const events: RingEvent[] = [connected, typed('Somename'), typed('hunter2'), login, typed('look'), typed(' \x1b[1mnorth\x1b[0m '), typed('consider Velmora'), typed('open east')];
    expect(sentCommands(events, 3, (text) => text.replace('Velmora', 'Agate-F'))).toEqual(['north', 'consider Agate-F', 'open east']);
    expect(sentCommands(events, 10, asIs)).toEqual(['look', 'north', 'consider Velmora', 'open east']);
  });

  it('gives nothing typed on a connection with no login seen: a name and password at the prompt never get out', () => {
    expect(sentCommands([login, typed('look'), closed, connected, typed('Somename'), typed('north')], 5, asIs)).toEqual([]);
  });

  it('stops at a closed connection, and keeps what is left when the login has left the ring', () => {
    expect(sentCommands([login, typed('south'), closed, typed('north')], 5, asIs)).toEqual(['north']);
    expect(sentCommands([typed('look'), { type: 'lines', at: 1, lines: ['x'] }, typed('east')], 5, asIs)).toEqual(['look', 'east']);
  });

  it('never keeps a password command or words the game does not know', () => {
    const events: RingEvent[] = [login, typed('password old new'), typed('pas old new'), typed('hunter2'), typed(''), typed('pick east')];
    expect(sentCommands(events, 5, asIs)).toEqual(['pick east']);
  });
});

describe('what the model is told', () => {
  it('states the goal of the mode, the commands, how the game works and what was just typed', () => {
    const prompt = buildWatcherPrompt(makeSituation({ sent: ['north', 'open north'] }), ROUTE);
    expect(prompt).toContain(`GOAL: ${GOALS.exploration}`);
    for (const line of [...COMMANDS, ...PRIMER]) expect(prompt).toContain(`- ${line}`);
    expect(prompt).toContain('YOU JUST TYPED (oldest first): north, open north. The text above already shows what came of it.');
    expect(prompt).toContain('"kind" only labels your command and is never part of it.');
    expect(buildWatcherPrompt(makeSituation({ mode: 'battle' }), ROUTE)).toContain(`GOAL: ${GOALS.battle}`);
  });

  it('says nothing about typed commands when there are none', () => {
    expect(buildWatcherPrompt(makeSituation(), ROUTE)).not.toContain('YOU JUST TYPED');
    expect(buildWatcherPrompt(makeSituation({ sent: [] }), ROUTE)).not.toContain('YOU JUST TYPED');
  });

  it('says when the room itself has not been shown yet, and only then', () => {
    const note = 'The room has not been shown to you yet';
    expect(buildWatcherPrompt(makeSituation({ lines: [] }), ROUTE)).toContain(note);
    expect(buildWatcherPrompt(makeSituation({ lines: ['<364hp 100m 412mv>'] }), ROUTE)).toContain(note);
    // the room's title may simply have scrolled away: that is not a room never shown
    expect(buildWatcherPrompt(makeSituation({ lines: ['You get a long sword.', '<364hp 100m 412mv>'] }), ROUTE)).not.toContain(note);
    expect(buildWatcherPrompt(makeSituation({ game: { room: undefined } }), ROUTE)).not.toContain(note);
  });

  it('names only commands the game has', () => {
    const verbs = COMMANDS.flatMap((line) => line.slice(line.indexOf(':') + 1).replace(/\([^)]*\)|<[^>]*>/g, '').split(','))
      .map((part) => part.trim().split(' ')[0])
      .filter((verb) => verb !== '' && !verb.startsWith('<'));
    expect(verbs.length).toBeGreaterThan(30);
    expect(verbs.filter((verb) => !isGameCommand(verb))).toEqual([]);
  });

  it('holds no room name or screen line of a bench scenario', () => {
    const knowledge = [...Object.values(GOALS), ...COMMANDS, ...PRIMER].join('\n').toLowerCase();
    for (const scenario of SCENARIOS) {
      expect([scenario.id, knowledge.includes(scenario.room.name.toLowerCase())]).toEqual([scenario.id, false]);
      for (const line of scenario.lines.filter((l) => l.length > 15)) expect([scenario.id, knowledge.includes(line.toLowerCase())]).toEqual([scenario.id, false]);
    }
  });
});
