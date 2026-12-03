import {
  engageEmergencyStop,
  holdEmergencyStopForTests,
  isEmergencyStopHeld,
  mayStartAutomation,
  onEmergencyStop,
  releaseEmergencyStop,
  resetEmergencyStopForTests,
  runAsScript,
  subscribeEmergencyStop,
} from './emergencyStop';

let warn: jest.SpyInstance;

beforeEach(() => {
  resetEmergencyStopForTests();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  warn.mockRestore();
});

describe('stoppers', () => {
  it('runs them in registration order and returns only the names of what was stopped', () => {
    const order: string[] = [];
    onEmergencyStop('a', () => {
      order.push('a');
      return 'Autopilot';
    });
    onEmergencyStop('b', () => {
      order.push('b');
    });
    onEmergencyStop('c', () => {
      order.push('c');
      return 'questbot';
    });

    expect(engageEmergencyStop()).toEqual(['Autopilot', 'questbot']);
    expect(order).toEqual(['a', 'b', 'c']);
  });

  it('replaces a stopper registered under the same key, and the replaced one cannot remove it', () => {
    const first = jest.fn();
    const second = jest.fn(() => 'new');
    const offFirst = onEmergencyStop('plugins', first);
    onEmergencyStop('plugins', second);
    offFirst();

    expect(engageEmergencyStop()).toEqual(['new']);
    expect(first).not.toHaveBeenCalled();
  });

  it('no longer runs a stopper after it unregisters', () => {
    const stop = jest.fn();
    onEmergencyStop('a', stop)();

    engageEmergencyStop();

    expect(stop).not.toHaveBeenCalled();
  });

  it('runs the rest and holds when one throws, with one fixed warning', () => {
    const after = jest.fn(() => 'after');
    onEmergencyStop('bad', () => {
      throw new Error('typed: secret');
    });
    onEmergencyStop('good', after);

    expect(engageEmergencyStop()).toEqual(['after']);
    expect(isEmergencyStopHeld()).toBe(true);
    expect(warn.mock.calls).toEqual([['Emergency stop: a stopper failed.']]);
  });

  it('holds when a stopper throws and nothing else was running, since it may still be', () => {
    onEmergencyStop('bad', () => {
      throw new Error('boom');
    });

    expect(engageEmergencyStop()).toEqual([]);
    expect(isEmergencyStopHeld()).toBe(true);
  });
});

describe('the hold', () => {
  it('is held while the stoppers run, even when they turn out to have had nothing to stop', () => {
    let seen = false;
    onEmergencyStop('a', () => {
      seen = isEmergencyStopHeld();
    });

    engageEmergencyStop();

    expect(seen).toBe(true);
    expect(isEmergencyStopHeld()).toBe(false);
  });

  it('is left behind only when something was running', () => {
    expect(engageEmergencyStop()).toEqual([]);
    expect(isEmergencyStopHeld()).toBe(false);

    onEmergencyStop('a', () => 'Autopilot');
    engageEmergencyStop();
    expect(isEmergencyStopHeld()).toBe(true);
  });

  it('stays when typed again with nothing left running, until released; release restarts nothing', () => {
    let running = true;
    const stop = jest.fn(() => (running ? ((running = false), 'Autopilot') : undefined));
    onEmergencyStop('a', stop);

    engageEmergencyStop();
    engageEmergencyStop();
    expect(isEmergencyStopHeld()).toBe(true);
    expect(stop).toHaveBeenCalledTimes(2);

    releaseEmergencyStop();
    expect(isEmergencyStopHeld()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('tells subscribers when it appears and when it is lifted, only then, and not after they unsubscribe', () => {
    const seen: boolean[] = [];
    const off = subscribeEmergencyStop(() => seen.push(isEmergencyStopHeld()));

    releaseEmergencyStop();
    engageEmergencyStop(); // nothing running: no change
    expect(seen).toEqual([]);

    holdEmergencyStopForTests();
    releaseEmergencyStop();
    off();
    holdEmergencyStopForTests();

    expect(seen).toEqual([true, false]);
  });

  it('still reaches the other subscribers when one throws', () => {
    const second = jest.fn();
    subscribeEmergencyStop(() => {
      throw new Error('boom');
    });
    subscribeEmergencyStop(second);
    onEmergencyStop('a', () => 'Autopilot');

    expect(() => engageEmergencyStop()).not.toThrow();
    expect(second).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls).toEqual([['Emergency stop: a state listener failed.']]);
  });
});

describe('script-originated starts', () => {
  it('allows a start unless it is both held and inside a script call', () => {
    expect(mayStartAutomation()).toBe(true);
    expect(runAsScript(() => mayStartAutomation())).toBe(true);

    holdEmergencyStopForTests();

    expect(mayStartAutomation()).toBe(true);
    expect(runAsScript(() => mayStartAutomation())).toBe(false);
    expect(mayStartAutomation()).toBe(true);
  });

  it('stays marked through nested calls and unmarks after a throw', () => {
    holdEmergencyStopForTests();

    const seen = runAsScript(() => {
      runAsScript(() => {});
      return mayStartAutomation();
    });
    expect(seen).toBe(false);

    expect(() =>
      runAsScript(() => {
        throw new Error('script failed');
      }),
    ).toThrow('script failed');
    expect(mayStartAutomation()).toBe(true);
  });
});
