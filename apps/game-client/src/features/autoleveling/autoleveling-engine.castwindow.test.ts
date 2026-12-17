// apps/game-client/src/features/autoleveling/autoleveling-engine.castwindow.test.ts
//
// How long a cast waits for the game's answer before it counts as missed and is sent again (live log 2026-12-04: 79 of 170 casts were answered after
// the old flat 3 s, up to 9.5 s, and 17 were sent twice about 6 s apart), and the buff row's own "delay" that tunes it. The engine talks to the real
// window event bus (jsdom); timers are fake.

import { AutoLevelingEngine } from './autoleveling-engine';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelAction, AutoLevelConfig } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));
const rawText = (text: string) => emit('shatteredarchive:raw-data', { text, rawText: text, fromUserScript: false });
const advance = (ms: number) => jest.advanceTimersByTimeAsync(ms);

function captureSends() {
  const cmds: string[] = [];
  const listener = (ev: Event) => {
    const d = (ev as CustomEvent).detail as { cmd?: unknown };
    if (d && typeof d.cmd === 'string') cmds.push(d.cmd);
  };
  window.addEventListener('shatteredarchive:send-command', listener);
  return { cmds, off: () => window.removeEventListener('shatteredarchive:send-command', listener) };
}

const SANCT: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'sanctuary', cmd: "cast 'sanctuary'" };

/** An engine whose start step holds `rows`, and whose server-measured lag is looked up in `server` by the command's lowercase text. */
function makeEngine(rows: AutoLevelAction[] = [], server: Record<string, number> = {}) {
  const base = createDefaultAutoLevelConfig();
  const cfg: AutoLevelConfig = { ...base, mode: 'auto_level', lookSettleMs: 0, steps: { ...base.steps, start: { ...base.steps.start, pre: rows } } };
  const engine = new AutoLevelingEngine({
    getConfig: () => cfg,
    setRunState: () => {},
    getServerLagMs: (cmd: string) => server[cmd.trim().toLowerCase()] ?? null,
  }) as any;
  engine.bind();
  engine.cfg = cfg;
  engine.running = true;
  return engine;
}

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the wait for a cast\'s answer allows for lag (no second cast while the first is still on its way)', () => {
  it('with no lag known and nothing queued the window is the base 3 s: silence, then a second cast after the 3 s gap', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine();
    const mystery: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'mystery', cmd: "cast 'mystery'" }; // in no catalog, no server data
    const done = engine.execAction(mystery, 1);
    await advance(5900);
    expect(cmds).toEqual(["cast 'mystery'"]); // 3 s window + 3 s gap: nothing yet
    await advance(200);
    expect(cmds).toEqual(["cast 'mystery'", "cast 'mystery'"]);
    emit('game:affect-added', { n: 'mystery' });
    await done;
    off();
  });

  it('a cast sent behind 4 s of queued lag is not resent when its answer comes 5 s later', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine();
    engine.recentSends.push({ at: Date.now(), lagMs: 4000 }); // e.g. a frenzy the engine sent a moment ago
    const done = engine.execAction(SANCT, 1);
    await advance(5000);
    emit('game:affect-added', { n: 'sanctuary' }); // landed 5 s after it was sent: past the old 3 s window, inside 3 s + 4 s
    await done;
    await advance(20_000);
    off();
    expect(cmds).toEqual(["cast 'sanctuary'"]);
  });

  it('the cast\'s OWN lag does not widen its window (it only delays what comes after): the retry still comes at window + gap', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine([], { "cast 'sanctuary'": 3100 }); // lag 3.1 s: the retry gap is 3.1 s, the window stays 3 s
    const done = engine.execAction(SANCT, 1);
    await advance(6000);
    expect(cmds).toEqual(["cast 'sanctuary'"]);
    await advance(200); // 3 s + 3.1 s = 6.1 s
    expect(cmds).toEqual(["cast 'sanctuary'", "cast 'sanctuary'"]);
    emit('game:affect-added', { n: 'sanctuary' });
    await done;
    off();
  });

  it('the queued lag is that of the commands sent before it: a 6.1 s frenzy sent just before holds the next cast\'s window open', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine();
    const frenzy = engine.execAction({ kind: 'if_affect_missing', affectName: 'frenzy', cmd: "cast 'frenzy'" }, 1); // the catalog says 6.1 s
    await advance(100);
    emit('game:affect-added', { n: 'frenzy' });
    await frenzy;
    const sanct = engine.execAction(SANCT, 1);
    await advance(8000); // window 3 s + about 6 s of frenzy lag still queued: the second cast is not sent yet
    expect(cmds).toEqual(["cast 'frenzy'", "cast 'sanctuary'"]);
    emit('game:affect-added', { n: 'sanctuary' });
    await sanct;
    await advance(20_000);
    off();
    expect(cmds).toEqual(["cast 'frenzy'", "cast 'sanctuary'"]);
  });

  it('a buff row\'s delay sets the retry gap: a cast with no answer is resent only after the row\'s delay', async () => {
    const { cmds, off } = captureSends();
    const row: AutoLevelAction = { ...SANCT, lagSec: 6 };
    const engine = makeEngine([row]);
    const done = engine.execAction(row, 1);
    await advance(8900); // 3 s window + 6 s gap = 9 s
    expect(cmds).toEqual(["cast 'sanctuary'"]);
    await advance(200);
    expect(cmds).toEqual(["cast 'sanctuary'", "cast 'sanctuary'"]);
    emit('game:affect-added', { n: 'sanctuary' });
    await done;
    off();
  });

  it('a failure line is still retried at once after the gap, whatever the window', async () => {
    const { cmds, off } = captureSends();
    const row: AutoLevelAction = { ...SANCT, lagSec: 8 };
    const engine = makeEngine([row]);
    const done = engine.execAction(row, 1);
    rawText('You lost your concentration.\r\n');
    await advance(7500);
    expect(cmds).toHaveLength(1); // the retry gap is the row's 8 s, not 3 s
    await advance(600);
    expect(cmds).toHaveLength(2);
    emit('game:affect-added', { n: 'sanctuary' });
    await done;
    off();
  });
});

