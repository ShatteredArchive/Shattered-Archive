// The room or area the map offers to the route window: announced only when the selection changes, built only when asked.
import { act, renderHook } from '@testing-library/react';
import { createCandidateStore, sharedCandidate, useCandidate, type Candidate } from './candidate';

const offer = (key: string, build: Candidate['build'] = () => null): Candidate => ({
  key,
  label: `Label ${key}`,
  kind: 'room',
  build,
});

describe('the candidate store', () => {
  it('holds one offer, announces a new one and its withdrawal, and nothing else', () => {
    const store = createCandidateStore();
    const heard = jest.fn();
    const stop = store.subscribe(heard);
    expect(store.get()).toBeNull();
    store.set(null); // nothing to withdraw
    expect(heard).not.toHaveBeenCalled();
    store.set(offer('room:a'));
    expect(store.get()?.key).toBe('room:a');
    store.set(offer('room:b'));
    expect(store.get()?.key).toBe('room:b');
    store.set(null);
    expect(store.get()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(3);
    stop();
    store.set(offer('room:c'));
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('keeps the same offer, and says nothing, when the same selection is offered again, but uses the newest way to build it', () => {
    const store = createCandidateStore();
    const heard = jest.fn();
    store.subscribe(heard);
    const first = offer('room:a', () => null);
    store.set(first);
    const destination = { roomIds: ['a'], label: 'A', source: 'map' as const };
    store.set(offer('room:a', () => destination));
    store.set(first); // the very same object again
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.get()).toBe(first);
    store.set(offer('room:a', () => destination));
    expect(store.get()?.build()).toBe(destination);
  });

  it('is read by a hook that follows it, with the shared store by default', () => {
    const own = createCandidateStore();
    const read = renderHook(() => useCandidate(own));
    expect(read.result.current).toBeNull();
    act(() => own.set(offer('room:a')));
    expect(read.result.current?.label).toBe('Label room:a');

    const shared = renderHook(() => useCandidate());
    act(() => sharedCandidate().set(offer('room:z')));
    expect(shared.result.current?.key).toBe('room:z');
    act(() => sharedCandidate().set(null));
    expect(shared.result.current).toBeNull();
  });
});
