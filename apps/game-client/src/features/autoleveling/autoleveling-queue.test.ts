import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { MAX_LAG_ALLOWANCE_MS } from './autoleveling-lag';
import {
  BARRIER_CEILING_MS,
  BARRIER_COMMAND,
  COMMAND_SENT_EVENT,
  DEFAULT_CAST_LAG_MS,
  STRAY_WORTH_MS,
  __resetSharedCommandLogForTests,
  createCommandLog,
  createDrainBarrier,
  lagOfCommand,
  sharedCommandLog,
  type DrainResult,
} from './autoleveling-queue';
import { WORTH_LINES, createGameQueueSim } from './autoleveling-queue.testkit';

afterEach(() => {
  jest.useRealTimers();
  __resetSharedCommandLogForTests();
});

describe('lagOfCommand (E18, E13)', () => {
  it.each([
    ["c 'sanctuary'", 3_100],
    ["cast 'frenzy'", 6_100],
    ["cast 'shield'", 4_600],
    ['c fly', DEFAULT_CAST_LAG_MS],
    ['cast bless elf', 3_100],
    ["c 'sanctuary'\r\n", 3_100],
    ['  c fly  ', DEFAULT_CAST_LAG_MS],
    ['', 0],
    ['   ', 0],
    ['\r\n', 0],
    ['c', 0],
    ['n', 0],
    ['stand', 0],
    ['kick orc', 0],
    ['worth', 0],
    ['recall', 0],
  ])('%j is %i ms', (text, ms) => {
    expect(lagOfCommand(text)).toBe(ms);
  });

  it('counts a missing or non-string text as no lag', () => {
    expect(lagOfCommand(undefined as unknown as string)).toBe(0);
    expect(lagOfCommand(null as unknown as string)).toBe(0);
  });
});

describe('the command log (E13)', () => {
  it('adds up what is queued, and counts down as time passes', () => {
    let t = 1_000;
    const log = createCommandLog({ now: () => t });
    expect(log.allowanceMs()).toBe(0);
    log.record('c fly');
    log.record('c fly');
    log.record('c fly');
    expect(log.allowanceMs()).toBe(9_300);
    t += 5_000;
    expect(log.allowanceMs()).toBe(4_300);
    t += 5_000;
    expect(log.allowanceMs()).toBe(0);
  });

  it('is capped, and keeps no command that carries no lag', () => {
    let t = 0;
    const log = createCommandLog({ now: () => t });
    for (let i = 0; i < 17; i++) log.record('c fly');
    expect(log.allowanceMs()).toBe(MAX_LAG_ALLOWANCE_MS);
    log.reset();
    log.record('n');
    log.record('stand');
    log.record('');
    log.record('worth');
    expect(log.allowanceMs()).toBe(0);
    t += 1;
    expect(log.allowanceMs()).toBe(0);
  });

  it('forgets what the game answered, and what is too old to be queued still', () => {
    let t = 0;
    const log = createCommandLog({ now: () => t });
    log.record('c fly');
    log.record('c fly');
    log.markDrained();
    expect(log.allowanceMs()).toBe(0);
    log.record('c fly');
    t += 40_000;
    log.record('c fly'); // the first is older than the horizon and is dropped on this record
    expect(log.allowanceMs()).toBe(3_100);
  });

  it('starts empty after a reset', () => {
    const log = createCommandLog({ now: () => 0 });
    log.record('c fly');
    log.reset();
    expect(log.allowanceMs()).toBe(0);
  });

  it('reads the real clock when none is given', () => {
    jest.useFakeTimers();
    jest.setSystemTime(50_000);
    const log = createCommandLog();
    log.record('c fly');
    expect(log.allowanceMs()).toBe(3_100);
    jest.setSystemTime(51_000);
    expect(log.allowanceMs()).toBe(2_100);
  });
});