describe('what ends a cast without a second try, whatever the window', () => {
  const captureNotes = () => {
    const writes: string[] = [];
    const listener = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { rawText?: unknown };
      if (d && typeof d.rawText === 'string') writes.push(d.rawText);
    };
    window.addEventListener('shatteredarchive:write-terminal', listener);
    return { writes, off: () => window.removeEventListener('shatteredarchive:write-terminal', listener) };
  };
  const MYSTERY: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'mystery', cmd: "cast 'mystery'" };

  it('"You can\'t concentrate enough." (no mana) is sent once and noted once', async () => {
    const { cmds, off } = captureSends();
    const notes = captureNotes();
    const engine = makeEngine();
    const done = engine.execAction(MYSTERY, 1);
    rawText("You can't concentrate enough.\r\n");
    await done;
    await advance(20_000);
    off();
    notes.off();
    expect(cmds).toEqual(["cast 'mystery'"]);
    expect(notes.writes.filter((w) => w.includes('not enough mana for mystery'))).toHaveLength(1);
  });

  it('an attack spell cast out of a fight ("You aren\'t fighting anyone.") is not retried', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine();
    const done = engine.execAction(MYSTERY, 1);
    rawText("You aren't fighting anyone.\r\n");
    await done;
    await advance(20_000);
    off();
    expect(cmds).toEqual(["cast 'mystery'"]);
  });

  it('a potion that is gone is sent once and not used again this run', async () => {
    const { cmds, off } = captureSends();
    const notes = captureNotes();
    const engine = makeEngine();
    const potion: AutoLevelAction = { kind: 'if_affect_missing', affectName: 'haste', cmd: 'quaff haste' };
    const done = engine.execAction(potion, 1);
    rawText('You do not have that potion.\r\n');
    await done;
    await engine.execAction(potion, 1); // asked again: refused without sending
    await advance(20_000);
    off();
    notes.off();
    expect(cmds).toEqual(['quaff haste']);
    expect(notes.writes.filter((w) => w.includes('no item left'))).toHaveLength(1);
  });

  it('an item that gets no answer is not retried on silence (potions do not fizzle)', async () => {
    const { cmds, off } = captureSends();
    const engine = makeEngine();
    const done = engine.execAction({ kind: 'if_affect_missing', affectName: 'haste', cmd: 'quaff haste' }, 1);
    await advance(30_000);
    await done;
    off();
    expect(cmds).toEqual(['quaff haste']);
  });

  it('silence on a spell three times over gives up with one notice and no fourth try', async () => {
    const { cmds, off } = captureSends();
    const notes = captureNotes();
    const engine = makeEngine();
    const done = engine.execAction(MYSTERY, 1);
    await advance(40_000);
    await done;
    off();
    notes.off();
    expect(cmds).toEqual(["cast 'mystery'", "cast 'mystery'", "cast 'mystery'"]);
    expect(notes.writes.filter((w) => w.includes('gave up on mystery after 3 tries'))).toHaveLength(1);
  });

  it('with no start-step rows at all the lag still comes from the catalog', () => {
    const engine = makeEngine();
    engine.deps.getConfig().steps.start.pre = undefined;
    expect(engine.commandLagMs("cast 'sanctuary'")).toBe(3100);
  });
});

