import { INITIAL_NEEDS, type NeedsState } from '@shatteredarchive/copilot-core';
import { whyNeedsForbid } from './check';

const state = (patch: Partial<NeedsState>): NeedsState => ({ ...INITIAL_NEEDS, ...patch });

describe('whyNeedsForbid', () => {
  it('stops a purchase after a shop refused for lack of money', () => {
    expect(whyNeedsForbid(state({ broke: true }), 'Buy bread')).toContain('lack of money');
    expect(whyNeedsForbid(state({ broke: false }), 'buy bread')).toBeUndefined();
  });

  it('stops eating what the inventory does not show', () => {
    const carrying = state({ carried: ['a loaf of trail bread', 'a fire-hardened lance'] });
    expect(whyNeedsForbid(carrying, 'eat bread')).toBeUndefined();
    expect(whyNeedsForbid(carrying, 'eat loa')).toBeUndefined();
    expect(whyNeedsForbid(carrying, 'eat hardened')).toBeUndefined();
    expect(whyNeedsForbid(carrying, 'eat pie')).toBe('you carry no pie: the inventory does not show one');
  });

  it('says nothing when no inventory was seen, for a bare verb, or for other commands', () => {
    expect(whyNeedsForbid(state({}), 'eat pie')).toBeUndefined();
    expect(whyNeedsForbid(state({ carried: [] }), 'eat')).toBeUndefined();
    expect(whyNeedsForbid(state({ carried: [], broke: true }), 'look')).toBeUndefined();
  });
});
