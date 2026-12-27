import { act, renderHook } from '@testing-library/react';

import { SECTION_STATE_KEY, sectionOfState, useSectionHistory } from './section-history.js';

type Sec = 'areas' | 'rooms' | 'map';
const KNOWN: readonly Sec[] = ['areas', 'rooms', 'map'];

const pop = (state: unknown) => act(() => void window.dispatchEvent(new PopStateEvent('popstate', { state })));

describe('sectionOfState', () => {
  it('names the section of one of our states', () => {
    expect(sectionOfState({ [SECTION_STATE_KEY]: 'rooms' }, KNOWN)).toBe('rooms');
  });

  it.each([
    ['no state', null],
    ['a string', 'rooms'],
    ['an object of another library', { page: 2 }],
    ['a section this build does not have', { [SECTION_STATE_KEY]: 'gone' }],
  ])('is null for %s', (_name, state) => {
    expect(sectionOfState(state, KNOWN)).toBeNull();
  });
});

describe('useSectionHistory', () => {
  let go: jest.Mock;
  let canLeave: jest.Mock;
  let push: jest.SpyInstance;
  let replace: jest.SpyInstance;

  const mount = (section: Sec) =>
    renderHook(
      ({ section: s }: { section: Sec }) => useSectionHistory<Sec>({ section: s, known: KNOWN, go, canLeave }),
      {
        initialProps: { section },
      },
    );

  beforeEach(() => {
    go = jest.fn();
    canLeave = jest.fn().mockReturnValue(true);
    window.history.replaceState(null, '');
    push = jest.spyOn(window.history, 'pushState');
    replace = jest.spyOn(window.history, 'replaceState');
  });
  afterEach(() => jest.restoreAllMocks());

  it('marks the first section on the current entry without adding one', () => {
    mount('areas');
    expect(replace).toHaveBeenCalledWith({ [SECTION_STATE_KEY]: 'areas' }, '');
    expect(push).not.toHaveBeenCalled();
  });

  it('adds one entry per section change and none when the same tab is chosen again', () => {
    const { rerender } = mount('areas');
    rerender({ section: 'map' });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenLastCalledWith({ [SECTION_STATE_KEY]: 'map' }, '');
    rerender({ section: 'map' });
    rerender({ section: 'map' });
    expect(push).toHaveBeenCalledTimes(1);
    rerender({ section: 'rooms' });
    expect(push).toHaveBeenCalledTimes(2);
  });

  it('shows the section of a popstate and adds no entry for it', () => {
    const { rerender } = mount('areas');
    rerender({ section: 'map' });
    push.mockClear();
    window.history.replaceState({ [SECTION_STATE_KEY]: 'areas' }, '');
    pop({ [SECTION_STATE_KEY]: 'areas' });
    expect(go).toHaveBeenCalledWith('areas');
    expect(canLeave).toHaveBeenCalledWith('map', 'areas');
    rerender({ section: 'areas' });
    expect(push).not.toHaveBeenCalled();
  });

  it('ignores a popstate that is not ours and one to the section already shown', () => {
    mount('areas');
    pop(null);
    pop({ page: 2 });
    pop({ [SECTION_STATE_KEY]: 'areas' });
    expect(go).not.toHaveBeenCalled();
    expect(canLeave).not.toHaveBeenCalled();
  });

  it('when the move is refused stays on the section and puts a fresh entry for it back', () => {
    const { rerender } = mount('areas');
    rerender({ section: 'map' });
    push.mockClear();
    canLeave.mockReturnValue(false);
    pop({ [SECTION_STATE_KEY]: 'areas' });
    expect(go).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith({ [SECTION_STATE_KEY]: 'map' }, '');
    expect(window.history.state).toEqual({ [SECTION_STATE_KEY]: 'map' });
  });

  it('uses the latest callbacks, and stops listening when unmounted', () => {
    const { rerender, unmount } = renderHook(
      ({ cb }: { cb: (to: Sec) => void }) =>
        useSectionHistory<Sec>({ section: 'areas', known: KNOWN, go: cb, canLeave }),
      { initialProps: { cb: go as (to: Sec) => void } },
    );
    const later = jest.fn();
    rerender({ cb: later });
    pop({ [SECTION_STATE_KEY]: 'rooms' });
    expect(later).toHaveBeenCalledWith('rooms');
    expect(go).not.toHaveBeenCalled();
    unmount();
    pop({ [SECTION_STATE_KEY]: 'map' });
    expect(later).toHaveBeenCalledTimes(1);
  });
});
