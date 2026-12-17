/**
 * @jest-environment node
 */
import { removeRetiredSpeechEngineData } from './retiredSpeechEngineCleanup';

describe('removeRetiredSpeechEngineData outside a browser', () => {
  it('does nothing without a window', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(removeRetiredSpeechEngineData()).resolves.toBeUndefined();

    expect(typeof window).toBe('undefined');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
