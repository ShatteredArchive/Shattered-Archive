// The runtime attaches once per page, so the whole life of it is one scenario.
import { DispatchEvent } from '../event-emitter/event-dispatcher';
import { ensureAudioRuntimeAttached } from './audio-runtime';
import { tryBeepForLine, unlockAudio } from './audio-beep';
import { getAudioSettings, updateAudioSettings } from './audio-settings-store';

jest.mock('./audio-beep', () => ({ tryBeepForLine: jest.fn(), unlockAudio: jest.fn() }));

const beep = tryBeepForLine as jest.Mock;
const unlock = unlockAudio as jest.Mock;
const gesture = (type: string) => window.dispatchEvent(new Event(type));

it('beeps for server lines with the current settings, and unlocks audio from clicks, taps and key presses', () => {
  ensureAudioRuntimeAttached();
  ensureAudioRuntimeAttached();

  DispatchEvent('shatteredarchive:raw-data', { text: '\u0007hi' });
  expect(beep).toHaveBeenCalledTimes(1);
  expect(beep).toHaveBeenLastCalledWith('\u0007hi', getAudioSettings());

  updateAudioSettings({ beepOnBellChar: false });
  DispatchEvent('shatteredarchive:raw-data', {});
  expect(beep).toHaveBeenLastCalledWith('', expect.objectContaining({ beepOnBellChar: false }));

  for (const type of ['pointerdown', 'touchend', 'keydown']) gesture(type);
  expect(unlock).toHaveBeenCalledTimes(3);

  unlock.mockClear();
  updateAudioSettings({ beepsEnabled: false });
  gesture('pointerdown');
  expect(unlock).not.toHaveBeenCalled();
});
