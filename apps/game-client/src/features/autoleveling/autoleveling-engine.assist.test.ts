// apps/game-client/src/features/autoleveling/autoleveling-engine.assist.test.ts
//
// Auto assist on the engine (mode 'auto_assist', runAssist): a ride-along that never walks. It runs the start buffs once, then idles until
// stopped, applying the weight rule out of combat and re-checking its gated buffs once per game tick, with a hold for a buff that does not land
// (RUNLOOP-03). Stop, pause, the emergency stop, a flee and a closed connection all end or freeze it with nothing sent afterwards.
// The engine talks to the real window event bus.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
// long waits in steps: the engine's chained timers (cast retries, the idle poll) need the event loop turned between them
const settle = async (ms: number) => {
  for (let t = 0; t < ms; t += 3000) await advance(3000);
};
jest.setTimeout(60_000);
const mark = (cmd: string): AutoLevelAction => ({ kind: 'send', cmd });
const ARMOR = "cast 'armor'";
const armorRow: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'armor', cmd: ARMOR };
const tick = () => emit('game:tick', {});
const count = (list: string[], cmd: string) => list.filter((c) => c === cmd).length;

function capture(name: string, field: string) {
  const values: string[] = [];
  const listener = (ev: Event) => {
    const value = ((ev as CustomEvent).detail as Record<string, unknown>)?.[field];
    if (typeof value === 'string') values.push(value);
  };
  window.addEventListener(name, listener);
  return { values, off: () => window.removeEventListener(name, listener) };
}

function config(pre: AutoLevelAction[] = [armorRow]): AutoLevelConfig {
  const base = createDefaultAutoLevelConfig();
  return {
    ...base,
    mode: 'auto_assist',
    moveSettleMs: 0,
    lookSettleMs: 0,
    postFightSettleMs: 0,
    init: { ...base.init, trainingPath: '', targets: [] },
    rest: { ...(base.rest ?? {}), startOfRound: [mark('REST_START')], endOfRound: [] } as AutoLevelConfig['rest'],
    steps: {
      ...base.steps,
      start: { pre, exec: [], post: [] },
      move: { pre: [], exec: [], post: [mark('MOVE_POST')] },
      reset: { endRound: [mark('RESET')], wait: [] },
    },
  };
}

let sends: ReturnType<typeof capture>;
let runStates: Array<{ status: string; step?: string; reason?: string }>;
let engine: AutoLevelingEngine;
let landing = false; // when true the game answers a cast with the affect

function make(cfg: AutoLevelConfig) {
  engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: (s) => runStates.push(s as never) });
  engine.bind();
  return engine as any; // the tests read private state
}

beforeEach(() => {
  jest.useFakeTimers();
  landing = false;
  runStates = [];
  sends = capture('shatteredarchive:send-command', 'cmd');
  window.addEventListener('shatteredarchive:send-command', onSend);
});

function onSend(ev: Event) {
  const cmd = String((ev as CustomEvent).detail?.cmd ?? '');
  if (landing && cmd === ARMOR) emit('game:affect-added', { n: 'armor' });
}

afterEach(async () => {
  window.removeEventListener('shatteredarchive:send-command', onSend);
  engine.stop();
  await settle(300_000);
  engine.unbind();
  sends.off();
  jest.useRealTimers();
});

describe('starting Auto assist', () => {
  it('runs with no route, sends the start buffs once, never walks and never runs the rest or lap rows', async () => {
    landing = true;
    make(config([mark('BUFF'), armorRow]));
    engine.start();
    await advance(5000);

    expect(sends.values).toEqual(['BUFF', ARMOR]);
    expect(runStates.filter((s) => s.status === 'running').map((s) => s.step)).toContain('assist:idle');
    expect(runStates.some((s) => s.status === 'error')).toBe(false);
    await settle(60_000);
    expect(count(sends.values, 'BUFF')).toBe(1);
    expect(sends.values).not.toContain('REST_START');
    expect(sends.values).not.toContain('RESET');
  });

  it('still refuses to start the other modes without a route (the check was not removed)', async () => {
    const cfg = { ...config(), mode: 'auto_level' as const };
    make(cfg);
    await engine.start();

    expect(runStates.at(-1)).toMatchObject({ status: 'error' });
    expect(sends.values).toEqual([]);
  });
});

