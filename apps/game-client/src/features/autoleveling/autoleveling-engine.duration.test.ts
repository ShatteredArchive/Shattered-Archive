// apps/game-client/src/features/autoleveling/autoleveling-engine.duration.test.ts
//
// Recasting a buff before it runs out (a row with `atTicks`). The engine talks to the real window event bus (jsdom): tests play
// the game's side with affect, tick and text events and read the commands off `shatteredarchive:send-command`. Timers are fake.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig, AutoLevelCriticalBuff } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const rawText = (text: string) => emit('shatteredarchive:raw-data', { text, rawText: text, fromUserScript: false });
const fight = (on: boolean) => emit('game:char-data', { is_fighting: on });
const tick = () => emit('game:tick', {});
const added = (d: number, n = 'sanctuary') => emit('game:affect-added', { n, d });
const removed = (n = 'sanctuary') => emit('game:affect-removed', { n });
/** The game's report of a recast of an affect that is up: removed, then added. */
const recast = (d = 24, n = 'sanctuary') => {
  removed(n);
  added(d, n);
};
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const moved = () => emit('shatteredarchive:movement-succeeded', { cmd: 'n', room: { room: 'Some Room', sector: 'inside', exits: [] } });

const CAST = "cast 'sanctuary'";
const SANC: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'sanctuary', cmd: CAST, atTicks: 1 };
const ITEM: AutoLevelCriticalBuff = { affect: 'sanctuary', cmd: CAST, inCombatCmd: 'quaff sanctuary' };

function capture(name: string, field: 'cmd' | 'rawText') {
  const seen: string[] = [];
  const listener = (ev: Event) => {
    const value = ((ev as CustomEvent).detail as Record<string, unknown> | undefined)?.[field];
    if (typeof value === 'string') seen.push(value);
  };
  window.addEventListener(name, listener);
  return { seen, off: () => window.removeEventListener(name, listener) };
}

let sends: ReturnType<typeof capture>;
let term: ReturnType<typeof capture>;
const sent = () => sends.seen;
const lines = (part: string) => term.seen.filter((w) => w.includes(part));

beforeEach(() => {
  jest.useFakeTimers();
  sends = capture('shatteredarchive:send-command', 'cmd');
  term = capture('shatteredarchive:write-terminal', 'rawText');
});
afterEach(() => {
  sends.off();
  term.off();
  jest.useRealTimers();
});

function config(rows: AutoLevelAction[], criticalBuffs: AutoLevelCriticalBuff[] = []): AutoLevelConfig {
  const base = createDefaultAutoLevelConfig();
  return { ...base, mode: 'auto_level', lookSettleMs: 0, criticalBuffs, steps: { ...base.steps, start: { pre: rows, exec: [], post: [] } } };
}

/** An engine with a run going. */
function makeEngine(rows: AutoLevelAction[] = [SANC], criticalBuffs: AutoLevelCriticalBuff[] = []) {
  const cfg = config(rows, criticalBuffs);
  const engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: () => {} }) as any;
  engine.bind();
  engine.cfg = cfg;
  engine.running = true;
  return { engine, cfg };
}

/** In a fight with sanctuary two ticks from gone: the next tick brings it to 1. */
function fightingWithSanctuary(rows?: AutoLevelAction[], criticalBuffs?: AutoLevelCriticalBuff[]) {
  const made = makeEngine(rows, criticalBuffs);
  added(2);
  fight(true);
  return made;
}

