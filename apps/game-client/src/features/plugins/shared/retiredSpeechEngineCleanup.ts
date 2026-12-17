// apps/game-client/src/features/plugins/shared/retiredSpeechEngineCleanup.ts
//
// Removes what Voice Dictation's removed in-page engine left in a browser: its
// download record and the model files cached by the library that ran it.
// See docs/game/voice-dictation.md.

const ADVANCED_ENGINE_KEY = 'shatteredArchive.plugins.speechToText.advancedEngine';
const LIBRARY_CACHE = 'transformers-cache';

export async function removeRetiredSpeechEngineData(): Promise<void> {
  if (typeof window === 'undefined') return;

  let failed = false;
  try {
    // Before the first await, so the key is gone by the time the caller goes on.
    window.localStorage.removeItem(ADVANCED_ENGINE_KEY);
  } catch {
    failed = true;
  }
  try {
    await window.caches?.delete(LIBRARY_CACHE);
  } catch {
    failed = true;
  }
  if (failed) console.warn('[voice-dictation] could not remove the old speech engine data');
}