describe('commandLagMs: the buff row\'s delay wins over what was measured or learned', () => {
  const lag = (engine: any, cmd: string) => engine.commandLagMs(cmd) as number;

  it('uses the row\'s delay even when it is lower than the measured one, and 0 is a real delay', () => {
    const row = (lagSec: number): AutoLevelAction => ({ ...SANCT, lagSec });
    expect(lag(makeEngine([row(1.5)], { "cast 'sanctuary'": 5000 }), "cast 'sanctuary'")).toBe(1500);
    expect(lag(makeEngine([row(0)], { "cast 'sanctuary'": 5000 }), "cast 'sanctuary'")).toBe(0);
  });

  it('without a delay it is the largest of the catalog\'s starting delay, the learned cooldown and the measured lag, 0 when none is known', () => {
    const engine = makeEngine([SANCT], { "cast 'sanctuary'": 5000 });
    expect(lag(engine, "cast 'sanctuary'")).toBe(5000); // measured 5 s beats the catalog's 3.1 s
    engine.learnedCooldownSec.set("cast 'sanctuary'", 7);
    expect(lag(engine, "cast 'sanctuary'")).toBe(7000);
    expect(lag(makeEngine(), "cast 'sanctuary'")).toBe(3100); // nothing else known: the catalog's starting delay
    expect(lag(makeEngine(), "cast 'frenzy'")).toBe(6100);
    expect(lag(makeEngine(), "cast 'something unknown'")).toBe(0);
  });

  it('the catalog\'s starting delay is replaced, not just raised, by the row\'s own delay', () => {
    expect(lag(makeEngine([{ ...SANCT, lagSec: 1 }]), "cast 'sanctuary'")).toBe(1000);
  });

  it('matches the command ignoring case and spacing, and only for that command', () => {
    const engine = makeEngine([{ ...SANCT, cmd: "Cast  'Sanctuary'", lagSec: 2 }]);
    expect(lag(engine, "cast 'sanctuary'")).toBe(2000);
    expect(lag(engine, "cast 'something unknown'")).toBe(0);
    expect(lag(engine, "cast 'frenzy'")).toBe(6100); // another buff row is not touched: only the catalog's starting delay
    expect(lag(makeEngine([{ ...SANCT, lagSec: 2 }]), "cast 'frenzy'")).toBe(6100);
  });

  it('a send row and a tick row carry the delay too', () => {
    const send: AutoLevelAction = { kind: 'send', cmd: 'unholy rapture', lagSec: 1.2 };
    const ticks: AutoLevelAction = { kind: 'send_every_ticks', cmd: 'cast haste', everyTicks: 20, lagSec: 2.4 };
    const engine = makeEngine([send, ticks]);
    expect(lag(engine, 'unholy rapture')).toBe(1200);
    expect(lag(engine, 'cast haste')).toBe(2400);
  });
});
