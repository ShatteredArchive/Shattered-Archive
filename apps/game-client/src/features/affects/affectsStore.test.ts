import { DispatchEvent, ListenEvent } from '../event-emitter/event-dispatcher';
import { __resetForTests, getAffects, startAffectsStore, subscribeAffects } from './affectsStore';

const names = () => getAffects().map((affect) => `${affect.n}:${affect.d}`);
const trueUp = (...affects: unknown[]) => DispatchEvent('game:affects-trueup', { affects });
const tick = () => DispatchEvent('game:tick', {});

beforeEach(() => __resetForTests());
afterAll(() => __resetForTests());

describe('affectsStore', () => {
  it('keeps count with no view mounted', () => {
    startAffectsStore();
    trueUp({ n: 'haste', d: 3 });
    tick();

    expect(names()).toEqual(['haste:2']);
  });

  it('applies each event once however many views there are, and tells each of them', () => {
    const first = jest.fn();
    const second = jest.fn();
    subscribeAffects(first);
    const offSecond = subscribeAffects(second);
    startAffectsStore();

    trueUp({ n: 'haste', d: 3 });
    tick();

    expect(names()).toEqual(['haste:2']);
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);

    offSecond();
    tick();
    expect(second).toHaveBeenCalledTimes(2);
    expect(first).toHaveBeenCalledTimes(3);
  });

  it('leaves a listener without a key of its own on the same event working', () => {
    const other = jest.fn();
    const off = ListenEvent('game:tick', other);
    startAffectsStore();

    tick();

    expect(other).toHaveBeenCalledTimes(1);
    off();
  });

  it('counts down to 0 and stays, but leaves a permanent effect alone', () => {
    startAffectsStore();
    trueUp({ n: 'armor', d: 1 }, { n: 'sneak', d: -1 });

    tick();
    tick();

    expect(names()).toEqual(['sneak:-1', 'armor:0']);
  });

  it('says nothing on a tick with no effects', () => {
    const listener = jest.fn();
    subscribeAffects(listener);

    tick();

    expect(listener).not.toHaveBeenCalled();
  });

  it('adds, bare or wrapped, refreshing an effect it has and ignoring what is not one', () => {
    startAffectsStore();
    DispatchEvent('game:affect-added', { affect: { n: 'bless', d: 4, lc: 'hit roll', m: 2 } });
    DispatchEvent('game:affect-added', { n: 'haste', d: 7 });
    DispatchEvent('game:affect-added', { affect: { n: 'bless', d: 9, lc: 'hit roll', m: 2 } });
    DispatchEvent('game:affect-added', { affect: { n: '', d: 9 } });

    expect(names()).toEqual(['haste:7', 'bless:9']);
  });

  it('removes every entry of a name, and nothing for a blank one', () => {
    startAffectsStore();
    trueUp({ n: 'bless', d: 4, m: 1 }, { n: 'bless', d: 4, m: 2 }, { n: 'haste', d: 7 });

    DispatchEvent('game:affect-removed', { n: ' ' });
    expect(names()).toHaveLength(3);
    DispatchEvent('game:affect-removed', { n: 'bless' });

    expect(names()).toEqual(['haste:7']);
  });

  it('orders by time left, then name, location and modifier', () => {
    startAffectsStore();

    trueUp(
      { n: 'b', d: 5 },
      { n: 'a', d: 5, lc: 'moves', m: 1 },
      { n: 'a', d: 5, lc: 'hp', m: 9 },
      { n: 'a', d: 5, lc: 'hp', m: 2 },
      { n: 'z', d: 1 },
    );

    expect(getAffects().map((a) => `${a.n} ${a.lc ?? ''} ${a.m ?? ''}`.trim())).toEqual([
      'z',
      'a hp 2',
      'a hp 9',
      'a moves 1',
      'b',
    ]);
  });

  it('keeps one entry of repeated lines, the longest, and drops what is not an effect', () => {
    startAffectsStore();

    trueUp({ n: 'ghost', d: 2, m: 1 }, { n: 'ghost', d: 6, m: 1 }, { n: 'ghost', d: 4, m: 1 }, { n: 'x' }, null, 'y');
    expect(names()).toEqual(['ghost:6']);

    DispatchEvent('game:affects-trueup', {});
    expect(getAffects()).toEqual([]);
  });

  it('takes a bare list, and sorts an effect with no modifier as 0', () => {
    startAffectsStore();

    // DispatchEvent copies a payload into an object, so a bare list only arrives from a plain window event
    window.dispatchEvent(
      new CustomEvent('game:affects-trueup', {
        detail: [
          { n: 'a', d: 5, lc: 'hp', m: 2 },
          { n: 'a', d: 5, lc: 'hp' },
          { n: 'a', d: 5, lc: 'hp', m: -2 },
        ],
      }),
    );

    expect(getAffects().map((affect) => affect.m)).toEqual([-2, undefined, 2]);
  });

  it('clears when the connection closes, and only tells anyone if there was something', () => {
    const listener = jest.fn();
    subscribeAffects(listener);
    DispatchEvent('game:remote-server:close', {});
    expect(listener).not.toHaveBeenCalled();

    trueUp({ n: 'haste', d: 7 });
    DispatchEvent('game:remote-server:close', {});

    expect(getAffects()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
