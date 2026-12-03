// apps/game-client/src/features/autoleveling/autoleveling-engine.fightSequence.test.ts
//
// The steps that run once a fight is on (runFightSequence, moved out of flushInjected for Auto assist): their order, the lock released at the end,
// and the backstop that pauses the run instead of ending it when the fight never ends (RUNLOOP-01). The engine talks to the real window event bus.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const mark = (cmd: string): AutoLevelAction => ({ kind: 'send', cmd });

function capture(name: string, field: string) {
  const values: string[] = [];
  const listener = (ev: Event) => {
    const value = ((ev as CustomEvent).detail as Record<string, unknown>)?.[field];
    if (typeof value === 'string') values.push(value);
  };
  window.addEventListener(name, listener);
  return { values, off: () => window.removeEventListener(name, listener) };
}

function config(overrides: Partial<AutoLevelConfig['steps']> = {}): AutoLevelConfig {
  const base = createDefaultAutoLevelConfig();
  return {
    ...base,
    mode: 'auto_level',
    moveSettleMs: 0,
    lookSettleMs: 0,
    postFightSettleMs: 0,
    steps: {
      ...base.steps,
      fight: { pre: [mark('PRE')], exec: [mark('HIT')], post: [mark('POST')] },
      postFight: { pre: [], exec: [mark('LOOT')], post: [] },
      identify: { pre: [], exec: [mark('SCAN')], post: [] },
      ...overrides,
    },
  };
}

let sends: ReturnType<typeof capture>;
let runStates: Array<{ status: string; step?: string; reason?: string; message?: string }>;
let engine: AutoLevelingEngine;

function make(cfg: AutoLevelConfig) {
  engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: (s) => runStates.push(s as never) });
  engine.bind();
  return engine as any; // the tests call the private method directly
}

beforeEach(() => {
  jest.useFakeTimers();
  sends = capture('shatteredarchive:send-command', 'cmd');
  runStates = [];
});

afterEach(async () => {
  engine.stop();
  await advance(60_000);
  engine.unbind();
  sends.off();
  jest.useRealTimers();
});

describe('runFightSequence', () => {
  it('runs fight.pre, the exec rows, fight.post, the buff recheck, postFight and the room re-scan in that order, then unlocks encounters', async () => {
    const e = make(config());
    e.encounterLocked = true;
    emit('game:char-data', { is_fighting: true });

    const done = e.runFightSequence(1, 'a goblin');
    await advance(100);
    expect(sends.values).toEqual(['PRE', 'HIT']);

    emit('game:char-data', { is_fighting: false });
    await advance(3000);
    await advance(21_000); // the room re-scan gives up after its hard cap when no room text arrives
    await done;

    // '~' is the queue clear the sequence sends after postFight because commands were sent during the fight (clearQueueIfBuiltUp)
    expect(sends.values).toEqual(['PRE', 'HIT', 'POST', 'LOOT', '~', 'SCAN']);
    const steps = runStates.filter((s) => s.status === 'running').map((s) => s.step);
    expect(steps.indexOf('fight.pre')).toBeLessThan(steps.indexOf('fight.exec'));
    expect(steps.indexOf('fight.exec')).toBeLessThan(steps.indexOf('fight.post'));
    expect(steps.indexOf('fight.post')).toBeLessThan(steps.indexOf('postFight.buffs'));
    expect(steps.indexOf('postFight.buffs')).toBeLessThan(steps.indexOf('postFight'));
    expect(steps.indexOf('postFight')).toBeLessThan(steps.indexOf('identify'));
    expect(e.encounterLocked).toBe(false);
  });

  it('with no exec rows waits for the fight to end without sending, and a fight that never ends pauses the run with a reason instead of ending it (RUNLOOP-01)', async () => {
    const e = make(config({ fight: { pre: [mark('PRE')], exec: [], post: [mark('POST')] } }));
    emit('game:char-data', { is_fighting: true });

    const done = e.runFightSequence(1, 'a goblin');
    done.catch(() => undefined); // Stop in afterEach ends the pause by rejecting: expected
    await advance(10 * 60_000 + 1000);

    expect(sends.values).toEqual(['PRE']);
    const last = runStates.at(-1);
    expect(last).toMatchObject({ status: 'paused', reason: 'timeout', message: 'the fight did not end' });
  });
});
