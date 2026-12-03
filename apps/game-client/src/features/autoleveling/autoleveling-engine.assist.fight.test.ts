// apps/game-client/src/features/autoleveling/autoleveling-engine.assist.fight.test.ts
//
// Auto assist in a fight: GMCP says the character is fighting (the game's own autoassist joined the group's fight), so the engine runs the
// player's fight rows without sending any initiation command; a selected target seen while idle is engaged once; a target match from an
// earlier fight cannot end or colour a new one (RUNLOOP-11, RUNLOOP-13, CMDTPL-01). The engine talks to the real window event bus.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
// long waits in steps: the engine's chained timers (the idle poll, the fight loop) need the event loop turned between them
const settle = async (ms: number) => {
  for (let t = 0; t < ms; t += 1000) await advance(1000);
};
jest.setTimeout(60_000);

const mark = (cmd: string, extra: Record<string, unknown> = {}): AutoLevelAction => ({ kind: 'send', cmd, ...extra }) as AutoLevelAction;
const fighting = (v: boolean) => emit('game:char-data', { is_fighting: v });
const see = (line: string) => emit('shatteredarchive:raw-data', { text: `${line}\r\n`, rawText: `${line}\r\n` });
const count = (list: string[], cmd: string) => list.filter((c) => c === cmd).length;

const GOBLIN = { cleanName: 'goblin', name: 'a goblin', lookName: 'A goblin snarls here.', keywords: ['goblin'] };

function config(targets = [GOBLIN], exec: AutoLevelAction[] = [mark('HIT'), mark('bash {name}')]): AutoLevelConfig {
  const base = createDefaultAutoLevelConfig();
  return {
    ...base,
    mode: 'auto_assist',
    moveSettleMs: 0,
    lookSettleMs: 0,
    postFightSettleMs: 0,
    init: { ...base.init, trainingPath: '', targets, initiationCommand: 'kill {name}' },
    steps: {
      ...base.steps,
      start: { pre: [], exec: [], post: [] },
      fight: { pre: [mark('PRE')], exec, post: [mark('POST')] },
      postFight: { pre: [], exec: [], post: [] },
      identify: { pre: [], exec: [mark('SCAN')], post: [] },
    },
  };
}

let sends: string[];
let engine: AutoLevelingEngine;
let done: Promise<void>;
let states: Array<{ status: string; message?: string }>;
let onSend: (ev: Event) => void;

function begin(cfg: AutoLevelConfig) {
  engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: (s) => states.push(s as never) });
  engine.bind();
  done = engine.start();
  return engine as any; // the tests read and set private state
}

beforeEach(() => {
  jest.useFakeTimers();
  sends = [];
  states = [];
  onSend = (ev) => sends.push(String((ev as CustomEvent).detail?.cmd ?? ''));
  window.addEventListener('shatteredarchive:send-command', onSend);
});

afterEach(async () => {
  window.removeEventListener('shatteredarchive:send-command', onSend);
  engine.stop();
  await settle(60_000);
  engine.unbind();
  jest.useRealTimers();
});

describe('a fight the game started', () => {
  it('runs fight.pre, the rows and fight.post with no initiation command, drops {name}, and works with no targets selected (RUNLOOP-13, CMDTPL-01, E2)', async () => {
    begin(config([]));
    await settle(1000);

    fighting(true);
    await settle(1000);
    expect(sends).toEqual(['PRE', 'HIT', 'bash']);

    fighting(false);
    await settle(4000);
    expect(sends).toContain('POST');
    expect(sends.filter((c) => c.startsWith('kill'))).toEqual([]);
  });

  it('a fight rule gated out of combat is not sent and one gated in combat is (the existing gates stay)', async () => {
    begin(config([], [mark('OUT_ONLY', { combatState: 'out' }), mark('IN_ONLY', { combatState: 'in' })]));
    await settle(1000);

    fighting(true);
    await settle(1000);

    expect(sends).toEqual(['PRE', 'IN_ONLY']);
  });

  it('two fights back to back run two sequences, and the second does not carry the first target (E1)', async () => {
    const e = begin(config());
    await settle(1000);

    see(GOBLIN.lookName);
    await settle(1000);
    expect(count(sends, 'kill goblin')).toBe(1);
    fighting(true);
    await settle(1000);
    expect(sends).toContain('bash goblin');
    fighting(false);
    await settle(30_000); // the sequence ends with the room re-scan, which gives up after its cap
    expect(e.encounterLocked).toBe(false);

    sends.length = 0;
    fighting(true);
    await settle(1000);

    expect(count(sends, 'PRE')).toBe(1);
    expect(sends).toContain('bash');
    expect(sends).not.toContain('bash goblin');
  });
});

