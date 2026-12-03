// apps/game-client/src/features/autoleveling/autoleveling-engine.killtime.test.ts

/**
 * Kill-time tracking: the engine measures the gap between consecutive kills (tnl drops),
 * keeps a rolling average, and projects time-to-level as kills-left × average gap.
 * Paused time never counts, a level-up restarts the gap clock without producing a sample.
 */

import { AutoLevelingEngine } from './autoleveling-engine';
import { formatDurationMs } from './autoleveling-duration';
import { createDefaultAutoLevelConfig } from './autoleveling-defaults';
import type { AutoLevelXpProgress } from './autoleveling-types';

const emit = (name: string, detail: unknown) => window.dispatchEvent(new CustomEvent(name, { detail }));

function setup() {
  const progress: AutoLevelXpProgress[] = [];
  const writes: string[] = [];
  const onWrite = (ev: Event) => writes.push(String((ev as CustomEvent).detail?.rawText ?? ''));
  window.addEventListener('shatteredarchive:write-terminal', onWrite);
  const cfg = { ...createDefaultAutoLevelConfig(), mode: 'auto_level' as const };
  const engine = new AutoLevelingEngine({
    getConfig: () => cfg,
    setRunState: () => {},
    setXpProgress: (p) => progress.push(p),
  }) as any;
  engine.bind();
  engine.running = true;
  return { engine, progress, writes, off: () => window.removeEventListener('shatteredarchive:write-terminal', onWrite) };
}

let t = 0;
let nowSpy: jest.SpyInstance;
beforeEach(() => {
  t = 1_000_000;
  nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => t);
});
afterEach(() => nowSpy.mockRestore());

describe('formatDurationMs', () => {
  it('picks seconds, minutes or hours by size', () => {
    expect(formatDurationMs(45_000)).toBe('45s');
    expect(formatDurationMs(89_000)).toBe('89s');
    expect(formatDurationMs(150_000)).toBe('2.5 min');
    expect(formatDurationMs(30 * 60_000)).toBe('30 min');
    expect(formatDurationMs(89 * 60_000)).toBe('89 min');
    expect(formatDurationMs(3 * 3600_000)).toBe('3.0 h');
    expect(formatDurationMs(26 * 3600_000)).toBe('26 h');
  });
  it('shows at least 1s and a dash for unusable input', () => {
    expect(formatDurationMs(200)).toBe('1s');
    expect(formatDurationMs(NaN)).toBe('—');
    expect(formatDurationMs(-5)).toBe('—');
  });
});

