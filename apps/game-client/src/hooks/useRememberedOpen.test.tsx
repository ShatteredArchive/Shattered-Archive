import { act, renderHook } from '@testing-library/react';
import { OPEN_WINDOWS_KEY, rememberOpen, useRememberedOpen, wasOpen } from './useRememberedOpen';

beforeEach(() => window.localStorage.clear());

describe('the windows left open', () => {
  it('reads closed when nothing was saved', () => {
    expect(wasOpen('map')).toBe(false);
  });

  it('remembers each window on its own', () => {
    rememberOpen('map', true);
    rememberOpen('route', true);
    rememberOpen('route', false);
    expect(wasOpen('map')).toBe(true);
    expect(wasOpen('route')).toBe(false);
    expect(wasOpen('quest')).toBe(false);
  });

  it('removes the record when the last window closes', () => {
    rememberOpen('map', true);
    rememberOpen('map', false);
    expect(window.localStorage.getItem(OPEN_WINDOWS_KEY)).toBeNull();
  });

  it.each(['not json', '[1]', 'null', '{"map":"yes"}'])('reads %p as closed', (text) => {
    window.localStorage.setItem(OPEN_WINDOWS_KEY, text);
    expect(wasOpen('map')).toBe(false);
  });

  it('says so when storage refuses the write, and still reads closed', () => {
    const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      expect(wasOpen('map')).toBe(false);
      expect(rememberOpen('map', true)).toBe(false);
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});

describe('useRememberedOpen', () => {
  it('starts open when the last visit left the window open, and writes every change', () => {
    rememberOpen('quest', true);
    const { result } = renderHook(() => useRememberedOpen('quest'));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(wasOpen('quest')).toBe(false);
    act(() => result.current[1](true));
    expect(wasOpen('quest')).toBe(true);
  });
});
