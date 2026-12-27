// The open state of the route window: one shared place for the map's button, the menu and the page.
import { act, renderHook } from '@testing-library/react';
import { wasOpen } from '../../../hooks/useRememberedOpen';
import { createRouteWindowStore, sharedRouteWindow, useRouteWindowOpen } from './routeWindow';

describe('the route window store', () => {
  it('starts shut, opens, shuts and toggles, and tells its readers only when the state really changes', () => {
    const store = createRouteWindowStore();
    const heard = jest.fn();
    const stop = store.subscribe(heard);
    expect(store.get()).toBe(false);
    store.open();
    store.open(); // already open: nothing to say
    expect(store.get()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    store.toggle();
    expect(store.get()).toBe(false);
    store.close(); // already shut
    expect(heard).toHaveBeenCalledTimes(2);
    store.toggle();
    expect(store.get()).toBe(true);
    stop();
    store.close();
    expect(heard).toHaveBeenCalledTimes(3); // the one that stopped listening heard nothing more
  });

  it('is read by a hook that follows it, with the shared store by default', () => {
    const own = createRouteWindowStore();
    const own$ = renderHook(() => useRouteWindowOpen(own));
    expect(own$.result.current).toBe(false);
    act(() => own.open());
    expect(own$.result.current).toBe(true);

    const shared = renderHook(() => useRouteWindowOpen());
    expect(shared.result.current).toBe(false);
    act(() => sharedRouteWindow().open());
    expect(shared.result.current).toBe(true);
    act(() => sharedRouteWindow().close());
    expect(shared.result.current).toBe(false);
  });

  it('can start open, as a restart brings back a window left open', () => {
    expect(createRouteWindowStore(true).get()).toBe(true);
  });

  it('the shared store writes its state, so the next page load finds the window as it was', () => {
    act(() => sharedRouteWindow().open());
    expect(wasOpen('route')).toBe(true);
    act(() => sharedRouteWindow().close());
    expect(wasOpen('route')).toBe(false);
  });
});