describe('kill-time tracking', () => {
  it('has no time estimate after the first kill (nothing to measure from)', () => {
    const { progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 });
    off();
    expect(progress).toHaveLength(1);
    expect(progress[0].avgKillMs).toBeNull();
    expect(progress[0].etaMs).toBeNull();
  });

  it('averages the gaps between kills and projects time to level', () => {
    const { progress, writes, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1 at t0
    t += 10_000;
    emit('game:char-data', { tnl: 8000 }); // gap 10s
    t += 20_000;
    emit('game:char-data', { tnl: 7000 }); // gap 20s → avg 15s, 7 kills left @1000xp
    off();
    const last = progress[progress.length - 1];
    expect(last.avgKillMs).toBe(15_000);
    expect(last.killsLeft).toBe(7);
    expect(last.etaMs).toBe(105_000);
    expect(writes[writes.length - 1]).toContain('15s/kill');
    expect(writes[writes.length - 1]).toContain('~1.8 min to level');
  });

  it('keeps only the last 10 gaps', () => {
    const { progress, off } = setup();
    emit('game:char-data', { tnl: 100000 });
    let tnl = 99000;
    emit('game:char-data', { tnl }); // kill 1, baseline
    for (let i = 0; i < 10; i++) {
      t += 60_000; // ten slow gaps
      tnl -= 1000;
      emit('game:char-data', { tnl });
    }
    for (let i = 0; i < 10; i++) {
      t += 10_000; // ten fast gaps push the slow ones out
      tnl -= 1000;
      emit('game:char-data', { tnl });
    }
    off();
    expect(progress[progress.length - 1].avgKillMs).toBe(10_000);
  });

  it('excludes paused time from the gap', () => {
    const { engine, progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1
    t += 5_000;
    engine.pause('user');
    t += 600_000; // ten minutes paused
    engine.resume();
    t += 5_000;
    emit('game:char-data', { tnl: 8000 }); // 5s + 5s of real play
    off();
    expect(progress[progress.length - 1].avgKillMs).toBe(10_000);
  });

  it('a level-up restarts the gap clock without adding a sample', () => {
    const { progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1
    t += 10_000;
    emit('game:char-data', { tnl: 8000 }); // gap 10s
    t += 30_000;
    emit('game:char-data', { tnl: 50000 }); // level-up (tnl jumps up): kill happened, no sample
    t += 10_000;
    emit('game:char-data', { tnl: 49000 }); // gap measured from the level-up kill: 10s
    off();
    const last = progress[progress.length - 1];
    expect(progress).toHaveLength(3); // the level-up itself emitted nothing
    expect(last.avgKillMs).toBe(10_000);
  });

  it('ignores a tnl that is not a usable number (no sample, no baseline change)', () => {
    const { progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1
    t += 10_000;
    emit('game:char-data', { tnl: 'soon' });
    emit('game:char-data', { tnl: -5 });
    emit('game:char-data', {});
    expect(progress).toHaveLength(1);
    t += 10_000;
    emit('game:char-data', { tnl: 8000 }); // the junk readings did not move the clock: gap is 20s
    off();
    expect(progress[1].avgKillMs).toBe(20_000);
  });

  it('a second pause while paused does not move where the pause began', () => {
    const { engine, progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1
    t += 5_000;
    engine.pause('user');
    t += 100_000;
    engine.pause('flee'); // already paused: ignored
    t += 100_000;
    engine.resume(); // 200s paused in total
    t += 5_000;
    emit('game:char-data', { tnl: 8000 });
    off();
    expect(progress[1].avgKillMs).toBe(10_000);
  });

  it('a timeout pause is excluded from the gap too, and pausing twice or while stopping does nothing', () => {
    const { engine, progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    emit('game:char-data', { tnl: 9000 }); // kill 1
    t += 5_000;
    engine.pauseForTimeout('the fight never ended');
    expect(engine.paused).toBe(true);
    t += 50_000;
    engine.pauseForTimeout('again'); // already paused: ignored, pause start unchanged
    t += 50_000;
    engine.resume();
    t += 5_000;
    emit('game:char-data', { tnl: 8000 });
    off();
    expect(progress[1].avgKillMs).toBe(10_000);

    engine.stopping = true;
    engine.paused = false;
    engine.pauseForTimeout('stopping');
    engine.pause('user');
    expect(engine.paused).toBe(false); // neither pause takes effect while stopping
  });

  it('resume does nothing while stopping or when not paused', () => {
    const { engine, off } = setup();
    engine.paused = true;
    engine.pausedAt = t;
    engine.stopping = true;
    engine.resume();
    expect(engine.paused).toBe(true); // stopping: stays as it was

    engine.stopping = false;
    engine.paused = false;
    engine.pausedAt = null;
    engine.lastKillAt = 5;
    engine.resume();
    expect(engine.lastKillAt).toBe(5); // not paused: nothing shifted
    off();
  });

  it('pausing before the first kill leaves no baseline to shift, and the first gap still starts at the first kill', () => {
    const { engine, progress, off } = setup();
    emit('game:char-data', { tnl: 10000 });
    engine.pause('user');
    t += 60_000;
    engine.resume();
    expect(engine.lastKillAt).toBeNull();
    emit('game:char-data', { tnl: 9000 }); // kill 1: baseline only
    t += 8_000;
    emit('game:char-data', { tnl: 8000 });
    off();
    expect(progress[0].avgKillMs).toBeNull();
    expect(progress[1].avgKillMs).toBe(8_000);
  });
});