describe('the drain barrier behind a burst of casts (E1)', () => {
  function rig(scale: number, casts: number) {
    jest.useFakeTimers();
    const log = createCommandLog();
    let prompts = 0;
    const barrier = createDrainBarrier({ send: (c) => sim.send(c), log });
    const sim = createGameQueueSim({
      scale,
      onLine: (line) => barrier.note(line),
      onPrompt: () => void (prompts += 1),
      onSent: (text) => log.record(text),
    });
    for (let i = 0; i < casts; i++) sim.send("c 'sanctuary'");
    return { sim, barrier, log, prompts: () => prompts };
  }

  it.each([
    [1, 17],
    [2, 17],
    [3, 17],
    [4, 8],
  ])('at %ix lag with %i casts: finished only when the sentinel is answered, whatever else arrives', (scale, casts) => {
    const { sim, barrier } = rig(scale, casts);
    const results: DrainResult[] = [];
    // quiet for a while, as the bot's own clock would see it: nothing sent, no new send
    jest.advanceTimersByTime(2_500);
    barrier.drain((r) => results.push(r));
    expect(sim.sent[sim.sent.length - 1]).toBe(BARRIER_COMMAND);
    // a tick prompt and a channel line arrive while the casts are still queued: neither is an answer
    sim.injectPrompt();
    sim.injectLine('A voice from the heavens booms something.');
    sim.injectPrompt();
    expect(results).toEqual([]);
    expect(sim.waiting()).toBeGreaterThan(0);
    // one cast before the last: still not answered
    jest.advanceTimersByTime(3_100 * scale * (casts - 2));
    expect(results).toEqual([]);
    // the queue reaches the sentinel after the last cast
    jest.advanceTimersByTime(3_100 * scale * 3);
    expect(results).toEqual(['drained']);
    expect(sim.reached[sim.reached.length - 1]).toBe(BARRIER_COMMAND);
    expect(sim.reached.filter((c) => c !== BARRIER_COMMAND)).toHaveLength(casts);
    expect(barrier.pending()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('forgets the queued lag once the sentinel is answered', () => {
    const { sim, barrier, log } = rig(1, 5);
    expect(log.allowanceMs()).toBeGreaterThan(0);
    barrier.drain(() => undefined);
    jest.advanceTimersByTime(3_100 * 6);
    expect(sim.reached).toContain(BARRIER_COMMAND);
    expect(log.allowanceMs()).toBe(0);
  });
});

describe('the drain barrier on its own', () => {
  function bare() {
    jest.useFakeTimers();
    const send = jest.fn();
    const log = createCommandLog();
    const barrier = createDrainBarrier({ send, log });
    return { send, log, barrier };
  }

  it('sends the sentinel once and closes on its answer', () => {
    const { send, barrier } = bare();
    const done = jest.fn();
    barrier.drain(done);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(BARRIER_COMMAND);
    expect(barrier.pending()).toBe(true);
    barrier.note('Your current worth: 0 gold');
    expect(done).toHaveBeenCalledWith('drained');
    expect(barrier.pending()).toBe(false);
  });

  it('is one sentinel in flight: a second drain joins the first', () => {
    const { send, barrier } = bare();
    const first = jest.fn();
    const second = jest.fn();
    barrier.drain(first);
    barrier.drain(second);
    expect(send).toHaveBeenCalledTimes(1);
    barrier.note('Your current worth:');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    barrier.note('Your current worth:');
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('can be asked again once it has closed', () => {
    const { send, barrier } = bare();
    barrier.drain(() => barrier.drain(() => undefined)); // a step that asks for the next drain from inside the first answer
    barrier.note('Your current worth:');
    expect(send).toHaveBeenCalledTimes(2);
    expect(barrier.pending()).toBe(true);
  });

  it('gives up at the ceiling, says so, and does not mark the game drained', () => {
    const { barrier, log } = bare();
    log.record('c fly');
    const done = jest.fn();
    barrier.drain(done);
    jest.advanceTimersByTime(BARRIER_CEILING_MS - 1);
    expect(done).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith('ceiling');
    expect(barrier.pending()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    barrier.note('Your current worth:'); // the late answer closes nothing
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('honours a ceiling it was given', () => {
    jest.useFakeTimers();
    const barrier = createDrainBarrier({ send: jest.fn(), log: createCommandLog(), ceilingMs: 1_000 });
    const done = jest.fn();
    barrier.drain(done);
    jest.advanceTimersByTime(1_000);
    expect(done).toHaveBeenCalledWith('ceiling');
  });

  it('uses the timers it is given', () => {
    const setTimer = jest.fn(() => 7 as unknown as ReturnType<typeof setTimeout>);
    const clearTimer = jest.fn();
    const barrier = createDrainBarrier({ send: jest.fn(), log: createCommandLog(), setTimer, clearTimer });
    barrier.drain(() => undefined);
    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), BARRIER_CEILING_MS);
    barrier.note('Your current worth:');
    expect(clearTimer).toHaveBeenCalledWith(7);
  });

  it('cancel drops the wait: no callback, no timer, and a late answer does nothing (E8)', () => {
    const { send, barrier } = bare();
    const done = jest.fn();
    barrier.drain(done);
    barrier.cancel();
    expect(barrier.pending()).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    barrier.note('Your current worth:');
    jest.advanceTimersByTime(BARRIER_CEILING_MS * 2);
    expect(done).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('cancel with nothing pending is harmless', () => {
    const { barrier } = bare();
    expect(() => barrier.cancel()).not.toThrow();
  });

  it('ignores a worth block nobody asked for, and other lines (E10)', () => {
    const { send, barrier, log } = bare();
    log.record('c fly');
    for (const line of WORTH_LINES) barrier.note(line);
    barrier.note('You feel blessed.');
    expect(send).not.toHaveBeenCalled();
    expect(barrier.pending()).toBe(false);
    expect(log.allowanceMs()).toBe(3_100); // an unsolicited answer does not say the queue is empty
  });

  it('does not close on other lines while open', () => {
    const { barrier } = bare();
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('You feel blessed.');
    barrier.note('  Gold: 100');
    expect(done).not.toHaveBeenCalled();
  });

  it('another sender\'s worth answer closes it early, which the later waits bound (E17)', () => {
    jest.useFakeTimers();
    const log = createCommandLog();
    const sim = createGameQueueSim({ onLine: (l) => barrier.note(l), onPrompt: () => undefined, onSent: (t) => log.record(t) });
    const barrier = createDrainBarrier({ send: (c) => sim.send(c), log });
    for (let i = 0; i < 5; i++) sim.send('c fly');
    const done = jest.fn();
    barrier.drain(done);
    barrier.note(WORTH_LINES[0]); // a plugin's worth, answered before ours
    expect(done).toHaveBeenCalledWith('drained');
    expect(sim.waiting()).toBeGreaterThan(0); // the casts are still queued: documented, not hidden
  });
});

describe('the drain barrier and a worth of the owner\'s own (a stray)', () => {
  function bare() {
    jest.useFakeTimers();
    const send = jest.fn();
    const barrier = createDrainBarrier({ send, log: createCommandLog() });
    return { send, barrier };
  }

  it('takes the first answer for the stray\'s and closes on the sentinel\'s', () => {
    const { barrier } = bare();
    barrier.stray(); // the hand-in's worth, sent before the sentinel
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).not.toHaveBeenCalled();
    expect(barrier.pending()).toBe(true);
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('counts a stray answer off while nothing waits, so a later sentinel is closed by its own answer', () => {
    const { barrier } = bare();
    barrier.stray();
    barrier.note('Your current worth:'); // answered while the bot was stopped
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('keeps a stray across a cancel, and counts the cancelled sentinel\'s own answer off too: neither closes the next barrier', () => {
    const { barrier } = bare();
    barrier.stray();
    barrier.drain(() => undefined);
    barrier.cancel();
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:'); // the stray's
    barrier.note('Your current worth:'); // the cancelled sentinel's
    expect(done).not.toHaveBeenCalled();
    barrier.note('Your current worth:'); // this barrier's own
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('counts a sentinel given up at the ceiling off when its answer finally comes', () => {
    const { barrier } = bare();
    barrier.drain(() => undefined);
    jest.advanceTimersByTime(BARRIER_CEILING_MS);
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:'); // the late answer of the first
    expect(done).not.toHaveBeenCalled();
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('forgets a stray whose answer never came, so it cannot hold a barrier until its ceiling', () => {
    const { barrier } = bare();
    barrier.stray();
    jest.advanceTimersByTime(STRAY_WORTH_MS + 1);
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('keeps a stray that is still inside its time', () => {
    const { barrier } = bare();
    barrier.stray();
    jest.advanceTimersByTime(STRAY_WORTH_MS - 1);
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).not.toHaveBeenCalled();
  });

  it('forgets every stray on a reset (a new connection)', () => {
    const { barrier } = bare();
    barrier.stray();
    barrier.stray();
    barrier.reset();
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('uses the clock it is given for the strays\' age', () => {
    let at = 1_000;
    const barrier = createDrainBarrier({ send: jest.fn(), log: createCommandLog(), now: () => at });
    barrier.stray();
    at += STRAY_WORTH_MS;
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).toHaveBeenCalledWith('drained');
  });

  it('other lines never count a stray off', () => {
    const { barrier } = bare();
    barrier.stray();
    barrier.note('You feel blessed.');
    const done = jest.fn();
    barrier.drain(done);
    barrier.note('Your current worth:');
    expect(done).not.toHaveBeenCalled();
  });
});

describe('the shared command log (E11, E12)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  it('is fed by the connection event, one event one entry', () => {
    const log = sharedCommandLog();
    expect(log.allowanceMs()).toBe(0);
    DispatchEvent(COMMAND_SENT_EVENT, { text: "c 'sanctuary'" });
    expect(log.allowanceMs()).toBe(3_100);
    expect(sharedCommandLog()).toBe(log);
  });

  it('ignores a hidden input and a payload without text', () => {
    const log = sharedCommandLog();
    DispatchEvent(COMMAND_SENT_EVENT, { text: '' });
    DispatchEvent(COMMAND_SENT_EVENT, {});
    DispatchEvent(COMMAND_SENT_EVENT, undefined as unknown as { text: string });
    expect(log.allowanceMs()).toBe(0);
  });

  it('leaves another listener of the same event working, before and after it exists', () => {
    const before = jest.fn();
    const stopBefore = ListenEvent<{ text: string }>(COMMAND_SENT_EVENT, before);
    sharedCommandLog();
    const after = jest.fn();
    const stopAfter = ListenEvent<{ text: string }>(COMMAND_SENT_EVENT, after, { key: 'test::later-listener' });
    DispatchEvent(COMMAND_SENT_EVENT, { text: 'n' });
    DispatchEvent(COMMAND_SENT_EVENT, { text: 'n' });
    expect(before).toHaveBeenCalledTimes(2);
    expect(after).toHaveBeenCalledTimes(2);
    stopBefore();
    stopAfter();
  });

  it('stops listening when reset, and a new log starts empty', () => {
    const old = sharedCommandLog();
    DispatchEvent(COMMAND_SENT_EVENT, { text: 'c fly' });
    __resetSharedCommandLogForTests();
    DispatchEvent(COMMAND_SENT_EVENT, { text: 'c fly' });
    expect(old.allowanceMs()).toBe(3_100); // the old one no longer hears events
    expect(sharedCommandLog().allowanceMs()).toBe(0);
  });
});