describe('the buff rows while idle', () => {
  it('casts a missing affect again after it drops, once, and leaves an affect that is up alone (RUNLOOP-09)', async () => {
    landing = true;
    make(config());
    engine.start();
    await advance(5000);
    expect(count(sends.values, ARMOR)).toBe(1);

    tick();
    await advance(5000);
    expect(count(sends.values, ARMOR)).toBe(1); // up: nothing to do

    emit('game:affect-removed', { n: 'armor' });
    tick();
    await advance(5000);
    expect(count(sends.values, ARMOR)).toBe(2);
  });

  it('a buff that never lands: 3 casts at start and 3 in the first tick, none in the three ticks after, then 3 again (RUNLOOP-03)', async () => {
    make(config());
    engine.start();
    await settle(120_000);
    expect(count(sends.values, ARMOR)).toBe(3);

    tick();
    await settle(120_000);
    expect(count(sends.values, ARMOR)).toBe(6);

    for (let i = 0; i < 3; i++) {
      tick();
      await settle(120_000);
    }
    expect(count(sends.values, ARMOR)).toBe(6);

    tick();
    await settle(120_000);
    expect(count(sends.values, ARMOR)).toBe(9);
  });
});

describe('the weight rule', () => {
  it('fires once when the weight crosses the threshold out of combat, not again while over, and not during a fight', async () => {
    const cfg = config([]);
    cfg.weight = { atOrAbovePct: 80, commands: [mark('DROP')] };
    make(cfg);
    engine.start();
    await advance(2000);

    emit('game:char-data', { carry_weight: 90, can_carry_weight: 100, is_fighting: false });
    await advance(2000);
    expect(count(sends.values, 'DROP')).toBe(1);
    await advance(5000);
    expect(count(sends.values, 'DROP')).toBe(1);

    emit('game:char-data', { carry_weight: 50, can_carry_weight: 100, is_fighting: false });
    await advance(2000);
    emit('game:char-data', { carry_weight: 95, can_carry_weight: 100, is_fighting: true });
    await advance(3000);
    expect(count(sends.values, 'DROP')).toBe(1);
  });
});

describe('stop, pause, flee, disconnect', () => {
  it('Stop ends an idle run within a second and nothing is sent after it (RUNLOOP-02)', async () => {
    landing = true;
    make(config());
    const done = engine.start();
    await advance(5000);
    const sent = sends.values.length;

    engine.stop();
    await advance(1000);
    await done;
    tick();
    emit('game:char-data', { is_fighting: true });
    await settle(60_000);

    expect(sends.values).toHaveLength(sent);
    expect(runStates.at(-1)?.status).toBe('idle');
  });

  it('a pause freezes it, a resume carries on, and a change made while paused applies (E4)', async () => {
    const cfg = config([]);
    cfg.weight = { atOrAbovePct: 80, commands: [mark('DROP')] };
    make(cfg);
    engine.start();
    await advance(2000);

    engine.pause('user');
    cfg.weight = { atOrAbovePct: 80, commands: [mark('DROP_NEW')] };
    emit('game:char-data', { carry_weight: 90, can_carry_weight: 100, is_fighting: false });
    await advance(5000);
    expect(sends.values).toEqual([]);

    engine.resume();
    await advance(5000);
    expect(count(sends.values, 'DROP_NEW')).toBe(1);
    expect(count(sends.values, 'DROP')).toBe(0);
  });

  it('the emergency stop ends an idle run and nothing sends after it (RUNLOOP-06)', async () => {
    landing = true;
    make(config());
    const done = engine.start();
    await advance(5000);
    const sent = sends.values.length;

    expect(engine.emergencyStop()).toBe(true);
    await advance(1000);
    await done;
    tick();
    await settle(60_000);

    expect(sends.values).toHaveLength(sent);
  });

  it('a flee pauses the run and no buff is cast while it is paused (E3)', async () => {
    make(config());
    engine.start();
    await settle(120_000);
    const sent = sends.values.length;

    emit('event:flee:success', {});
    tick();
    await settle(120_000);

    expect(runStates.at(-1)).toMatchObject({ status: 'paused', reason: 'flee' });
    expect(sends.values).toHaveLength(sent);
  });

  it('a closed connection stops the run, sends nothing more, and forgets the buff hold (RUNLOOP-05, RUNLOOP-07, CONNLIFE-02)', async () => {
    const e = make(config());
    const done = engine.start();
    await settle(120_000);
    tick();
    await settle(120_000);
    expect(e.assistHold.size).toBe(1);
    const sent = sends.values.length;

    emit('game:remote-server:close', {});
    await advance(1000);
    await done;
    tick();
    emit('game:char-data', { is_fighting: true });
    await settle(120_000);

    expect(sends.values).toHaveLength(sent);
    expect(e.assistHold.size).toBe(0);
    expect(e.assistWaiting).toBe(false);
  });

  it('a second run starts with no hold from the first (CONNLIFE-02)', async () => {
    const e = make(config());
    e.assistHold.set('armor', 999);
    engine.start();
    await settle(120_000);

    expect(count(sends.values, ARMOR)).toBe(3);
  });
});
