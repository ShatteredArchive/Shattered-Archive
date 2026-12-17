import { act, renderHook } from '@testing-library/react';

import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { startHiddenInputTracking } from './hiddenInputState';
import { useHiddenInputOpen } from './useHiddenInputOpen';

const SOH = '\u0001';

describe('useHiddenInputOpen', () => {
  it('follows the span: false, true between the marks, false after', () => {
    const stop = startHiddenInputTracking();
    try {
      const { result } = renderHook(() => useHiddenInputOpen());
      expect(result.current).toBe(false);
      act(() => DispatchEvent('game:remote-server:raw', { payload: `Password:${SOH}` }));
      expect(result.current).toBe(true);
      act(() => DispatchEvent('game:remote-server:raw', { payload: SOH }));
      expect(result.current).toBe(false);
    } finally {
      stop();
    }
  });

  it('is false when nothing started the tracker', () => {
    const { result } = renderHook(() => useHiddenInputOpen());
    expect(result.current).toBe(false);
  });
});
