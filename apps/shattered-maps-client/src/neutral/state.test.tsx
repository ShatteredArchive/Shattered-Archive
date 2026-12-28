import { useEffect } from 'react';
import { act, render } from '@testing-library/react';
import { candidatesMap } from '../testing/neutralFixtures';
import { ARRANGE_KEY } from './persist';
import { NeutralProvider, useNeutral } from './state';
import type { NeutralState } from './store';

const seen: { current: ReturnType<typeof useNeutral> | null } = { current: null };
function Probe() {
  const ctx = useNeutral();
  useEffect(() => {
    seen.current = ctx;
  });
  return null;
}
const latest = {
  get dispatch() {
    return (seen.current as ReturnType<typeof useNeutral>).dispatch;
  },
  get state() {
    return (seen.current as ReturnType<typeof useNeutral>).state;
  },
};
const mount = (initial?: NeutralState) => render(<NeutralProvider initial={initial}><Probe /></NeutralProvider>);
const META = { at: '2026-11-07' };

describe('the provider keeps the seed record', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it('writes where the seed had things after a move, and reads it again on the next start', () => {
    mount();
    act(() => latest.dispatch({ type: 'open-audited', map: candidatesMap() }));
    act(() => latest.dispatch({ type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5, y: 6, meta: META }));
    expect(JSON.parse(localStorage.getItem(ARRANGE_KEY) as string).rooms).toEqual({ 'r-barn': { x: 1, y: 0, z: 0 } });
    const again = mount();
    expect(latest.state.arranged.rooms).toEqual({ 'r-barn': { x: 1, y: 0, z: 0 } });
    again.unmount();
  });

  it('tells the curator when the browser would not keep it', () => {
    mount();
    act(() => latest.dispatch({ type: 'open-audited', map: candidatesMap() }));
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    act(() => latest.dispatch({ type: 'arrange-move', target: { level: 'room', id: 'r-barn' }, x: 5, y: 6, meta: META }));
    expect(latest.state.notice?.tone).toBe('error');
    expect(latest.state.notice?.text).toMatch(/would not keep/);
  });
});
