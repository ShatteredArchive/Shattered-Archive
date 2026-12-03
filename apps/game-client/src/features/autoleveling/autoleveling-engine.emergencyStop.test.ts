// apps/game-client/src/features/autoleveling/autoleveling-engine.emergencyStop.test.ts
//
// The player's emergency stop on the engine: a run ends and sends nothing more, whatever arrives afterwards; with no run it says
// nothing; and a start that is still preparing never begins.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const moved = () => emit('shatteredarchive:movement-succeeded', { cmd: 'n', room: { room: 'Some Room', sector: 'inside', exits: [] } });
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

function config(lapMs: number): AutoLevelConfig {
  const base = createDefaultAutoLevelConfig();
  return {
    ...base,
    mode: 'auto_level',
    loopRounds: true,
    roundLoopTimeMs: lapMs,
    moveSettleMs: 0,
    lookSettleMs: 0,
    postFightSettleMs: 0,
    init: { ...base.init, trainingPath: 'n', targets: [] },
    steps: { ...base.steps, move: { pre: [], exec: [], post: [mark('MARK_POST')] }, reset: { endRound: [mark('MARK_RESET')], wait: [] } },
  };
}

let sends: ReturnType<typeof capture>;
let writes: ReturnType<typeof capture>;
let runStates: Array<{ status: string }>;
let engine: AutoLevelingEngine;

function make(cfg: AutoLevelConfig, getLearnedCooldown?: () => Promise<number | null>) {
  engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: (s) => runStates.push(s), getLearnedCooldown });
  engine.bind();
  return engine;
}

beforeEach(() => {
  jest.useFakeTimers();
  sends = capture('shatteredarchive:send-command', 'cmd');
  writes = capture('shatteredarchive:write-terminal', 'rawText');
  runStates = [];
});

afterEach(async () => {
  engine.stop();
  await advance(300_000);
  engine.unbind();
  sends.off();
  writes.off();
  jest.useRealTimers();
});

it('ends a run waiting for a move, and the late reply sends nothing (C4, E8)', async () => {
  make(config(60_000));
  engine.start();
  await advance(10);
  expect(sends.values).toEqual(['n']);

  expect(engine.emergencyStop()).toBe(true);
  moved();
  await advance(300_000);

  expect(sends.values).toEqual(['n']);
  expect(runStates.at(-1)?.status).toBe('idle');
});

it('ends a run in the wait between laps within a second, with nothing more sent (C1)', async () => {
  make(config(180_000));
  const done = engine.start();
  await advance(10);
  moved();
  await advance(100);
  expect(sends.values).toContain('MARK_RESET');
  const sentAtStop = sends.values.length;

  engine.emergencyStop();
  await advance(1000);
  await done;
  await advance(300_000);

  expect(sends.values).toHaveLength(sentAtStop);
});

it('says nothing and reports nothing when there is no run (E10)', () => {
  make(config(60_000));

  expect(engine.emergencyStop()).toBe(false);

  expect(writes.values).toEqual([]);
  expect(runStates).toEqual([]);
  expect(sends.values).toEqual([]);
});

it('keeps a start that is still preparing from ever beginning (E12)', async () => {
  const cfg = config(60_000);
  cfg.steps.fight.exec = [{ kind: 'send_cooldown', cmd: 'bash', cooldownSec: 5 } as AutoLevelAction];
  let answer: () => void = () => {};
  make(cfg, () => new Promise((resolve) => (answer = () => resolve(null))));
  const done = engine.start();

  expect(engine.emergencyStop()).toBe(true);
  answer();
  await done;
  await advance(60_000);

  expect(sends.values).toEqual([]);
  expect(writes.values.filter((w) => w.includes('started'))).toEqual([]);
});

it('does not stay stopped: the next start runs', async () => {
  make(config(60_000));
  engine.emergencyStop();

  engine.start();
  await advance(10);

  expect(sends.values).toEqual(['n']);
});
