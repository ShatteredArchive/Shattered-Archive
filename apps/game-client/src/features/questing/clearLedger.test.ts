import { CLEAR_WINDOW_MS, FREE_CLEARS, createClearLedger } from './clearLedger';

const MIN = 60_000;

describe('the wait the game makes after each clear in a rolling hour', () => {
  it('is none for the first three clears, then 1, 2, 5 and 5 minutes', () => {
    const ledger = createClearLedger([], 0);
    const waits = [1, 2, 3, 4, 5, 6, 7].map((n) => ledger.record(n * 1000));
    expect(waits).toEqual([0, 0, 0, MIN, 2 * MIN, 5 * MIN, 5 * MIN]);
  });

  it('counts the clears and the free ones left', () => {
    const ledger = createClearLedger([], 0);
    expect(ledger.freeLeft(0)).toBe(FREE_CLEARS);
    ledger.record(1000);
    ledger.record(2000);
    expect([ledger.count(3000), ledger.freeLeft(3000)]).toEqual([2, 1]);
    ledger.record(3000);
    ledger.record(4000);
    expect([ledger.count(5000), ledger.freeLeft(5000)]).toEqual([4, 0]);
  });
});

describe('the rolling hour', () => {
  it('drops a clear exactly an hour after it was made, which gives a free clear back', () => {
    const ledger = createClearLedger([], 0);
    [0, 1000, 2000].forEach((t) => ledger.record(t));
    expect(ledger.freeLeft(CLEAR_WINDOW_MS - 1)).toBe(0);
    expect(ledger.freeLeft(CLEAR_WINDOW_MS)).toBe(1);
    expect(ledger.freeLeft(CLEAR_WINDOW_MS + 2000)).toBe(3);
  });

  it('sets the wait from the clears still in the hour, not from the ones that dropped off', () => {
    const ledger = createClearLedger([], 0);
    [0, 1000, 2000, 3000].forEach((t) => ledger.record(t));
    // an hour later all four are gone: the next clear is the first again
    expect(ledger.record(CLEAR_WINDOW_MS + 5000)).toBe(0);
    expect(ledger.count(CLEAR_WINDOW_MS + 5000)).toBe(1);
  });
});

describe('a turn-in', () => {
  it('removes the most recent clear, which lowers the next wait', () => {
    const ledger = createClearLedger([], 0);
    [1000, 2000, 3000, 4000].forEach((t) => ledger.record(t)); // the fourth made the wait 1 minute
    ledger.refund(5000);
    expect(ledger.count(5000)).toBe(3);
    expect(ledger.record(6000)).toBe(MIN);
  });

  it('with no clear in the hour changes nothing', () => {
    const ledger = createClearLedger([], 0);
    ledger.refund(1000);
    expect(ledger.count(1000)).toBe(0);
    expect(ledger.record(2000)).toBe(0);
  });
});

describe('the game saying the next clear is free', () => {
  it('drops the surplus oldest clears so the next clear carries no wait', () => {
    const ledger = createClearLedger([1000, 2000, 3000, 4000], 5000);
    ledger.assumeFree(5000);
    expect(ledger.times(5000)).toEqual([3000, 4000]);
    expect(ledger.record(6000)).toBe(0);
  });

  it('leaves a ledger that already has room alone', () => {
    const ledger = createClearLedger([1000], 5000);
    ledger.assumeFree(5000);
    expect(ledger.times(5000)).toEqual([1000]);
    const empty = createClearLedger([], 5000);
    empty.assumeFree(5000);
    expect(empty.count(5000)).toBe(0);
  });
});

describe('what the host stored', () => {
  it('is restored, oldest first, without what is not a time in the last hour', () => {
    const now = 10 * CLEAR_WINDOW_MS;
    const ledger = createClearLedger(
      [now - 2000, 'x', null, NaN, now - CLEAR_WINDOW_MS - 1, now + 5000, now - 5000],
      now,
    );
    expect(ledger.times(now)).toEqual([now - 5000, now - 2000]);
  });

  it('gives back a copy: changing it does not change the ledger', () => {
    const ledger = createClearLedger([1000], 2000);
    ledger.times(2000).push(5);
    expect(ledger.times(2000)).toEqual([1000]);
  });
});

describe('a ledger made with no arguments', () => {
  it('starts empty and counts a clear made now', () => {
    const ledger = createClearLedger();
    expect(ledger.count(Date.now())).toBe(0);
    ledger.record(Date.now());
    expect(ledger.count(Date.now())).toBe(1);
  });
});