describe('when a duration row is due', () => {
  it('is cast on the tick that brings it to the chosen number, once, and a successful recast ends it (C6, RUNLOOP-09)', async () => {
    fightingWithSanctuary([SANC], [ITEM]);
    await advance(0);
    expect(sent()).toEqual([]); // two ticks left, wanted at one

    tick();
    await advance(0);
    expect(sent()).toEqual(['quaff sanctuary']);

    recast();
    await advance(30_000);
    expect(sent()).toEqual(['quaff sanctuary']); // the removal in the middle of the recast set nothing else off
  });

  it('a row without a duration is left alone by a tick (E9)', async () => {
    fightingWithSanctuary([{ kind: 'if_affect_missing', affectName: 'sanctuary', cmd: CAST }]);
    tick();
    tick();
    await advance(10_000);
    expect(sent()).toEqual([]);
  });

  it('walking, a tick sends nothing: the check before the next step does', async () => {
    const { engine } = makeEngine();
    added(0);
    tick();
    await advance(0);
    expect(sent()).toEqual([]);

    const step = engine.castDueBeforeStep();
    await advance(0);
    expect(sent()).toEqual([CAST]);
    recast();
    await step;
  });

  it.each([
    ['between laps', 'lapWaiting', true],
    ['waiting in sightsee', 'sightseeWait', { resolve: () => {}, reject: () => {} }],
  ])('%s, a tick casts it', async (_name, field, value) => {
    const { engine } = makeEngine();
    added(2);
    engine[field] = value;
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('a permanent affect is never due (E1)', async () => {
    const { engine } = makeEngine();
    added(-1);
    fight(true);
    for (let i = 0; i < 5; i++) tick();
    await engine.execAction(SANC, 1);
    await engine.castDueBeforeStep();
    expect(sent()).toEqual([]);
  });

  it.each([
    ['added with 0 ticks', 1, 0],
    ['a number above the whole duration', 99, 24],
  ])('%s: one attempt per tick however often it is checked (E2)', async (_name, atTicks, d) => {
    const row: AutoLevelAction = { ...SANC, atTicks } as AutoLevelAction;
    const { engine } = makeEngine([row]);
    added(d);
    fight(true);
    const checkEveryWay = async () => {
      void engine.execAction(row, 1);
      void engine.castDueBeforeStep();
      await advance(5000);
    };
    const itTakes = async () => {
      await advance(0);
      recast(d); // it took, and the affect is still "due" by the row's number
      await advance(100);
    };

    void engine.execAction(row, 1);
    await itTakes();
    await checkEveryWay();
    await checkEveryWay();
    expect(sent()).toHaveLength(1);

    tick(); // the next tick opens one more attempt
    await itTakes();
    await checkEveryWay();
    expect(sent()).toHaveLength(2);
  });

  it.each([
    // [combat setting, fighting, has an item action, what is sent]
    [undefined, true, false, [CAST]],
    [undefined, true, true, ['quaff sanctuary']],
    [undefined, false, true, [CAST]],
    ['in', true, false, [CAST]],
    ['in', true, true, ['quaff sanctuary']],
    ['in', false, true, []],
    ['out', true, false, []],
    ['out', true, true, []],
    ['out', false, true, [CAST]],
  ] as const)('combat setting %s, fighting %s, item action %s (E6)', async (combatState, fighting, item, expected) => {
    const row = { ...SANC, ...(combatState ? { combatState } : {}) } as AutoLevelAction;
    const { engine } = makeEngine([row], item ? [ITEM] : []);
    added(2);
    if (fighting) fight(true);
    else engine.lapWaiting = true;
    tick();
    await advance(0);
    expect(sent()).toEqual(expected);
  });

  it('an affect that drops mid-fight is cast at once, not after the fight (E13)', async () => {
    makeEngine();
    added(20);
    fight(true);
    removed();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('a condition that does not hold keeps it back until it does', async () => {
    const row = { ...SANC, vitalsGate: { stat: 'mp', op: 'above', pct: 50 } } as AutoLevelAction;
    fightingWithSanctuary([row]);
    emit('game:char-data', { is_fighting: true, mana: 10, max_mana: 100 });
    tick();
    await advance(0);
    expect(sent()).toEqual([]);

    emit('game:char-data', { is_fighting: true, mana: 90, max_mana: 100 });
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('once per fight holds for the recast too', async () => {
    fightingWithSanctuary([{ ...SANC, onceKey: 'fight' } as AutoLevelAction]);
    tick();
    await advance(0);
    recast(1);
    await advance(100);
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('is held near a level-up (E11)', async () => {
    const { engine } = fightingWithSanctuary([SANC], [{ ...ITEM, holdNearLevel: true }]);
    engine.estKillXp = 100;
    engine.lastTnl = 50;
    tick();
    await advance(0);
    removed();
    await advance(0);
    expect(sent()).toEqual([]);
  });

  it('a command with a placeholder is refused with one line, never sent (C8, CMDTPL-01)', async () => {
    fightingWithSanctuary([{ ...SANC, cmd: 'quaff <potion>' } as AutoLevelAction]);
    tick();
    await advance(0);
    tick();
    await advance(0);
    expect(sent()).toEqual([]);
    expect(lines('not sent: "quaff <potion>"')).toHaveLength(1);
  });

  it('an edit to the duration during a run is read at the next check (C10)', async () => {
    const { cfg } = fightingWithSanctuary([{ ...SANC, atTicks: 0 } as AutoLevelAction]);
    tick(); // one left
    await advance(0);
    expect(sent()).toEqual([]);
    cfg.steps.start.pre = [{ ...SANC, atTicks: 5 } as AutoLevelAction];
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });
});

describe('failures (C2, RUNLOOP-03)', () => {
  it('a cast that never takes is tried three times, then left alone until the affect drops', async () => {
    const { engine } = fightingWithSanctuary();
    tick();
    await advance(30_000);
    expect(sent()).toEqual([CAST, CAST, CAST]);
    expect(lines('gave up on sanctuary after 3 tries')).toHaveLength(1);

    tick();
    await advance(5000);
    await engine.execAction(SANC, 1); // the lap-start / after-fight check leaves an affect that is still up alone too
    await engine.castDueBeforeStep();
    expect(sent()).toHaveLength(3);

    removed();
    await advance(0);
    expect(sent()).toHaveLength(4);
  });

  it('a buff that is missing and out of retries is still cast at lap start and after a fight, not per tick or step', async () => {
    const { engine } = makeEngine();
    fight(true);
    tick();
    await advance(30_000);
    expect(sent()).toHaveLength(3); // never took: the affect is still absent

    tick();
    await advance(5000);
    await engine.castDueBeforeStep();
    expect(sent()).toHaveLength(3);

    const regular = engine.execAction(SANC, 1);
    await advance(0);
    expect(sent()).toHaveLength(4);
    added(24);
    await regular;
  });

  it.each([
    'You are already protected.',
    'You are already shifted out of phase.',
    'You are already airborne.',
    'You are already flying.',
  ])('"%s": no retry, one line, nothing more until it drops (E4)', async (refusal) => {
    const { engine } = fightingWithSanctuary();
    tick();
    await advance(0);
    rawText(`${refusal}\r\n`);
    await advance(30_000);
    tick();
    await advance(30_000);
    await engine.execAction(SANC, 1);
    expect(sent()).toEqual([CAST]);
    expect(lines('sanctuary is still up and the game will not recast it yet')).toHaveLength(1);

    removed();
    await advance(0);
    expect(sent()).toEqual([CAST, CAST]);
  });

  it('"already up" ends a cast of a row without a duration too: no retry', async () => {
    const row: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'sanctuary', cmd: CAST };
    const { engine } = makeEngine([row]);
    const done = engine.execAction(row, 1);
    rawText('You are already protected.\r\n');
    await advance(30_000);
    await done;
    expect(sent()).toEqual([CAST]);
  });

  it('a refusal is honoured with retry switched off', async () => {
    fightingWithSanctuary([{ ...SANC, retry: false } as AutoLevelAction]);
    tick();
    await advance(0);
    rawText('You are already protected.\r\n');
    await advance(10_000);
    tick();
    await advance(10_000);
    expect(sent()).toEqual([CAST]);
  });

  it('with retry off, silence means one send per tick and no giving up', async () => {
    fightingWithSanctuary([{ ...SANC, retry: false } as AutoLevelAction]);
    tick();
    await advance(30_000);
    expect(sent()).toEqual([CAST]);
    tick();
    await advance(30_000);
    expect(sent()).toEqual([CAST, CAST]);
    expect(lines('gave up')).toEqual([]);
  });

  it('no mana mid-fight is not tried again within the tick (E5)', async () => {
    const { engine } = fightingWithSanctuary();
    tick();
    await advance(0);
    rawText("You can't concentrate enough.\r\n");
    await advance(10_000);
    await engine.execAction(SANC, 1);
    await engine.castDueBeforeStep();
    expect(sent()).toEqual([CAST]);

    tick();
    await advance(0);
    expect(sent()).toEqual([CAST, CAST]);
  });

  it('an item that gets no answer is used once, with a line, until the affect drops', async () => {
    fightingWithSanctuary([SANC], [ITEM]);
    tick();
    await advance(10_000);
    tick();
    await advance(10_000);
    expect(sent()).toEqual(['quaff sanctuary']);
    expect(lines('no answer to "quaff sanctuary"; not using it again until sanctuary drops')).toHaveLength(1);
  });

  it('a full list that no longer shows the affect lifts the hold on it', async () => {
    fightingWithSanctuary();
    tick();
    await advance(0);
    rawText('You are already protected.\r\n');
    await advance(100);
    tick();
    emit('game:affects-trueup', []); // dropped without a removal message
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST, CAST]);
  });

  it('a full list that still shows the affect keeps the hold', async () => {
    fightingWithSanctuary();
    tick();
    await advance(0);
    rawText('You are already protected.\r\n');
    await advance(100);
    emit('game:affects-trueup', [{ n: 'sanctuary', d: 1 }]);
    tick();
    await advance(10_000);
    expect(sent()).toEqual([CAST]);
  });

  it('affect messages without a name change nothing', async () => {
    const { engine } = fightingWithSanctuary();
    emit('game:affect-added', {});
    emit('game:affect-removed', {});
    await advance(0);
    expect(engine.affects.size).toBe(1);
    expect(sent()).toEqual([]);
  });

  it('a config without a list of in-combat actions casts the row command in a fight', async () => {
    const { cfg } = fightingWithSanctuary();
    cfg.criticalBuffs = undefined as unknown as AutoLevelCriticalBuff[];
    tick();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('many buffs due at once go one at a time', async () => {
    const names = ['sanctuary', 'armor', 'shield'];
    const rows: AutoLevelAction[] = names.map((n) => ({ kind: 'if_affect_missing', affectName: n, cmd: `cast '${n}'`, atTicks: 1 }));
    makeEngine(rows);
    for (const n of names) added(2, n);
    fight(true);
    tick();
    await advance(2500);
    expect(sent()).toEqual(["cast 'sanctuary'"]); // the others wait for this one's answer
    recast(24, 'sanctuary');
    await advance(2000);
    expect(sent()).toEqual(["cast 'sanctuary'", "cast 'armor'"]);
    recast(24, 'armor');
    await advance(2000);
    expect(sent()).toEqual(["cast 'sanctuary'", "cast 'armor'", "cast 'shield'"]);
  });
});

describe('never while paused, resting, stopped or disconnected', () => {
  it('paused: nothing, and Resume checks (E8)', async () => {
    const { engine } = fightingWithSanctuary();
    engine.pause();
    tick();
    removed();
    await advance(10_000);
    await engine.castDueBeforeStep();
    expect(sent()).toEqual([]);

    engine.resume();
    await advance(0);
    expect(sent()).toEqual([CAST]);
  });

  it('resting: nothing while asleep, cast after waking (E7)', async () => {
    const { engine, cfg } = makeEngine();
    cfg.rest = {
      startOfRound: [{ kind: 'send', cmd: 'wake' }],
      endOfRound: [{ kind: 'send', cmd: 'sleep' }],
      duringRound: [{ hp: 50, recoverTo: { hp: 90 } }],
    };
    added(0);
    emit('game:char-data', { is_fighting: false, hp: 20, max_hp: 100 });
    const rest = engine.checkDuringRoundRest(1);
    await advance(100);
    engine.lapWaiting = true; // so that only the rest can be what holds the checks back
    tick();
    removed();
    await advance(2000);
    await engine.castDueBeforeStep();
    expect(sent()).toEqual(['sleep']);

    emit('game:char-data', { is_fighting: false, hp: 100, max_hp: 100 });
    await advance(2000);
    await rest;
    const step = engine.castDueBeforeStep();
    await advance(0);
    expect(sent()).toEqual(['sleep', 'wake', CAST]);
    added(24);
    await step;
  });

  it('Stop while resting ends the rest without waking, and the next run is not held back by it', async () => {
    const { engine, cfg } = makeEngine();
    cfg.rest = {
      startOfRound: [{ kind: 'send', cmd: 'wake' }],
      endOfRound: [{ kind: 'send', cmd: 'sleep' }],
      duringRound: [{ hp: 50, recoverTo: { hp: 90 } }],
    };
    emit('game:char-data', { is_fighting: false, hp: 20, max_hp: 100 });
    const rest = engine.checkDuringRoundRest(1);
    await advance(100);
    engine.stop();
    await advance(2000);
    await rest;
    expect(sent()).toEqual(['sleep']);
    expect(engine.resting).toBe(false);
  });

  it.each([
    ['Stop', (engine: any) => engine.stop()],
    ['the emergency stop', (engine: any) => engine.emergencyStop()],
  ])('after %s, no tick or affect message sends anything (C4, C5)', async (_name, halt) => {
    const { engine } = fightingWithSanctuary();
    halt(engine);
    tick();
    removed();
    added(0);
    tick();
    await advance(30_000);
    await engine.castDueBeforeStep();
    expect(sent()).toEqual([]);
  });

  it('Stop during the wait for a retry sends no more', async () => {
    const { engine } = fightingWithSanctuary();
    tick();
    await advance(0);
    rawText('You lost your concentration.\r\n');
    await advance(500);
    engine.stop();
    await advance(30_000);
    expect(sent()).toEqual([CAST]);
  });

  it('a dropped connection forgets durations and holds (C14, CONNLIFE-02)', async () => {
    const { engine } = fightingWithSanctuary();
    tick();
    await advance(0);
    rawText('You are already protected.\r\n');
    await advance(100);
    expect(engine.dueSuppressed.size).toBe(1);

    engine.running = false; // forgotten whether or not a run is going
    emit('game:remote-server:close', {});
    expect([engine.affects.size, engine.dueSuppressed.size, engine.dueTried.size]).toEqual([0, 0, 0]);
  });
});

describe('inside a run', () => {
  jest.setTimeout(30_000);

  function startRun(over: Partial<AutoLevelConfig> = {}) {
    const base = config([{ ...SANC, atTicks: 0 } as AutoLevelAction]);
    const cfg: AutoLevelConfig = {
      ...base,
      loopRounds: true,
      roundLoopTimeMs: 180_000,
      moveSettleMs: 0,
      postFightSettleMs: 0,
      init: { ...base.init, trainingPath: 'n;n', targets: [] },
      ...over,
    };
    const engine = new AutoLevelingEngine({ getConfig: () => cfg, setRunState: () => {} }) as any;
    engine.bind();
    added(3);
    return { engine, done: engine.start() as Promise<void> };
  }

  const stop = async (run: { engine: any; done: Promise<void> }) => {
    run.engine.stop();
    await advance(1000);
    await run.done;
  };

  it('refreshes a buff that ran down before the next step, and walks on only once it took (C1, RUNLOOP-01)', async () => {
    const run = startRun();
    await advance(10);
    expect(sent()).toEqual(['n']);
    tick();
    tick();
    tick(); // 0 left, while the first move is still unanswered
    moved();
    await advance(100);
    expect(sent()).toEqual(['n', CAST]);
    expect(run.engine.recentSends.length).toBeGreaterThan(0); // the cast's lag is allowed for by the next movement wait

    recast();
    await advance(100);
    expect(sent()).toEqual(['n', CAST, 'n']);
    await stop(run);
  });

  it('Stop while the cast before a step is unanswered: the step is not taken', async () => {
    const run = startRun();
    await advance(10);
    tick();
    tick();
    tick();
    moved();
    await advance(100);
    run.engine.stop();
    await advance(5000);
    await run.done;
    expect(sent()).toEqual(['n', CAST]);
  });

  async function intoTheLapWait(run: { engine: any }) {
    await advance(10);
    moved();
    await advance(100);
    moved();
    await advance(100);
    expect(run.engine.lapWaiting).toBe(true);
    sends.seen.length = 0;
    tick();
    tick();
    tick();
    await advance(0);
  }

  it('casts between laps on a tick', async () => {
    const run = startRun();
    await intoTheLapWait(run);
    expect(sent()).toEqual([CAST]);
    await stop(run);
    expect(run.engine.lapWaiting).toBe(false);
  });

  it('a config with no rest section is an awake wait', async () => {
    const run = startRun({ rest: undefined as unknown as AutoLevelConfig['rest'] });
    await intoTheLapWait(run);
    expect(sent()).toEqual([CAST]);
    await stop(run);
  });

  it('casts nothing between laps when the wait is spent resting (E7)', async () => {
    const base = createDefaultAutoLevelConfig();
    const run = startRun({ rest: { ...base.rest, endOfRound: [{ kind: 'send', cmd: 'sleep' }], startOfRound: [], duringRound: [] } });
    await intoTheLapWait(run);
    expect(sent()).toEqual([]);
    await stop(run);
  });
});
