import {
  ageOf,
  asOf,
  getQuestStatus,
  IDLE_STATUS,
  resetQuestStatus,
  setQuestStatus,
  subscribeQuestStatus,
} from './questStatus';

beforeEach(() => resetQuestStatus());

describe('the status store', () => {
  it('starts idle with nothing known: no gold, no quest points, no next quest time', () => {
    expect(getQuestStatus()).toEqual(IDLE_STATUS);
    expect(getQuestStatus().nextQuestAt).toBeNull();
    expect(getQuestStatus().goldAt).toBe(0);
  });

  it('merges a change, tells the listeners once, and keeps the same object for an identical one', () => {
    const listener = jest.fn();
    const off = subscribeQuestStatus(listener);
    setQuestStatus({ running: true, state: 'requesting' });
    expect(listener).toHaveBeenCalledTimes(1);
    const first = getQuestStatus();
    expect(first).toMatchObject({ running: true, state: 'requesting', item: null });
    setQuestStatus({ running: true, state: 'requesting' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getQuestStatus()).toBe(first);
    off();
    setQuestStatus({ state: 'capturing' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('reset goes back to idle and tells the listeners', () => {
    setQuestStatus({ running: true, gold: 9, goldAt: 5 });
    const listener = jest.fn();
    subscribeQuestStatus(listener);
    resetQuestStatus();
    expect(getQuestStatus()).toEqual(IDLE_STATUS);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('a listener that throws does not stop the others', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const good = jest.fn();
    subscribeQuestStatus(() => {
      throw new Error('boom');
    });
    subscribeQuestStatus(good);
    setQuestStatus({ running: true });
    expect(good).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('the age of a reading (GAMETEXT-01)', () => {
  it('is null for a reading never taken, and the elapsed time otherwise, never negative', () => {
    expect(ageOf(0, 1000)).toBeNull();
    expect(ageOf(400, 1000)).toBe(600);
    expect(ageOf(2000, 1000)).toBe(0);
  });

  it.each([
    [0, 'not read yet'],
    [99_000, 'just now'],
    [60_000, 'as of 40 s ago'],
    [-100_000 + 100_000, 'not read yet'],
  ])('asOf(%p) says %s', (at, text) => {
    expect(asOf(at, 100_000)).toBe(text);
  });

  it('reads the clock when no time is given', () => {
    jest.useFakeTimers().setSystemTime(100_000);
    try {
      expect(ageOf(40_000)).toBe(60_000);
      expect(asOf(40_000)).toBe('as of 60 s ago');
    } finally {
      jest.useRealTimers();
    }
  });

  it('counts minutes and hours for an old reading', () => {
    expect(asOf(1, 1 + 10 * 60_000)).toBe('as of 10 min ago');
    expect(asOf(1, 1 + 3 * 3_600_000)).toBe('as of 3 h ago');
  });
});