describe('a selected target seen', () => {
  it('seen while idle: the initiation command is sent once, then the rows run when GMCP says fighting', async () => {
    begin(config());
    await settle(1000);

    see(GOBLIN.lookName);
    await settle(1000);
    expect(sends).toEqual(['kill goblin']);

    fighting(true);
    await settle(1000);
    expect(sends).toEqual(['kill goblin', 'PRE', 'HIT', 'bash goblin']);
    expect(count(sends, 'kill goblin')).toBe(1);
  });

  it('the line and the fighting flag arriving together, in either order, send no initiation command (RUNLOOP-11)', async () => {
    begin(config());
    await settle(1000);

    see(GOBLIN.lookName); // the room line first: the engage is queued, then the flag flips before the loop looks
    fighting(true);
    await settle(1000);
    expect(sends.filter((c) => c.startsWith('kill'))).toEqual([]);
    expect(sends).toContain('PRE');

    fighting(false);
    await settle(30_000);
    sends.length = 0;

    fighting(true); // the flag first: the line afterwards is only tracked
    see(GOBLIN.lookName);
    await settle(1000);
    expect(sends.filter((c) => c.startsWith('kill'))).toEqual([]);
    expect(count(sends, 'PRE')).toBe(1);
  });
});

describe('the death line', () => {
  it('a match older than 15 seconds does not end a new fight; a fresh one does (RUNLOOP-13)', async () => {
    const e = begin(config());
    await settle(1000);

    e.lastEncounterMatch = { targetCleanName: 'bear', lookName: 'A bear stands here.', at: Date.now() - 20_000 };
    fighting(true);
    await settle(1000);
    expect(e.lastEncounterMatch).toBeNull();
    emit('event:creature-death', { text: 'A bear is DEAD!!' });
    expect(e.isFighting).toBe(true);

    fighting(false);
    await settle(30_000);

    e.lastEncounterMatch = { targetCleanName: 'goblin', lookName: GOBLIN.lookName, at: Date.now() - 5000 };
    fighting(true);
    await settle(1000);
    expect(e.lastEncounterMatch).not.toBeNull();
    emit('event:creature-death', { text: 'A goblin is DEAD!!' });
    expect(e.isFighting).toBe(false);
  });
});

describe('Stop in a fight', () => {
  it('sends nothing afterwards, whatever the game says next (RUNLOOP-07)', async () => {
    begin(config());
    await settle(1000);
    fighting(true);
    await settle(1000);
    const sent = sends.length;

    engine.stop();
    await settle(1000);
    await done;
    emit('game:tick', {});
    fighting(false);
    fighting(true);
    see(GOBLIN.lookName);
    await settle(30_000);

    expect(sends).toHaveLength(sent);
  });
});

describe('a Stop or an error inside the assist loop', () => {
  it('a Stop that ends a wait while a fight is paused ends the run without an error', async () => {
    begin(config());
    await settle(1000);
    fighting(true);
    await settle(1000);

    engine.pause('user');
    fighting(false); // the paused fight "ends": the sequence is held at its next step
    await settle(1000);
    engine.stop();
    await settle(1000);
    await done;

    expect(states.some((s) => s.status === 'error')).toBe(false);
    expect(states.at(-1)?.status).toBe('idle');
  });

  it('an error that is not a Stop is reported, not swallowed', async () => {
    const e = begin(config());
    jest.spyOn(e, 'flushInjected').mockRejectedValue(new Error('boom'));
    await settle(2000);
    await done;

    expect(states.at(-1)).toMatchObject({ status: 'idle' });
    expect(states.find((s) => s.status === 'error')?.message).toBe('boom');
  });
});
